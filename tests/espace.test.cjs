/* Espace (src/espace.js) : des écrans montrés sans compte Saltcorn, limités à ce qui concerne la personne.
   Saltcorn est simulé ; le SQL tourne sur un vrai PostgreSQL (variables PG*, test sauté sans base). Données inventées. */
const assert = require("assert"), path = require("path"), Module = require("module");
const tools = path.join(__dirname, "../tools/node_modules/");
const { Pool } = require(tools + "pg");
const internal = require(tools + "@saltcorn/db-common/dist/internal");

const SCHEMA = `dz_espace_${process.pid}`;
const pool = new Pool({ max: 4, connectionTimeoutMillis: 3000 });
const I = "Integer", D = { name: "Date" }, B = "Bool";
const T = (name, champs) => ({ name, min_role_read: 40, fields: Object.entries(champs).map(([n, type]) => ({ name: n, type })), updateWhereWithOwnership: () => { throw new Error("jamais par la propriété des lignes"); } });
const TABLES = {
  demande: T("demande", { id: I, numero: I, recu: D, nom: "String", mel: "String", portail: "String", ville: "String", etat: "String", compte: B, agence: I, conseiller: I, conseiller_nom: "String", agence_nom: "String", mail: I, interne: "String", numero_bien: I }),
  mail: T("mail", { id: I, objet: "String", destinataire: "String", corps: "String" }),
  salaire: T("salaire", { id: I, conseiller: I, montant: I }),
  bien: T("bien", { id: I, numero: I, ville: "String", prix: I, agence: I, agence_nom: "String", conseiller: I, conseiller_nom: "String", demandes_partout: I }),
  conseiller: T("conseiller", { id: I, numero: I, nom: "String", agence: I }),
  agence: T("agence", { id: I, numero: I, nom: "String" }),
};
const connexion = { session_secret: "secret-d-essai" };
let schema = SCHEMA, configuration = {};
const mocks = {
  "@saltcorn/data/db": { getTenantSchema: () => schema, getTenantSchemaPrefix: () => `"${SCHEMA}".`, connectObj: connexion, getClient: async () => { const c = await pool.connect(); await c.query(`set search_path to "${SCHEMA}"`); return c; } },
  "@saltcorn/data/models/table": { findOne: ({ name }) => TABLES[name] || null },
  "@saltcorn/data/models/plugin": { find: async () => [{ name: "dysizz-ui", configuration }] },
  "@saltcorn/data/db/state": { getState: () => ({ getConfig: (k, d) => ({ timezone: "Europe/Paris", site_name: "Maison d'essai", site_logo_id: "logo.png" })[k] ?? d,
    getLayout: () => ({ wrap: ({ title, brand, menu, body, headers, bodyClass, currentUrl }) => `<html lang="en"><head>${headers.map((h) => h.headerTag || "").join("")}<title>${title}</title></head><body class="${bodyClass}"><a class="navbar-brand js-scroll-trigger" href="/"><img src="${brand.logo}">${brand.name}</a><ul>${menu.flatMap((s) => s.items).map((i) => `<li>${i.link === currentUrl ? "*" : ""}${i.label}</li>`).join("")}</ul>${body}</body></html>` }) }) },
  "@saltcorn/db-common/internal": internal,
};
const orig = Module._load;
Module._load = function (req, ...rest) { return mocks[req] || (req.startsWith("@saltcorn/") ? class {} : orig.call(this, req, ...rest)); };

