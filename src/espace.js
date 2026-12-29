/* Espace : des écrans montrés à une personne qui vient d'un autre outil de la maison (tableau de pilotage…), sans compte Saltcorn,
   avec seulement ce qui la concerne.

   Parcours : l'autre outil demande un billet d'entrée par la liaison (dysizz-flow, GET /dzf/liaison/entree, jeton exigé) en disant de qui il
   s'agit (périmètre, profil, nom) → le navigateur ouvre /dysizz/espace/entrer avec ce billet (une minute) → il reçoit un accès d'une heure
   (cookie signé, valable seulement sous /dysizz/espace). À la fin de l'heure, la page repasse par l'autre outil, qui redonne un billet si la
   personne y est encore connectée. Une session Saltcorn ouverte dans le même navigateur n'est ni lue ni changée.

   Sécurité :
     - lecture seule ; rien n'est lisible hors des pages et des sources déclarées dans le réglage « espace » du module ;
     - chaque table lue doit dire comment on la limite (« tables ») : le périmètre s'ajoute à la requête après les filtres, et aux lignes lues
       au passage (filtre « lien ») ; une table absente de « tables » est refusée, les sources avec « enfants » ou « parents » aussi ;
     - périmètre vide ou illisible : refusé, jamais « tout » ;
     - « pour » : un bloc, une colonne, un filtre, un champ, une source, une page ou un onglet réservés à certains profils ; les autres ne le
       reçoivent pas, et rien ne leur dit qu'il existe ;
     - « menu » : les onglets du haut. Une page qui lit une table que le périmètre de la personne ne sait pas limiter n'existe pas pour elle,
       et son onglet non plus ; un seul onglet : pas de menu.

   Réglage « espace » (JSON, config du module ; description complète : docs/ECRANS.md § 9) :
     { enabled, accueil, retour, menu: [ … ], libelles: { … }, tables: { … }, sources: { … }, pages: { … } } */
"use strict";
const crypto = require("crypto");
const { esc } = require("./core");
const donnees = require("./donnees");

const CHEMIN = "/dysizz/espace", COOKIE = "dz_espace";
const ENTREE_S = 60, ACCES_S = 3600, MAX_IDS = 400, MAX_JETON = 3800;
const refus = (code, message) => Object.assign(new Error(message), { code });
const cles = (x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x) : []);
const pris = (o, nom) => (o && typeof o === "object" && Object.hasOwn(o, nom) ? o[nom] : null);

/* ── réglage du tenant ─────────────────────────────────────────────────── */
const lireReglage = (brut) => {
  let d = brut;
  if (typeof d === "string") { try { d = JSON.parse(d); } catch (e) { return null; } }
  return d && typeof d === "object" && d.enabled === true && pris(d.pages, d.accueil) ? d : null;
};
/* ce qu'un profil a le droit de connaître : le reste est retiré, avec la mention « pour » elle-même */
const permis = (v, profil) => !(v && typeof v === "object" && Array.isArray(v.pour)) || v.pour.includes(profil);
const selon = (x, profil) => {
  if (Array.isArray(x)) return x.filter((v) => permis(v, profil)).map((v) => selon(v, profil));
  if (!x || typeof x !== "object") return x;
  return Object.fromEntries(Object.entries(x).filter(([k, v]) => k !== "pour" && permis(v, profil)).map(([k, v]) => [k, selon(v, profil)]));
};
const partie = (E, genre, nom, profil) => { const x = pris(E[genre], nom); return x && permis(x, profil) ? selon(x, profil) : null; };

/* ── billets et accès : contenu signé, propre au tenant et à son usage ─── */
const cle = () => {
  const db = require("@saltcorn/data/db"), secret = (db.connectObj || {}).session_secret;
  /* « deadbeef » : valeur de secours de Saltcorn quand aucune clé de session n'est réglée */
  if (!secret || secret === "deadbeef") throw refus(503, "aucune clé de session réglée sur le serveur");
  return crypto.createHmac("sha256", String(secret)).update(`dysizz-ui espace ${db.getTenantSchema()}`).digest();
};
const sceau = (corps) => crypto.createHmac("sha256", cle()).update(corps).digest();
const signer = (usage, contenu, secondes) => {
  const corps = Buffer.from(JSON.stringify({ ...contenu, usage, fin: Date.now() + secondes * 1000 })).toString("base64url");
  return `${corps}.${sceau(corps).toString("base64url")}`;
};
const verifier = (usage, jeton) => {
  const m = /^([\w-]{10,4000})\.([\w-]{43})$/.exec(String(jeton || ""));
  if (!m) return null;
  try {
    if (!crypto.timingSafeEqual(sceau(m[1]), Buffer.from(m[2], "base64url"))) return null;
    const c = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
    return c.usage === usage && c.fin > Date.now() ? { portee: c.portee, profil: c.profil, nom: c.nom } : null;
  } catch (e) { return null; }
};

