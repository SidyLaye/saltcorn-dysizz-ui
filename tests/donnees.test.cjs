/* Sources de données (src/donnees.js) contre un vrai PostgreSQL.
   Saltcorn est simulé (tables, champs, rôles) ; le SQL, lui, tourne pour de vrai.

   Base : variables PG* habituelles (PGHOST, PGUSER, PGPASSWORD, PGDATABASE).
   Sans PostgreSQL joignable, le test est sauté (il tourne toujours en CI). */
const assert = require("assert");
const path = require("path");
const Module = require("module");

const tools = path.join(__dirname, "../tools/node_modules/");
const { Pool } = require(tools + "pg");
const internal = require(tools + "@saltcorn/db-common/dist/internal");

const SCHEMA = `dz_test_${process.pid}`;
const pool = new Pool({ max: 4, connectionTimeoutMillis: 3000 });

/* ── Saltcorn simulé ─────────────────────────────────────────────────────── */
const T = (id, name, fields, extra = {}) => ({ id, name, min_role_read: 40, fields: fields.map((f) => (typeof f === "string" ? { name: f, type: "String" } : f)), updateWhereWithOwnership: () => null, ...extra });
const D = { name: "Date" };
let TABLES = {};
let sources = [];
const fakeDb = {
  getTenantSchema: () => SCHEMA,
  getTenantSchemaPrefix: () => `"${SCHEMA}".`,
  getClient: async () => {
    const c = await pool.connect();
    await c.query(`set search_path to "${SCHEMA}"`);
    return c;
  },
};
const Table = {
  findOne: ({ name }) => (name === "dz_sources" ? { name, getRow: async ({ nom }) => sources.find((s) => s.nom === nom) || null } : TABLES[name] || null),
};
const mocks = {
  "@saltcorn/data/db": fakeDb,
  "@saltcorn/data/models/table": Table,
  "@saltcorn/data/db/state": { getState: () => ({ getConfig: (k) => (k === "timezone" ? "Europe/Paris" : undefined) }) },
  "@saltcorn/db-common/internal": internal,
};
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (mocks[req]) return mocks[req];
  return orig.call(this, req, ...rest);
};
const S = require("../src/donnees");

const src = (nom, definition, extra = {}) => { sources = sources.filter((s) => s.nom !== nom); sources.push({ nom, definition: JSON.stringify(definition), role_min: 40, cache_s: 0, ...extra }); };
const admin = { id: 1, role_id: 1 }, staff = { id: 2, role_id: 40 }, public_ = { role_id: 100 };
const lire = (nom, q = {}, u = admin) => S.lireSource(nom, q, u);
const refus = async (p, code) => { try { await p; } catch (e) { assert.strictEqual(e.code, code, e.message); return e; } assert.fail("aurait dû être refusé"); };