const GRANDS = ["agence", "region", "reseau"];
const reglage = {
  enabled: true, accueil: "demandes", libelles: { alpha: "Portail Alpha" }, retour: "https://pilotage.exemple/ouvrir",
  tables: {
    demande: { par: { agences: "agence", negos: "conseiller" }, si: { compte: true, etat: "pret" } },
    mail: { champ: "id", via: "demande", valeur: "mail" },
    bien: { par: { agences: "agence", negos: "conseiller" } },
    conseiller: { par: { agences: "agence", negos: "numero" } },
    agence: { par: { agences: "numero" } },
  },
  menu: [{ page: "demandes", texte: "Leads" }, { page: "biens", texte: "Portefeuille" }, { page: "agences", texte: "Agences", pour: ["region", "reseau"] }, { page: "agence", texte: "Agence", pour: ["agence"] }, { page: "equipe", texte: "Négociateurs" }],
  sources: {
    liste: { table: "demande", type: "liste", champs: ["numero", "recu", "nom", "portail", "ville", { champ: "conseiller_nom", pour: ["agence", "region"] }, { champ: "agence_nom", pour: ["region"] }], tris: ["recu", "nom", { champ: "conseiller_nom", pour: ["agence", "region"] }], tri: "recu", sens: "desc",
      filtres: { q: { mode: "cherche", champs: ["nom"] }, portail: { mode: "egal", champ: "portail" }, ne: { mode: "egal", champ: "conseiller_nom", pour: ["agence", "region"] }, ag: { mode: "egal", champ: "agence", pour: ["region"] }, etat: { mode: "egal", champ: "etat" } } },
    une: { table: "demande", type: "liste", champs: ["numero", "nom", "mel"], par_page: 1, filtres: { id: { mode: "egal", champ: "numero" } } },
    portails: { table: "demande", groupe: "portail", mesures: { n: { fn: "count" } } },
    conseillers: { pour: ["agence", "region"], table: "demande", groupe: "conseiller_nom", ordre: "cle", mesures: { n: { fn: "count" } } },
    mail: { table: "mail", type: "liste", champs: ["objet", "corps"], par_page: 1, filtres: { id: { mode: "lien", champ: "id", table: "demande", cle: "numero", valeur: "mail" } } },
    autres: { table: "demande", type: "liste", champs: ["numero", "nom"], filtres: { id: { mode: "lien", champ: "mel", table: "demande", cle: "numero", valeur: "mel" }, sauf: { mode: "sauf", champ: "numero" } } },
    interdite: { table: "salaire", type: "liste", champs: ["montant"] },
    biens: { pour: GRANDS, table: "bien", type: "liste", champs: ["numero", "ville", "conseiller_nom", "conseiller"], tris: ["numero", "interesses"], tri: "interesses", sens: "desc",
      comptes: { interesses: { table: "demande", ref: "numero_bien", cle: "numero" }, ouvrable: { table: "conseiller", ref: "numero", cle: "conseiller" } },
      filtres: { ag: { mode: "egal", champ: "agence_nom", pour: ["region", "reseau"] }, lead: { mode: "existe", champ: "numero", table: "demande", valeur: "numero_bien" } } },
    biens_total: { pour: GRANDS, table: "bien", filtres: { lead: { mode: "existe", champ: "numero", table: "demande", valeur: "numero_bien" } }, mesures: { n: { fn: "count" }, valeur: { fn: "sum", champ: "prix" } } },
    voisins: { pour: GRANDS, table: "bien", type: "liste", champs: ["numero"], tri: "numero", sens: "asc", filtres: { id: { mode: "lien", champ: "ville", table: "bien", cle: "numero", valeur: "ville" }, sauf: { mode: "sauf", champ: "numero" } } },
    equipe: { pour: GRANDS, table: "conseiller", type: "liste", champs: ["numero", "nom"], tris: ["nom", "nb_biens", "valeur"], tri: "nom", sens: "asc",
      comptes: { nb_biens: { table: "bien", ref: "conseiller", cle: "numero" }, valeur: { table: "bien", ref: "conseiller", cle: "numero", fn: "sum", champ: "prix" }, dax: { table: "demande", ref: "conseiller", cle: "numero", si: { ville: "Dax" } } } },
    agences: { pour: GRANDS, table: "agence", type: "liste", champs: ["numero", "nom"], tri: "nom", sens: "asc", filtres: { id: { mode: "egal", champ: "numero" } } },
    compte_interdit: { table: "demande", type: "liste", champs: ["numero"], comptes: { m: { table: "salaire", ref: "conseiller", cle: "conseiller" } } },
    filtre_interdit: { table: "demande", type: "liste", champs: ["numero"], filtres: { s: { mode: "existe", champ: "conseiller", table: "salaire", valeur: "conseiller" } } },
    detour: { table: "demande", type: "liste", champs: ["numero"], enfants: { m: { table: "salaire", ref: "conseiller", cle: "conseiller", champ: "montant" } } },
  },
  pages: {
    demandes: { titre: "Demandes", blocs: [
      { vue: "filtres", champs: [{ type: "texte", param: "q", titre: "Recherche" }, { param: "portail", titre: "Portail", source: "portails" }, { param: "ne", titre: "Négociateur", source: "conseillers", pour: ["agence", "region"] }] },
      { vue: "liste", source: "liste", titre: "Demandes", lien: "/dysizz/espace/demande?id={numero}", colonnes: [{ champ: "nom", titre: "Acquéreur" }, { champ: "conseiller_nom", titre: "Conseiller", pour: ["agence", "region"] }] }] },
    demande: { titre: "Demande", exige: { source: "une", param: "id" }, revenir: { page: "demandes", texte: "← Toutes les demandes" }, sections: [{ title: "Demande", sources: ["une"] }, { title: "E-mail", sources: ["mail"] }],
      blocs: [{ vue: "titre", source: "une", params: "id={id}" }, { vue: "document", source: "mail", params: "id={id}" }] },
    biens: { titre: "Biens", pour: GRANDS, blocs: [{ vue: "kpi", source: "biens_total", mesure: "n", titre: "Biens" }, { vue: "liste", source: "biens", titre: "Biens", libelles: true }] },
    equipe: { titre: "Négociateurs", pour: GRANDS, blocs: [{ vue: "liste", source: "equipe", titre: "Négociateurs" }] },
    agences: { titre: "Agences", pour: ["region", "reseau"], blocs: [{ vue: "liste", source: "agences", titre: "Agences" }] },
    agence: { titre: "Agence", pour: GRANDS, layout: "property", exige: { source: "agences", param: "id", seul: "numero" }, revenir: { page: "agences", texte: "← Toutes les agences", pour: ["region", "reseau"] }, blocs: [{ vue: "titre", source: "agences", params: "id={id}" }] },
  },
};