/* périmètre : { tout: true }, ou { par: { agences: [1, 2], negos: [3] } } (plusieurs listes : il faut les remplir toutes) */
const porteeSure = (p) => {
  if (p && p.tout === true) return { tout: true };
  const par = {};
  for (const k of cles(p && p.par)) {
    const ids = p.par[k];
    if (!/^[a-z_]{1,30}$/.test(k) || !Array.isArray(ids) || !ids.length || ids.length > MAX_IDS || !ids.every((n) => Number.isSafeInteger(n) && n > 0)) throw refus(400, "périmètre illisible");
    par[k] = ids;
  }
  if (!Object.keys(par).length) throw refus(400, "périmètre vide");
  return { par };
};
/* appelé par la liaison (dysizz-flow) : rend l'adresse à ouvrir dans la minute */
const ouvrir = async ({ portee, profil, nom }) => {
  if (!lireReglage((await require("./pluginCfg").getCfg()).espace)) throw refus(503, "l'espace n'est pas réglé");
  if (!/^[a-z_]{1,30}$/.test(String(profil || ""))) throw refus(400, "profil illisible");
  const jeton = signer("entree", { portee: porteeSure(portee), profil, nom: String(nom || "").replace(/[<>]/g, "").slice(0, 80) }, ENTREE_S);
  if (jeton.length > MAX_JETON) throw refus(400, "périmètre trop long");
  return { adresse: `${CHEMIN}/entrer?j=${jeton}` };
};

/* ── données : sources du réglage, limitées au périmètre ───────────────── */
const garde = (E, portee, nom, vus = []) => {
  const Table = require("@saltcorn/data/models/table"), t = pris(E.tables, nom), table = t && Table.findOne({ name: nom });
  if (!table || vus.includes(nom)) throw refus(403, `table « ${nom} » sans périmètre déclaré`);
  if (t.via) {
    const mere = Table.findOne({ name: t.via });
    if (!donnees.champOk(table, t.champ) || !mere || !donnees.champOk(mere, t.valeur)) throw refus(500, `périmètre de « ${nom} » : champ inconnu`);
    return { [t.champ]: { inSelect: { table: t.via, field: t.valeur, tenant: require("@saltcorn/data/db").getTenantSchema(), where: garde(E, portee, t.via, [...vus, nom]) } } };
  }
  const err = [], si = donnees.validerSi(table, t.si, err, `périmètre de « ${nom} »`);
  if (err.length) throw refus(500, err[0]);
  const et = Object.keys(si).length ? [si] : [];
  if (portee.tout !== true) for (const [k, ids] of Object.entries(porteeSure(portee).par)) {
    const champ = pris(t.par, k);
    if (!donnees.champOk(table, champ)) throw refus(403, `périmètre « ${k} » inconnu pour « ${nom} »`);
    et.push({ [champ]: { in: ids } });
  }
  return et.length ? { and: et } : {};
};
const lire = async (E, acces, nom, query) => {
  const def = partie(E, "sources", nom, acces.profil);
  if (!def) throw refus(404, "introuvable");
  /* « champs » et « tris » : un nom, ou { champ, pour } */
  for (const k of ["champs", "tris"]) if (def[k]) def[k] = [].concat(def[k]).map((c) => (c && typeof c === "object" ? c.champ : c));
  const { err, plan } = donnees.valider(def);
  if (err.length) throw refus(500, "source invalide : " + err[0]);
  if (cles(plan.enfants).length || cles(plan.parents).length || Object.values(plan.filtres).some((f) => (f.enfants || []).length)) throw refus(403, "source non limitée au périmètre");
  const propres = Object.fromEntries(Object.entries(query || {}).filter(([k, v]) => k !== "_dz_frais" && typeof v === "string"));
  /* droits : le réglage de l'espace (écrit par un administrateur) et le périmètre, pas ceux d'un compte Saltcorn */
  return donnees.executer(plan, propres, { role_id: 1 }, (table) => garde(E, acces.portee, table));
};