(async () => {
  try { await pool.query("select 1"); } catch (e) { console.log("donnees.test : PostgreSQL injoignable, test sauté (" + e.message + ")"); await pool.end().catch(() => {}); return; }
  await pool.query(`create schema "${SCHEMA}"`);
  try {
    await pool.query(`set search_path to "${SCHEMA}";
      create table lead (id serial primary key, cree_le timestamptz, source text, statut text, agence text, reference_bien text, version_gabarit text, reponse_le timestamptz, prix float);
      create table lead_champ (id serial primary key, lead int, nom_champ text, valeur text);
      create table secret (id serial primary key, x text);
      insert into secret(x) values ('ne doit jamais sortir');`);
    /* 30 demandes : 3 portails, sur 10 jours autour d'un changement de jour Paris/UTC */
    const rows = [];
    for (let i = 0; i < 30; i++) {
      const src = ["leboncoin", "seloger", "figaro"][i % 3];
      const statut = i % 5 === 0 ? "rejete" : "cree";
      /* 22h30 UTC = 00h30 à Paris le lendemain : doit compter pour le lendemain */
      const t = new Date(Date.UTC(2026, 8, 10 + (i % 10), i % 2 ? 22 : 9, 30));
      rows.push(`('${t.toISOString()}','${src}','${statut}','agence${i % 2}','REF${i}','${i % 4 === 0 ? "ia" : src + "/g1"}',${i % 3 === 0 ? `'${new Date(t.getTime() + (30 + i) * 60000).toISOString()}'` : "null"},${100000 + i * 1000})`);
    }
    await pool.query(`set search_path to "${SCHEMA}"; insert into lead(cree_le,source,statut,agence,reference_bien,version_gabarit,reponse_le,prix) values ${rows.join(",")};
      insert into lead_champ(lead,nom_champ,valeur) select id,'nom','Nom'||id from lead;
      insert into lead_champ(lead,nom_champ,valeur) select id,'email','p'||id||'@example.com' from lead;
      insert into lead_champ(lead,nom_champ,valeur) values (1,'nom','Martin');`);

    TABLES = {
      lead: T(1, "lead", [{ name: "id", type: "Integer" }, { name: "cree_le", type: D }, "source", "statut", "agence", "reference_bien", "version_gabarit", { name: "reponse_le", type: D }, { name: "prix", type: "Float" }]),
      lead_champ: T(2, "lead_champ", [{ name: "id", type: "Integer" }, { name: "lead", type: "Key" }, "nom_champ", "valeur"]),
      secret: T(3, "secret", [{ name: "id", type: "Integer" }, "x"], { min_role_read: 1 }),
    };

    /* ── validation : noms de champ vérifiés, jamais collés tels quels ── */
    assert.ok(S.valider({ table: "lead", mesures: { n: { fn: "count" } } }).err.length === 0);
    assert.ok(S.valider({ table: "absente" }).err[0].includes("introuvable"));
    assert.ok(S.valider({ table: "lead", mesures: { n: { fn: "sum", champ: 'prix"; drop table lead; --' } } }).err.length, "champ inventé refusé");
    assert.ok(S.valider({ table: "lead", mesures: { n: { fn: "pg_sleep" } } }).err.length, "fonction hors liste refusée");
    assert.ok(S.valider({ table: "lead", type: "serie", groupe: { champ: "source" } }).err.length, "série sur un champ texte refusée");
    assert.ok(S.valider({ table: "lead", filtres: { x: { mode: "egal", champ: "inconnu" } } }).err.length);
    assert.ok(S.valider({ table: "lead", mesures: { "Mauvais Nom": { fn: "count" } } }).err.length, "nom de mesure contrôlé");
    assert.ok(S.valider({ table: "dz_sources" }).err.length, "la table des sources ne se lit pas par une source");

    /* ── agrégat + comparaison avec la période précédente ── */
    src("resume", { table: "lead", comparer: true, mesures: { total: { fn: "count" }, rejets: { fn: "count", si: { statut: "rejete" } }, ia: { fn: "count", si: { version_gabarit: { commence: "ia" } } }, prix: { fn: "avg", champ: "prix" }, delai: { fn: "duree_mediane", de: "cree_le", a: "reponse_le" }, repondus: { fn: "count", si: { reponse_le: { vide: false } } } }, filtres: { cree_le: "periode", source: "egal" } });
    let r = await lire("resume");
    assert.strictEqual(r.valeurs.total, 30);
    assert.strictEqual(r.valeurs.rejets, 6);
    assert.strictEqual(r.valeurs.ia, 8);
    assert.strictEqual(r.valeurs.repondus, 10);
    assert.ok(r.valeurs.delai > 30 && r.valeurs.delai < 70, "délai médian en minutes");
    assert.ok(!r.precedent, "pas de comparaison sans période");
    r = await lire("resume", { source: "seloger" });
    assert.strictEqual(r.valeurs.total, 10);
    r = await lire("resume", { source: "seloger,figaro" });
    assert.strictEqual(r.valeurs.total, 20, "plusieurs valeurs séparées par des virgules");
    r = await lire("resume", { du: "2026-09-12", au: "2026-09-13" });
    assert.ok(r.precedent && typeof r.precedent.total === "number", "période précédente calculée");
    /* bornes au fuseau de Paris : 00h30 locale compte pour le jour même */
    const parJour = {};
    for (let i = 0; i < 30; i++) { const t = new Date(Date.UTC(2026, 8, 10 + (i % 10), i % 2 ? 22 : 9, 30)); const k = new Date(t.getTime() + 2 * 3600e3).toISOString().slice(0, 10); parJour[k] = (parJour[k] || 0) + 1; }
    r = await lire("resume", { du: "2026-09-12", au: "2026-09-12" });
    assert.strictEqual(r.valeurs.total, parJour["2026-09-12"], "journée entière au fuseau du site");

    /* ── injections par l'URL : valeurs en paramètres, filtres non déclarés ignorés ── */
    r = await lire("resume", { source: "x' or '1'='1" });
    assert.strictEqual(r.valeurs.total, 0, "valeur piégée traitée comme du texte");
    r = await lire("resume", { statut: "rejete", "id; drop table lead": "1" });
    assert.strictEqual(r.valeurs.total, 30, "filtre non déclaré ignoré");
    r = await lire("resume", { du: "2026-13-45" });
    assert.strictEqual(r.valeurs.total, 30, "date invalide ignorée");
    assert.strictEqual((await pool.query(`select count(*)::int n from "${SCHEMA}".lead`)).rows[0].n, 30, "table intacte");

    /* ── série par jour : jours vides remplis à 0, clés au fuseau de Paris ── */
    src("jours", { table: "lead", type: "serie", groupe: { champ: "cree_le", par: "jour" }, mesures: { n: { fn: "count" } }, filtres: { cree_le: "periode" } });
    r = await lire("jours", { du: "2026-09-08", au: "2026-09-21" });
    assert.strictEqual(r.lignes.length, 14, "une ligne par jour, même vide");
    assert.strictEqual(r.lignes[0].cle, "2026-09-08"); assert.strictEqual(r.lignes[0].n, 0);
    assert.strictEqual(r.lignes.reduce((s, l) => s + l.n, 0), 30);
    for (const l of r.lignes) assert.strictEqual(l.n, parJour[l.cle] || 0, `jour ${l.cle}`);

    /* ── fenêtre glissante « j » (7, 30, 90 jours, 12 mois) : période précédente de même durée, jours complétés (Sidy, 23/10) ── */
    /* les demandes d'essai ont des dates fixes (à partir du 10/09/2026) : la fenêtre est comptée depuis aujourd'hui, l'essai ne périme pas */
    r = await lire("resume", { j: String(Math.ceil((Date.now() - Date.UTC(2026, 8, 9)) / 864e5)) });
    assert.strictEqual(r.valeurs.total, 30, "les 30 demandes sont dans la fenêtre");
    assert.ok(r.precedent && r.precedent.total === 0, "période précédente glissante de même durée");
    /* ── série « auto » : par jour sur un mois ou moins, par semaine au-delà ── */
    src("auto", { table: "lead", type: "serie", groupe: { champ: "cree_le", par: "auto" }, mesures: { n: { fn: "count" } }, filtres: { cree_le: "periode" } });
    r = await lire("auto", { du: "2026-09-10", au: "2026-09-14" });
    assert.strictEqual(r.par, "jour", "un mois ou moins : par jour"); assert.strictEqual(r.lignes.length, 5);
    r = await lire("auto", { du: "2026-08-01", au: "2026-09-30" });
    assert.strictEqual(r.par, "semaine", "plus d'un mois : par semaine"); assert.strictEqual(r.lignes.reduce((s, l) => s + l.n, 0), 30);
    r = await lire("auto", { j: "30" });
    assert.strictEqual(r.par, "jour"); assert.strictEqual(r.lignes.length, 31, "fenêtre glissante complétée jour par jour (le premier jour est partiel)");
    r = await lire("auto");
    assert.strictEqual(r.par, "semaine", "sans période : par semaine");

    /* ── regroupement par catégorie ── */
    src("portails", { table: "lead", groupe: "source", mesures: { n: { fn: "count" } } });
    r = await lire("portails");
    assert.deepStrictEqual(r.lignes.map((l) => l.n), [10, 10, 10]);

    /* ── liste paginée, triée, avec tables liées et recherche ── */
    src("liste", { table: "lead", type: "liste", champs: ["cree_le", "source", "reference_bien"], tris: ["cree_le", "source"], par_page: 7, enfants: { nom: { table: "lead_champ", ref: "lead", champ: "valeur", si: { nom_champ: "nom" } }, nb: { table: "lead_champ", ref: "lead", fn: "count" } }, filtres: { q: { mode: "cherche", champs: ["reference_bien"], enfants: [{ table: "lead_champ", ref: "lead", champ: "valeur", si: { nom_champ: ["nom", "email"] } }] }, source: "egal" } });
    r = await lire("liste");
    assert.strictEqual(r.total, 30); assert.strictEqual(r.lignes.length, 7); assert.strictEqual(r.page, 1);
    assert.ok(r.lignes[0].nom.startsWith("Nom"), "valeur liée : la plus récente");
    assert.strictEqual(r.lignes[0].nb, 2, "compte lié en nombre");
    r = await lire("liste", { page: "5" });
    assert.strictEqual(r.lignes.length, 2, "dernière page");
    r = await lire("liste", { tri: "source", sens: "asc" });
    assert.strictEqual(r.lignes[0].source, "figaro");
    r = await lire("liste", { tri: "x; drop table lead" });
    assert.strictEqual(r.tri, "cree_le", "tri non autorisé ignoré");
    r = await lire("liste", { q: "martin" });
    assert.strictEqual(r.total, 1, "recherche dans la table liée");
    r = await lire("liste", { q: "REF1" });
    assert.ok(r.total >= 11, "recherche sur le champ principal (REF1, REF10…)");
    r = await lire("liste", { q: "%" });
    assert.strictEqual(r.total, 0, "joker traité comme du texte");
    r = await lire("liste", { par_page: "100000" });
    assert.strictEqual(r.par_page, 200, "taille de page plafonnée");

    /* ── valeur parente et dates relatives ── */
    src("champs", { table: "lead_champ", type: "liste", champs: ["valeur"], tri: "id", sens: "asc", par_page: 3, parents: { portail: { champ: "lead", table: "lead", valeur: "source" } }, filtres: { lead: "egal" } });
    r = await lire("champs", { lead: "2" });
    assert.ok(r.lignes.length && r.lignes.every((l) => l.portail === "seloger"), "valeur lue dans la ligne parente");
    assert.ok(S.valider({ table: "lead_champ", type: "liste", parents: { x: { champ: "inconnu", table: "lead", valeur: "source" } } }).err.length, "champ clé inventé refusé");
    src("passe", { table: "lead", mesures: { avant: { fn: "count", si: { cree_le: { lt: "@maintenant" } } }, futur: { fn: "count", si: { cree_le: { gt: "@aujourdhui" } } } } });
    r = await lire("passe");
    assert.strictEqual(r.valeurs.avant, 30); assert.strictEqual(r.valeurs.futur, 0, "dates relatives résolues à la lecture");
    src("fuite2", { table: "lead", type: "liste", parents: { x: { champ: "id", table: "secret", valeur: "x" } } });
    await refus(lire("fuite2", {}, staff), 403);

    /* ── plusieurs parents dans un champ « 3, 1 » : leurs noms, pas leurs numéros ── */
    src("noms", { table: "lead", type: "liste", champs: ["statut"], filtres: { ref: { champ: "reference_bien", mode: "egal" } }, parents: { quoi: { champ: "agence", table: "lead_champ", valeur: "valeur", liste: true } } });
    await pool.query(`update "${SCHEMA}".lead set agence = '3, 1,2' where reference_bien = 'REF0'; update "${SCHEMA}".lead set agence = '99999' where reference_bien = 'REF1'; update "${SCHEMA}".lead set agence = null where reference_bien = 'REF2'`);
    r = await lire("noms", { ref: "REF0" }); assert.strictEqual(r.lignes[0].quoi, "Nom1, Nom2, Nom3", "les noms, par ordre alphabétique");
    r = await lire("noms", { ref: "REF1" }); assert.strictEqual(r.lignes[0].quoi, "n° 99999", "un numéro sans fiche reste visible");
    r = await lire("noms", { ref: "REF2" }); assert.strictEqual(r.lignes[0].quoi, null, "champ vide");
    await pool.query(`update "${SCHEMA}".lead set agence = 'agence' || ((id + 1) % 2)`);

    /* ── bornes numériques (colonne texte comprise), choix prédéfinis, « depuis N jours », préfixe ── */
    await pool.query(`alter table "${SCHEMA}".lead add column surface text; update "${SCHEMA}".lead set surface = (50 + id) || ' m²'`);
    TABLES.lead.fields.push({ name: "surface", type: "String" });
    src("bornes", { table: "lead", mesures: { n: { fn: "count" } }, filtres: { pmin: { mode: "min", champ: "prix" }, pmax: { mode: "max", champ: "prix" }, smin: { mode: "min", champ: "surface" },
      ia: { mode: "choix", options: { "1": { version_gabarit: { commence: "ia" } }, "0": { version_gabarit: { non: ["ia"] } } } }, cree_le: "periode", ref: { mode: "commence", champ: "reference_bien" } } });
    assert.strictEqual((await lire("bornes", { pmin: "110000", pmax: "114000" })).valeurs.n, 5, "prix entre deux bornes");
    assert.strictEqual((await lire("bornes", { smin: "75" })).valeurs.n, 30 - 24, "surface texte comparée en nombre");
    assert.strictEqual((await lire("bornes", { smin: "abc" })).valeurs.n, 30, "borne illisible ignorée");
    assert.strictEqual((await lire("bornes", { ia: "1" })).valeurs.n, 8, "choix prédéfini");
    assert.strictEqual((await lire("bornes", { ia: "zz" })).valeurs.n, 30, "choix inconnu ignoré");
    assert.strictEqual((await lire("bornes", { j: "1" })).valeurs.n, 0, "depuis 1 jour (données de 2026-09)");
    assert.strictEqual((await lire("bornes", { j: "36500" })).valeurs.n, 30, "j hors bornes ignoré");
    assert.strictEqual((await lire("bornes", { ref: "REF2" })).valeurs.n, 11, "commence par : REF2 et REF20 à REF29");
    src("defaut", { table: "lead", mesures: { n: { fn: "count" } }, filtres: { tout: { mode: "choix", options: { "0": { version_gabarit: { non: ["ia"] } }, "1": {} }, defaut: "0" } } });
    assert.strictEqual((await lire("defaut")).valeurs.n, 22, "choix par défaut appliqué sans paramètre");
    assert.strictEqual((await lire("defaut", { tout: "1" })).valeurs.n, 30, "choix vide : tout");
    assert.strictEqual((await lire("defaut", { tout: "zz" })).valeurs.n, 22, "valeur inconnue : défaut");
    src("lien", { table: "lead", mesures: { n: { fn: "count" } }, filtres: { comme: { mode: "lien", champ: "source", table: "lead", cle: "id", valeur: "source" }, sauf: { mode: "sauf", champ: "id" } } });
    assert.strictEqual((await lire("lien", { comme: "1" })).valeurs.n, 10, "valeur lue dans une autre ligne (même portail que la demande 1)");
    assert.strictEqual((await lire("lien", { comme: "1", sauf: "1" })).valeurs.n, 9, "sauf la demande elle-même");
    assert.strictEqual((await lire("lien", { comme: "99999" })).valeurs.n, 0, "lien vers une ligne absente : rien");
    assert.strictEqual((await lire("lien", { comme: "1' or '1'='1" })).valeurs.n, 0, "valeur passée en paramètre");
    src("taux", { table: "lead", groupe: "source", mesures: { n: { fn: "count" }, ia: { fn: "taux", si: { version_gabarit: { commence: "ia" } } } } });
    r = await lire("taux");
    assert.ok(r.lignes.every((l) => l.ia >= 0 && l.ia <= 100), "taux entre 0 et 100");
    assert.strictEqual(Math.round(r.lignes.reduce((s, l) => s + (l.ia * l.n) / 100, 0)), 8, "taux × effectif = nombre de lignes qui remplissent la condition");
    src("ou", { table: "lead", mesures: { n: { fn: "count", si: { ou: [{ version_gabarit: { commence: "ia" } }, { id: { lt: 3 } }] } } } });
    const attendu = +(await pool.query(`select count(*) as n from "${SCHEMA}".lead where version_gabarit like 'ia%' or id < 3`)).rows[0].n;
    assert.ok(attendu > 8, "le jeu d'essai couvre les deux conditions");
    assert.strictEqual((await lire("ou")).valeurs.n, attendu, "« ou » : l'une ou l'autre condition");
    src("enfcle", { table: "lead", type: "liste", champs: ["source"], par_page: 1, tri: "id", sens: "asc", enfants: { meme_source: { table: "lead", ref: "source", cle: "source", fn: "count" } } });
    assert.strictEqual((await lire("enfcle")).lignes[0].meme_source, 10, "enfants rattachés par une autre colonne");

    /* ── comptes : nombre ou somme lus dans une autre table, triables ; « existe » : a au moins une ligne liée ── */
    src("comptes", { table: "lead", type: "liste", champs: ["source"], tris: ["id", "noms", "plus"], tri: "noms", sens: "desc", par_page: 3,
      comptes: { noms: { table: "lead_champ", ref: "lead", cle: "id", si: { nom_champ: "nom" } }, plus: { table: "lead", ref: "source", cle: "source", fn: "sum", champ: "prix" }, rien: { table: "lead_champ", ref: "lead", cle: "id", si: { nom_champ: "absent" } } },
      filtres: { martin: { mode: "existe", champ: "id", table: "lead_champ", valeur: "lead", si: { valeur: "Martin" } } } });
    r = await lire("comptes");
    assert.deepStrictEqual(r.lignes.map((l) => l.noms), [2, 1, 1], "triés par nombre"); assert.strictEqual(r.lignes[0].id, 1); assert.strictEqual(r.lignes[0].rien, 0, "aucune ligne liée : 0"); assert.strictEqual(r.total, 30);
    assert.ok(r.tris.includes("noms") && r.lignes.every((l) => l.plus > 1e5));
    assert.strictEqual((await lire("comptes", { sens: "asc" })).lignes[0].noms, 1);
    assert.deepStrictEqual([(await lire("comptes", { martin: "1" })).total, (await lire("comptes", { martin: "0" })).total, (await lire("comptes", { martin: "autre" })).total], [1, 29, 30]);
    for (const c of [{ x: { table: "absente", ref: "lead", cle: "id" } }, { x: { table: "lead_champ", ref: "absent", cle: "id" } }, { x: { table: "lead_champ", ref: "lead", cle: "absent" } }, { source: { table: "lead_champ", ref: "lead", cle: "id" } }, { x: { table: "lead_champ", ref: "lead", cle: "id", fn: "sum" } }, { x: { table: "lead_champ", ref: "lead", cle: "id", fn: "max", champ: "valeur" } }]) {
      src("mauvais", { table: "lead", type: "liste", comptes: c }); await refus(lire("mauvais"), 500);
    }

    /* ── droits ── */
    r = await lire("resume", {}, staff);
    assert.strictEqual(r.valeurs.total, 30, "staff lit une source ouverte au staff");
    await refus(lire("resume", {}, public_), 403);
    src("secret", { table: "secret", type: "liste", champs: ["x"] });
    await refus(lire("secret", {}, staff), 403);
    src("fuite", { table: "lead", type: "liste", enfants: { x: { table: "secret", ref: "id", champ: "x" } } });
    await refus(lire("fuite", {}, staff), 403);
    src("fuitecompte", { table: "lead", type: "liste", comptes: { x: { table: "secret", ref: "id", cle: "id" } } });
    await refus(lire("fuitecompte", {}, staff), 403);
    src("fuiteexiste", { table: "lead", type: "liste", filtres: { x: { mode: "existe", champ: "id", table: "secret", valeur: "id" } } });
    await refus(lire("fuiteexiste", {}, staff), 403);
    src("reservee", { table: "lead" }, { role_min: 1 });
    await refus(lire("reservee", {}, staff), 403);
    await refus(lire("absente"), 404);

    /* ── cache : même réponse sans relire, vidé à la demande ── */
    src("cache", { table: "lead", mesures: { n: { fn: "count" } } }, { cache_s: 60 });
    const a = await lire("cache");
    await pool.query(`insert into "${SCHEMA}".lead(source) values ('nouveau')`);
    const b = await lire("cache");
    assert.ok(b.cache && b.valeurs.n === a.valeurs.n, "servi par le cache");
    S.cacheVider();
    assert.strictEqual((await lire("cache")).valeurs.n, a.valeurs.n + 1);

    /* ── lecture seule : même un plan forgé ne peut pas écrire ── */
    const { plan } = S.valider({ table: "lead", mesures: { n: { fn: "count" } } });
    plan.table = 'lead" a; insert into lead(source) values (\'pirate\'); select 1 from "lead';
    await assert.rejects(S.executer(plan, {}, admin));
    assert.strictEqual((await pool.query(`select count(*)::int n from "${SCHEMA}".lead where source='pirate'`)).rows[0].n, 0, "aucune écriture");

    console.log("donnees.test : ok");
  } finally {
    await pool.query(`drop schema "${SCHEMA}" cascade`).catch(() => {});
    await pool.end();
  }
})().catch((e) => { console.error(e); process.exit(1); });