configuration = { espace: JSON.stringify(reglage) };
const E = require("../src/espace");
let routes = E.routes({ espace: JSON.stringify(reglage) });
/* un navigateur : garde son cookie */
const navigateur = () => {
  const boite = {};
  const aller = async (adresse, entetes = {}) => {
    const [chemin, recherche = ""] = adresse.split("?");
    const r = { statut: 200, entetes: {}, corps: null, vers: null };
    for (const { url, callback } of routes) {
      const m = new RegExp("^" + url.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$").exec(chemin);
      if (!m) continue;
      const res = { setHeader: (k, v) => { r.entetes[k.toLowerCase()] = v; }, status: (n) => { r.statut = n; return res; }, json: (x) => { r.corps = x; }, send: (x) => { r.corps = x; }, redirect: (n, v) => { r.statut = n; r.vers = v; },
        cookie: (n, v, o) => { boite[n] = v; r.cookie = o; } };
      await callback({ params: { ...m.groups }, query: Object.fromEntries(new URLSearchParams(recherche)), originalUrl: adresse, cookies: { ...boite }, headers: entetes, secure: false }, res);
      return r;
    }
    throw new Error("aucune route : " + adresse);
  };
  return { aller, boite };
};
const entre = async (qui) => {
  const n = navigateur(), { adresse } = await globalThis[Symbol.for("dysizz-ui.espace")].ouvrir(qui);
  const r1 = await n.aller(adresse); assert.strictEqual(r1.statut, 303, String(r1.corps)); n.cookie = r1.cookie;
  const r2 = await n.aller(r1.vers); assert.strictEqual(r2.statut, 303); n.arrivee = r2.vers;
  n.lire = async (source, q = "") => { const r = await n.aller(`/dysizz/espace/donnees/${source}${q ? "?" + q : ""}`); return r.statut === 200 ? r.corps : r.statut; };
  return n;
};
const numeros = (r) => (r.lignes || []).map((l) => l.numero).sort((a, b) => a - b);

(async () => {
  try { await pool.query("select 1"); } catch (e) { console.log("espace.test : PostgreSQL injoignable, test sauté (" + e.message + ")"); await pool.end().catch(() => {}); return; }
  await pool.query(`create schema "${SCHEMA}"`);
  try {
    await pool.query(`set search_path to "${SCHEMA}";
      create table demande (id serial primary key, numero int, recu timestamptz, nom text, mel text, portail text, ville text, etat text, compte boolean, agence int, conseiller int, conseiller_nom text, agence_nom text, mail int, interne text, numero_bien int);
      create table bien (id serial primary key, numero int, ville text, prix int, agence int, agence_nom text, conseiller int, conseiller_nom text, demandes_partout int);
      create table conseiller (id serial primary key, numero int, nom text, agence int);
      create table agence (id serial primary key, numero int, nom text);
      insert into agence(numero, nom) values (1, 'Agence 1'), (2, 'Agence 2'), (3, 'Agence 3');
      insert into conseiller(numero, nom, agence) values (11, 'Zoé Un', 1), (12, 'Marc Deux', 1), (13, 'Lia Trois', 2), (14, 'Tom Quatre', 3);
      insert into bien(numero, ville, prix, agence, agence_nom, conseiller, conseiller_nom, demandes_partout) values
        (501, 'Dax',    100, 1, 'Agence 1', 11, 'Zoé Un',    9),
        (502, 'Tarbes', 200, 1, 'Agence 1', 12, 'Marc Deux', 9),
        (503, 'Pau',    400, 1, 'Agence 1', 13, 'Lia Trois', 9), -- vendu par une négociatrice d'une autre agence
        (504, 'Auch',   800, 2, 'Agence 2', 13, 'Lia Trois', 9),
        (505, 'Dax',   1600, 3, 'Agence 3', 14, 'Tom Quatre',9);
      create table mail (id serial primary key, objet text, destinataire text, corps text);
      create table salaire (id serial primary key, conseiller int, montant int);
      insert into salaire(conseiller, montant) values (11, 1), (12, 2);
      insert into mail(objet, destinataire, corps) select 'objet ' || i, 'boite' || i || '@exemple.fr', 'corps ' || i from generate_series(1, 8) i;
      insert into demande(numero, recu, nom, mel, portail, ville, etat, compte, agence, conseiller, conseiller_nom, agence_nom, mail, interne) values
        (101, now(),                      'Aubert',  'a@exemple.fr', 'alpha', 'Dax',     'pret',   true,  1, 11, 'Zoé Un',    'Agence 1', 1, 'x'),
        (102, now() - interval '1 day',   'Lemoine', 'b@exemple.fr', 'alpha', 'Dax',     'pret',   true,  1, 12, 'Marc Deux', 'Agence 1', 2, 'x'),
        (103, now() - interval '2 days',  'Diallo',  'a@exemple.fr', 'beta',  'Tarbes',  'pret',   true,  2, 13, 'Lia Trois', 'Agence 2', 3, 'x'),
        (104, now() - interval '3 days',  'Caron',   'c@exemple.fr', 'gamma', 'Pau',     'pret',   true,  3, 14, 'Tom Quatre','Agence 3', 4, 'x'),
        (105, now() - interval '4 days',  'Écartée', 'd@exemple.fr', 'delta', 'Auch',    'ignore', true,  1, 11, 'Zoé Un',    'Agence 1', 5, 'x'),
        (106, now() - interval '5 days',  'Doublon', 'e@exemple.fr', 'alpha', 'Lourdes', 'pret',   false, 1, 11, 'Zoé Un',    'Agence 1', 6, 'x'),
        (107, now() - interval '6 days',  'Weber',   'a@exemple.fr', 'beta',  'Dax',     'pret',   true,  1, 11, 'Zoé Un',    'Agence 1', 7, 'x');
      update demande set numero_bien = case numero when 101 then 501 when 107 then 501 when 105 then 501 when 102 then 502 when 103 then 504 when 104 then 505 end;`);

    /* ── sans billet : rien, même en connaissant les adresses ── */
    const inconnu = navigateur();
    let r = await inconnu.aller("/dysizz/espace/donnees/liste");
    assert.strictEqual(r.statut, 401);
    assert.strictEqual(r.entetes["cache-control"], "private, no-store");
    r = await inconnu.aller("/dysizz/espace/demande?id=101");
    assert.strictEqual(r.statut, 303, "renvoi vers l'outil qui ouvre l'espace, qui redonnera un billet si la personne y est connectée");
    assert.strictEqual(r.vers, "https://pilotage.exemple/ouvrir?vers=demande&q=id%3D101");
    for (const j of ["", "abc", "abc.def", "e30.AAAA"]) { r = await inconnu.aller("/dysizz/espace/entrer?j=" + j); assert.strictEqual(r.statut, 403, "billet « " + j + " »"); assert.ok(!r.cookie); }
    r = await inconnu.aller("/dysizz/espace/entrer?ok=1");
    assert.ok(r.statut === 403 && /cookies/.test(r.corps), "cookies refusés : c'est dit, sans tourner en rond");

    /* ── un négociateur : seulement ses demandes, et rien ne dit qu'il est filtré ── */
    const zoe = await entre({ portee: { par: { negos: [11] } }, profil: "nego", nom: "Zoé <Un>" });
    assert.strictEqual(zoe.arrivee, "/dysizz/espace/demandes");
    assert.ok(zoe.cookie.httpOnly && zoe.cookie.sameSite === "lax" && zoe.cookie.path === "/dysizz/espace" && zoe.cookie.maxAge <= 3600e3 && zoe.cookie.secure === false);
    let l = await zoe.lire("liste");
    assert.deepStrictEqual(numeros(l), [101, 107], "ni celles d'un autre, ni les écartées, ni les doublons");
    assert.strictEqual(l.total, 2, "le nombre aussi est limité");
    assert.deepStrictEqual(Object.keys(l.lignes[0]).sort(), ["id", "nom", "numero", "portail", "recu", "ville"], "aucune colonne en trop");
    for (const q of ["ne=Marc Deux", "ag=2", "etat=ignore", "conseiller=12", "agence=2", "tri=conseiller_nom", "par_page=200&page=1", "q=", "q=%25", "portail=alpha,beta,gamma,delta", "_dz_frais=1", "q[or]=1"])
      assert.ok(numeros(await zoe.lire("liste", q)).every((n) => [101, 107].includes(n)), "jamais plus que les siennes : " + q);
    assert.deepStrictEqual((await zoe.lire("liste", "tri=conseiller_nom")).tris, ["recu", "nom"], "tris : seulement ceux de son profil");
    assert.deepStrictEqual(numeros(await zoe.lire("liste", "ne=Marc Deux")), [101, 107], "un filtre qui ne lui est pas proposé n'existe pas");
    assert.deepStrictEqual(numeros(await zoe.lire("liste", "q=lemoine")), [], "la recherche ne trouve pas celle d'un autre");
    assert.deepStrictEqual((await zoe.lire("portails")).lignes.map((x) => [x.cle, x.n]).sort(), [["alpha", 1], ["beta", 1]], "portails : seulement les siens");
    assert.strictEqual(await zoe.lire("conseillers"), 404, "source d'un autre profil");
    assert.strictEqual(await zoe.lire("une", "id=101").then((x) => x.lignes[0].nom), "Aubert");
    assert.deepStrictEqual((await zoe.lire("une", "id=102")).lignes, [], "celle d'un autre : rien");
    for (const [id, n] of [["abc", 0], ["true", 0], ["1.5", 0], ["abc,x", 0], ["abc,101", 1]]) assert.strictEqual((await zoe.lire("une", "id=" + id)).lignes.length, n, "numéro illisible « " + id + " » : ignoré, jamais une erreur");
    assert.deepStrictEqual((await zoe.lire("mail", "id=101")).lignes.map((x) => x.objet), ["objet 1"]);
    for (const id of ["102", "103", "105", "106", "999", "abc"]) assert.deepStrictEqual((await zoe.lire("mail", "id=" + id)).lignes, [], "mail " + id);
    assert.deepStrictEqual(numeros(await zoe.lire("autres", "id=101&sauf=101")), [107], "autres demandes du même acquéreur : seulement les siennes (103 est chez une autre)");
    assert.deepStrictEqual(numeros(await zoe.lire("autres", "id=103")), [], "partir de la demande d'un autre ne donne rien, même pas les siennes");
    for (const s of ["interdite", "detour", "constructor", "__proto__", "absente"]) assert.ok([403, 404, 500].includes(await zoe.lire(s)), "source " + s);

    /* pages */
    r = await zoe.aller("/dysizz/espace/demandes?q=x");
    assert.strictEqual(r.statut, 200); assert.strictEqual(r.entetes["cache-control"], "private, no-store"); assert.strictEqual(r.entetes["x-frame-options"], "DENY");
    assert.ok(r.corps.includes("<li>Zoé Un</li>"), "son nom, sans balise");
    assert.ok(!/Négociateur|Conseiller|conseiller_nom|conseillers|agence|filtr[eé] pour|limit/i.test(r.corps.replace(/<script>[\s\S]*?<\/script>/g, "")), "rien ne parle des autres ni d'une limite");
    assert.ok(!r.corps.includes('href="/"'), "le logo ramène à l'accueil de l'espace, pas à la connexion de l'application");
    assert.ok(r.corps.includes('window.__dzDonnees="/dysizz/espace/donnees/"') && r.corps.includes('window.__dzAccueil="demandes"') && r.corps.includes('lang="fr"'));
    assert.ok(!/Leads|Portefeuille|Agence|Négociateurs/.test(r.corps) && !r.corps.includes("dz-espace-menu"), "une seule page : pas de menu");
    for (const s of ["biens", "biens_total", "equipe", "agences"]) assert.strictEqual(await zoe.lire(s), 404, "source d'un autre profil : " + s);
    r = await zoe.aller("/dysizz/espace/demande?id=101");
    assert.ok(r.statut === 200 && r.corps.includes("← Toutes les demandes") && r.corps.includes('"E-mail"'), "onglets de la page dans la présentation");
    for (const a of ["demande?id=102", "demande?id=105", "demande?id=999", "demande?id=abc", "demande", "demande?id=101,102", "equipe", "biens", "agences", "agence", "agence?id=1", "constructor", "inconnue"]) {
      r = await zoe.aller("/dysizz/espace/" + a);
      assert.ok(r.statut === 404 && r.corps.includes("Page introuvable") && !r.corps.includes("Lemoine"), a + " → " + r.statut);
    }

    /* ── une agence, une région, tout ── */
    const agence = await entre({ portee: { par: { agences: [1] } }, profil: "agence", nom: "Responsable" });
    l = await agence.lire("liste");
    assert.deepStrictEqual(numeros(l), [101, 102, 107]);
    assert.deepStrictEqual((await agence.lire("liste", "tri=conseiller_nom&sens=asc")).lignes.map((x) => x.numero), [102, 101, 107]);
    assert.strictEqual(l.lignes[0].conseiller_nom, "Zoé Un"); assert.ok(!("agence_nom" in l.lignes[0]));
    assert.deepStrictEqual(numeros(await agence.lire("liste", "ne=Marc Deux")), [102]);
    assert.deepStrictEqual(numeros(await agence.lire("liste", "ag=2")), [101, 102, 107], "pas de filtre d'agence à ce niveau");
    assert.deepStrictEqual((await agence.lire("conseillers")).lignes.map((x) => x.cle), ["Marc Deux", "Zoé Un"], "rangés par nom");
    r = await agence.aller("/dysizz/espace/demandes");
    assert.ok(/Négociateur/.test(r.corps) && /Conseiller/.test(r.corps));
    assert.ok(!r.corps.includes("&quot;pour&quot;"), "les réglages internes ne sortent pas");
    const region = await entre({ portee: { par: { agences: [1, 2] } }, profil: "region", nom: "Région" });
    assert.deepStrictEqual(numeros(await region.lire("liste")), [101, 102, 103, 107]);
    assert.deepStrictEqual(numeros(await region.lire("liste", "ag=2")), [103]);
    assert.deepStrictEqual(numeros(await region.lire("liste", "ag=3")), [], "agence hors de la région");

    /* ── les autres onglets, selon le périmètre ── */
    const onglets = async (n, page = "demandes") => { const x = await n.aller("/dysizz/espace/" + page); return x.statut === 200 || x.statut === 404 ? [...x.corps.matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]).join(" ") : x.statut; };
    const assistante = await entre({ portee: { par: { negos: [11, 13] } }, profil: "agence", nom: "Aide" });
    assert.strictEqual(await onglets(agence), "*Leads Portefeuille Agence Négociateurs Responsable");
    assert.strictEqual(await onglets(region), "*Leads Portefeuille Agences Négociateurs Région");
    assert.strictEqual(await onglets(assistante), "*Leads Portefeuille Négociateurs Aide", "aucune agence dans son périmètre : pas d'onglet");
    assert.strictEqual(await onglets(region, "biens"), "Leads *Portefeuille Agences Négociateurs Région", "l'onglet ouvert est marqué");
    assert.strictEqual(await onglets(region, "agence?id=1"), "Leads Portefeuille *Agences Négociateurs Région", "la page d'une ligne garde l'onglet de sa liste");
    assert.strictEqual(await onglets(agence, "agence?id=1"), "Leads Portefeuille *Agence Négociateurs Responsable");
    assert.strictEqual(await onglets(region, "demande?id=101"), "*Leads Portefeuille Agences Négociateurs Région");
    assert.strictEqual(await onglets(region, "agence?id=3"), "Leads Portefeuille Agences Négociateurs Région", "page introuvable : le menu reste");
    r = await region.aller("/dysizz/espace/biens"); assert.ok(r.corps.includes("dz-espace-menu") && r.corps.includes("Portail Alpha"), "libellés communs");
    /* page de sa seule agence : l'onglet y mène tout droit */
    r = await agence.aller("/dysizz/espace/agence"); assert.deepStrictEqual([r.statut, r.vers], [303, "/dysizz/espace/agence?id=1"]);
    r = await agence.aller("/dysizz/espace/agence?id=1"); assert.ok(r.statut === 200 && !r.corps.includes("Toutes les agences") && r.corps.includes('"layout":"property"'));
    r = await region.aller("/dysizz/espace/agence?id=2"); assert.ok(r.statut === 200 && r.corps.includes("← Toutes les agences"));
    for (const [n, a] of [[region, "agence"], [region, "agence?id=3"], [agence, "agence?id=2"], [agence, "agences"], [assistante, "agence"], [assistante, "agence?id=1"]]) assert.strictEqual((await n.aller("/dysizz/espace/" + a)).statut, 404, a);
    /* lignes et nombres : ceux du périmètre, jamais un total calculé sur tout le monde */
    const paires = (x, ...k) => x.lignes.map((o) => k.map((c) => o[c]));
    assert.deepStrictEqual(paires(await agence.lire("biens"), "numero", "interesses", "ouvrable"), [[501, 2, 1], [502, 1, 1], [503, 0, 0]], "triés par nombre ; ni l'écartée ni le bien d'une autre agence ; la négociatrice d'une autre agence ne s'ouvre pas");
    assert.deepStrictEqual(paires(await region.lire("biens"), "numero", "interesses", "ouvrable"), [[501, 2, 1], [504, 1, 1], [502, 1, 1], [503, 0, 1]]);
    assert.deepStrictEqual(paires(await assistante.lire("biens"), "numero", "interesses"), [[501, 2], [504, 1], [503, 0]]);
    assert.deepStrictEqual(paires(await agence.lire("biens", "tri=interesses&sens=asc"), "numero"), [[503], [502], [501]]);
    assert.deepStrictEqual(numeros(await agence.lire("biens", "lead=1")), [501, 502]); assert.deepStrictEqual(numeros(await agence.lire("biens", "lead=0")), [503]);
    assert.strictEqual((await agence.lire("biens", "lead=0")).total, 1); assert.strictEqual((await agence.lire("biens", "lead=x")).total, 3);
    assert.deepStrictEqual((await agence.lire("biens_total")).valeurs, { n: 3, valeur: 700 }); assert.deepStrictEqual((await agence.lire("biens_total", "lead=1")).valeurs, { n: 2, valeur: 300 });
    assert.deepStrictEqual(paires(await agence.lire("equipe"), "numero", "nb_biens", "valeur", "dax"), [[12, 1, 200, 1], [11, 1, 100, 2]]);
    assert.deepStrictEqual(paires(await assistante.lire("equipe"), "numero", "nb_biens", "valeur"), [[13, 2, 1200], [11, 1, 100]]);
    assert.deepStrictEqual(paires(await region.lire("equipe", "tri=valeur&sens=desc"), "numero", "nb_biens"), [[13, 2], [12, 1], [11, 1]]);
    assert.deepStrictEqual(numeros(await agence.lire("agences")), [1]); assert.deepStrictEqual(numeros(await region.lire("agences", "id=3")), []);
    assert.strictEqual(await assistante.lire("agences"), 403, "liste que ce périmètre ne sait pas limiter : refusée");
    for (const s of ["compte_interdit", "filtre_interdit?s=1"]) assert.strictEqual((await region.aller("/dysizz/espace/donnees/" + s)).statut, 403, s);
    const deux = await entre({ portee: { par: { agences: [1], negos: [12, 13] } }, profil: "nego", nom: "X" });
    assert.deepStrictEqual(numeros(await deux.lire("liste")), [102], "agences et négociateurs : il faut les deux");
    const tout = await entre({ portee: { tout: true }, profil: "reseau", nom: "Direction" });
    assert.deepStrictEqual(numeros(await tout.lire("liste")), [101, 102, 103, 104, 107], "tout le réseau, toujours sans les écartées");
    assert.strictEqual(await onglets(tout), "*Leads Portefeuille Agences Négociateurs Direction");
    assert.deepStrictEqual(paires(await tout.lire("biens"), "numero", "interesses").sort(), [[501, 2], [502, 1], [503, 0], [504, 1], [505, 1]]);

    /* une table sans autre condition que le périmètre : rien à ajouter pour celui qui voit tout, une limite pour les autres */
    assert.deepStrictEqual([numeros(await tout.lire("voisins", "id=501")), numeros(await tout.lire("voisins", "id=501&sauf=501"))], [[501, 505], [505]]);
    assert.deepStrictEqual(numeros(await agence.lire("voisins", "id=501")), [501], "un bien d'une autre agence n'est pas un bien comparable");

    /* ── un périmètre vide ou illisible n'ouvre jamais tout ── */
    const { ouvrir } = globalThis[Symbol.for("dysizz-ui.espace")];
    for (const portee of [undefined, null, {}, { par: {} }, { par: { agences: [] } }, { par: { agences: [1], negos: [] } }, { par: { agences: ["1"] } }, { par: { agences: [0] } }, { tout: "1" }, { tout: false }])
      await assert.rejects(async () => ouvrir({ portee, profil: "nego", nom: "X" }), JSON.stringify(portee));
    await assert.rejects(async () => ouvrir({ portee: { tout: true }, profil: "", nom: "X" }));
    const drole = await entre({ portee: { par: { negos: [11], autre: [1] } }, profil: "nego", nom: "X" });
    assert.strictEqual(await drole.lire("liste"), 403, "une limite que la table ne connaît pas : rien, plutôt que sans elle");

    /* ── billets : vérifiés, courts, propres au tenant et à leur usage ── */
    const { adresse } = await ouvrir({ portee: { par: { negos: [11] } }, profil: "nego", nom: "X" });
    const jeton = new URL("http://x" + adresse).searchParams.get("j"), [corps, sceau] = jeton.split(".");
    const autre = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(corps, "base64url")), portee: { tout: true } })).toString("base64url");
    assert.strictEqual((await navigateur().aller(`/dysizz/espace/entrer?j=${autre}.${sceau}`)).statut, 403, "contenu changé");
    const n = navigateur(); n.boite.dz_espace = jeton;
    assert.strictEqual((await n.aller("/dysizz/espace/donnees/liste")).statut, 401, "un billet d'entrée n'est pas un accès");
    const vole = navigateur();
    assert.strictEqual((await vole.aller("/dysizz/espace/entrer?j=" + zoe.boite.dz_espace)).statut, 403, "un accès n'est pas un billet d'entrée");
    const vrai = Date.now; Date.now = () => vrai() + 61e3;
    assert.strictEqual((await navigateur().aller(adresse)).statut, 403, "billet d'entrée : une minute");
    Date.now = () => vrai() + 61 * 60e3;
    assert.strictEqual(await zoe.lire("liste"), 401, "accès : une heure"); Date.now = vrai;
    schema = "autre_tenant"; assert.strictEqual((await zoe.aller("/dysizz/espace/donnees/liste")).statut, 401, "accès d'un autre tenant"); schema = SCHEMA;
    connexion.session_secret = "deadbeef"; await assert.rejects(async () => ouvrir({ portee: { tout: true }, profil: "reseau", nom: "X" }), "sans vraie clé de session, l'espace reste fermé"); connexion.session_secret = "secret-d-essai";

    /* ── retour à la page demandée ; jamais ailleurs ── */
    const vers = async (suite) => { const x = navigateur(), o = await ouvrir({ portee: { tout: true }, profil: "reseau", nom: "X" }); return (await x.aller((await x.aller(o.adresse + suite)).vers)).vers; };
    assert.strictEqual(await vers("&vers=demande&q=id%3D101"), "/dysizz/espace/demande?id=101");
    assert.strictEqual(await vers("&vers=https%3A%2F%2Fmechant.exemple&q=x"), "/dysizz/espace/demandes?x=");
    assert.strictEqual(await vers("&vers=..%2F..%2Fauth"), "/dysizz/espace/demandes");
    assert.strictEqual((await (async () => { const x = navigateur(), o = await ouvrir({ portee: { tout: true }, profil: "reseau", nom: "X" }); return x.aller(o.adresse, { "x-forwarded-proto": "https" }); })()).cookie.secure, true, "en https : cookie réservé au https");

    /* ── pas réglé : les adresses n'existent pas ── */
    routes = E.routes({});
    for (const a of ["entrer?j=" + jeton, "demandes", "donnees/liste"]) assert.strictEqual((await zoe.aller("/dysizz/espace/" + a)).statut, 404, a);
    configuration = {}; await assert.rejects(async () => ouvrir({ portee: { tout: true }, profil: "reseau", nom: "X" }), /pas réglé/);
    console.log("espace.test : ok");
  } finally {
    await pool.query(`drop schema "${SCHEMA}" cascade`).catch(() => {});
    await pool.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