/* ── pages : même habillage que l'application, avec ses seuls onglets ──── */
const tablesDe = (def) => [def.table, ...[...Object.values(def.comptes || {}), ...Object.values(def.filtres || {})].map((x) => x && x.table).filter(Boolean)];
const pageDe = (E, acces, nom) => {
  const P = partie(E, "pages", nom, acces.profil);
  if (!P) return null;
  const sources = [P.exige, ...(P.blocs || []).flatMap((b) => [b, ...(Array.isArray(b.champs) ? b.champs : [])])].map((x) => x && x.source).filter(Boolean);
  try { for (const s of sources) { const def = partie(E, "sources", s, acces.profil); if (def) tablesDe(def).forEach((t) => garde(E, acces.portee, t)); } } catch (e) { if (e.code === 403) return null; throw e; }
  return P;
};
const ongletsDe = (E, acces) => {
  const m = (acces ? selon([].concat(E.menu || []), acces.profil) : []).filter((x) => x && pageDe(E, acces, x.page));
  return m.length > 1 ? m : [];
};
/* l'onglet marqué : la page elle-même, sinon celle vers laquelle elle revient */
const actifDe = (E, acces, nom, P) => (ongletsDe(E, acces).some((x) => x.page === nom) ? nom : P.revenir && P.revenir.page);
const rendre = (E, cfg, req, { nom = "", titre, corps, sections = [], layout = "standard", actif, acces }) => {
  const st = require("@saltcorn/data/db/state").getState(), { headers } = require("./headers");
  const accueil = `${CHEMIN}/${E.accueil}`, logo = st.getConfig("site_logo_id"), icone = st.getConfig("favicon_id"), js = (x) => JSON.stringify(x).replace(/</g, "\\u003c");
  const plan = { [nom || "message"]: { title: titre, layout, charts: false, inline_sources: [], sections } };
  const tete = [
    ...(icone ? [{ headerTag: `<link rel="icon" type="image/png" href="/files/serve/${esc(icone)}">` }] : []),
    { headerTag: `<meta name="robots" content="noindex"><script>window.__dzDonnees=${js(CHEMIN + "/donnees/")};window.__dzAccueil=${js(nom || "message")};</script>` },
    ...headers({ ...cfg, application_ui: { enabled: true, pages: plan } }).filter((h) => !h.only_if),
  ];
  const onglets = ongletsDe(E, acces), ici = onglets.some((x) => x.page === actif) ? `${CHEMIN}/${actif}` : `${CHEMIN}/`;
  const menu = [...onglets.map((x) => ({ label: x.texte, link: `${CHEMIN}/${x.page}`, style: "dz-espace-onglet" })), ...(acces && acces.nom ? [{ label: acces.nom, link: "#", style: "disabled dz-espace-nom" }] : [])];
  const html = st.getLayout({ role_id: 100 }).wrap({
    title: titre, brand: { name: st.getConfig("site_name") || "", logo: logo ? `/files/serve/${logo}` : undefined },
    menu: menu.length ? [{ section: "", items: menu }] : [],
    alerts: [], currentUrl: ici, originalUrl: ici, body: `<div class="dz-ecran dz-page">${corps}</div>`, headers: tete, role: 100, req, bodyClass: onglets.length ? "dz-espace dz-espace-menu" : "dz-espace",
  });
  return html.replace(/(<a\b[^>]*\bnavbar-brand\b[^>]*\shref=")\/"/g, `$1${accueil}"`).replace('<html lang="en"', '<html lang="fr"');
};
const texte = (titre, phrase, lien) => `<div class="dz-ecran-titre"><h1>${esc(titre)}</h1></div><p>${esc(phrase)}</p>${lien ? `<p><a href="${esc(lien[0])}">${esc(lien[1])}</a></p>` : ""}`;

/* ── routes ────────────────────────────────────────────────────────────── */
const routes = (cfg) => {
  const E = lireReglage(cfg && cfg.espace);
  const proteger = (res) => { res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Frame-Options", "DENY"); res.setHeader("Referrer-Policy", "same-origin"); };
  const accesDe = (req) => verifier("acces", (req.cookies || {})[COOKIE]);
  const message = (req, res, statut, titre, phrase, lien, acces) => { res.status(statut); res.send(rendre(E, cfg, req, { titre, corps: texte(titre, phrase, lien), acces })); };
  const introuvable = (req, res, acces) => message(req, res, 404, "Page introuvable", "Cette page n'existe pas ou n'est plus disponible.", [`${CHEMIN}/${E.accueil}`, "← Retour à l'accueil"], acces);
  const recherche = (req) => (String(req.originalUrl || "").split("?")[1] || "").slice(0, 600);
  const adressePage = (req) => { const p = pris(E.pages, String(req.query.vers || "")) ? req.query.vers : E.accueil, q = new URLSearchParams(String(req.query.q || "").slice(0, 600)).toString(); return `${CHEMIN}/${p}${q ? "?" + q : ""}`; };
  const relancer = E && /^https?:\/\//.test(String(E.retour || "")) ? E.retour : null;
  const ouvert = (f) => async (req, res) => {
    proteger(res);
    if (!E) { res.status(404); return res.json({ erreur: "introuvable" }); }
    return f(req, res);
  };

  const entrer = ouvert(async (req, res) => {
    const encore = relancer ? [relancer, "Ouvrir à nouveau"] : null;
    /* deuxième passage : le navigateur a-t-il gardé l'accès ? (sinon la page et l'outil se renverraient la personne sans fin) */
    if (req.query.ok === "1") return accesDe(req) ? res.redirect(303, adressePage(req)) : message(req, res, 403, "Accès impossible", "Votre navigateur refuse les cookies de ce site. Autorisez-les, puis ouvrez à nouveau cette page.", encore);
    const a = verifier("entree", req.query.j);
    if (!a) return message(req, res, 403, "Lien expiré", "Ce lien ne sert qu'une minute. Ouvrez à nouveau la page.", encore);
    const https = req.secure === true || String((req.headers || {})["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
    res.cookie(COOKIE, signer("acces", a, ACCES_S), { httpOnly: true, secure: https, sameSite: "lax", path: CHEMIN, maxAge: ACCES_S * 1000 });
    const suite = new URLSearchParams({ ok: "1", ...(typeof req.query.vers === "string" ? { vers: req.query.vers } : {}), ...(typeof req.query.q === "string" ? { q: req.query.q } : {}) });
    return res.redirect(303, `${CHEMIN}/entrer?${suite}`);
  });

  const donneesDe = ouvert(async (req, res) => {
    const a = accesDe(req);
    if (!a) { res.status(401); return res.json({ erreur: "accès terminé" }); }
    try { res.json(await lire(E, a, String(req.params.nom || ""), req.query)); } catch (e) {
      const code = e.code && e.code < 600 ? e.code : 500;
      if (code !== 404) console.error("espace :", e.message);
      res.status(code); res.json({ erreur: code === 404 ? "introuvable" : "erreur de lecture" });
    }
  });

  const page = ouvert(async (req, res) => {
    const nom = String(req.params.page || ""), a = accesDe(req);
    if (!a) return relancer ? res.redirect(303, `${relancer}?${new URLSearchParams({ vers: nom, ...(recherche(req) ? { q: recherche(req) } : {}) })}`) : message(req, res, 401, "Accès terminé", "Ouvrez à nouveau cette page depuis votre outil habituel.");
    const P = pageDe(E, a, nom);
    if (!P) return introuvable(req, res, a);
    if (P.exige) {
      /* la page d'une ligne : ce qui n'est pas dans le périmètre répond comme ce qui n'existe pas */
      const id = req.query[P.exige.param];
      let lignes = [];
      /* « seul » : sans numéro, la page de la seule ligne de la personne (sa propre agence…) */
      if (id === undefined && P.exige.seul) {
        const r = await lire(E, a, P.exige.source, {});
        return r.total === 1 ? res.redirect(303, `${CHEMIN}/${esc(nom)}?${new URLSearchParams({ [P.exige.param]: r.lignes[0][P.exige.seul] })}`) : introuvable(req, res, a);
      }
      if (typeof id === "string" && /^[\w-]{1,60}$/.test(id)) try { lignes = (await lire(E, a, P.exige.source, { [P.exige.param]: id })).lignes || []; } catch (e) { if (!/invalid input syntax|out of range/.test(e.message)) throw e; }
      if (!lignes.length) return introuvable(req, res, a);
    }
    const { balise } = require("./views/ecran");
    const corps = (P.revenir ? `<a class="dz-ecran-retour" href="${CHEMIN}/${esc(P.revenir.page)}">${esc(P.revenir.texte)}</a>` : `<div class="dz-ecran-titre"><h1>${esc(P.titre)}</h1></div>`) + (P.blocs || []).map((b) => balise(b.libelles === true ? { ...b, libelles: E.libelles } : b)).join("");
    res.send(rendre(E, cfg, req, { nom, titre: P.titre, corps, sections: P.sections, layout: P.layout, actif: actifDe(E, a, nom, P), acces: a }));
  });

  /* l'ordre compte : « entrer » et « donnees » avant les pages */
  return [
    { url: `${CHEMIN}/entrer`, method: "get", callback: entrer },
    { url: `${CHEMIN}/donnees/:nom`, method: "get", callback: donneesDe },
    { url: `${CHEMIN}/:page`, method: "get", callback: page },
  ];
};

/* la liaison (autre module) appelle « ouvrir » par ce nom ; un module rechargé remplace l'ancien */
globalThis[Symbol.for("dysizz-ui.espace")] = { ouvrir };

module.exports = { routes, ouvrir, lireReglage, selon };
