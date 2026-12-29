/* dysizz-ui — sources de données : chiffres, courbes et listes calculés par la base.

   Une source (table dz_sources du tenant) décrit ce qu'on veut lire :
     { "table": "lead", "type": "agregat" | "serie" | "liste", … }
   Les pages la lisent en JSON : GET /dysizz/donnees/<nom>?<filtres>
   et le widget « tableau » l'affiche (chiffre clé, courbe, barres, liste).

   Pourquoi : un écran qui télécharge des tables entières pour compter dans le
   navigateur ralentit à mesure que les données grossissent. Ici la base ne
   renvoie que le résultat (quelques lignes), filtré, paginé et mis en cache.

   Sécurité :
     - seul un administrateur crée ou modifie une source ;
     - chaque nom de champ est vérifié contre la table (jamais collé tel quel) ;
     - toutes les valeurs venant de l'URL passent en paramètres SQL ;
     - seuls les filtres déclarés dans la source sont acceptés ;
     - lecteur : rôle ≤ rôle minimal de la source ET de chaque table lue,
       et propriété des lignes respectée hors administrateur ;
     - requête en lecture seule, arrêtée au bout de 5 s. */
"use strict";

const TABLE = "dz_sources";
const NOM_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/;
const TYPES = ["agregat", "serie", "liste"];
const FNS = ["count", "taux", "countunique", "sum", "avg", "min", "max", "mediane", "duree_moyenne", "duree_mediane"];
const PAS = { heure: "hour", jour: "day", semaine: "week", mois: "month", annee: "year" };
const PERIODES = { aujourdhui: 0, "7j": 7, "30j": 30, "90j": 90, "12m": 365 };
const MAX_LIGNES = 3000; /* groupes d'une source, au plus (« limite » : 50 sans réglage) */
const TIMEOUT_MS = 5000;
const ENTIER = /^-?\d{1,15}$/; /* un numéro lisible ; le reste ne correspond à aucune ligne */

/* ── stockage ──────────────────────────────────────────────────────────── */
const ensureTable = async () => {
  const Table = require("@saltcorn/data/models/table");
  const Field = require("@saltcorn/data/models/field");
  const { getState } = require("@saltcorn/data/db/state");
  let t = Table.findOne({ name: TABLE });
  if (t) return t;
  t = await Table.create(TABLE, { min_role_read: 1, min_role_write: 1, description: "Sources de données du kit Dysizz UI — à gérer depuis /dysizz-ui/sources" });
  const fields = [
    { name: "nom", label: "Nom", type: "String", required: true, is_unique: true },
    { name: "description", label: "Description", type: "String" },
    { name: "definition", label: "Définition (JSON)", type: "String" },
    { name: "role_min", label: "Rôle minimal", type: "Integer" },
    { name: "cache_s", label: "Cache (secondes)", type: "Integer" },
  ];
  for (const f of fields) await Field.create({ table: t, table_id: t.id, ...f });
  if (getState().refresh_tables) await getState().refresh_tables();
  return Table.findOne({ name: TABLE }) || t;
};

/* ── validation d'une définition ───────────────────────────────────────── */
const champOk = (table, nom) => typeof nom === "string" && !!table.fields.find((f) => f.name === nom);
const typeDe = (table, nom) => (table.fields.find((f) => f.name === nom) || {}).type;
const estDate = (table, nom) => { const t = typeDe(table, nom); return t && (t.name || t) === "Date"; };

/* conditions fixes { champ: valeur | [valeurs] | null | {gt,lt} } : champs vérifiés, valeurs scalaires */
/* dates relatives, résolues à chaque lecture : "@maintenant", "@aujourdhui", "@+7j" / "@-30j" (minuit local, dans N jours ou il y a N jours) */
const relatif = (v) => {
  if (v === "@maintenant") return new Date().toISOString();
  if (v === "@aujourdhui") return enUtc(aujourdhui(fuseau()) + "T00:00:00", fuseau());
  const m = typeof v === "string" && /^@([+-]\d{1,4})j$/.exec(v);
  return m ? enUtc(plusJours(aujourdhui(fuseau()), Number(m[1])) + "T00:00:00", fuseau()) : v;
};
const validerSi = (table, si, err, ou) => {
  if (si == null) return {};
  if (typeof si !== "object" || Array.isArray(si)) { err.push(`${ou} : « si » doit être un objet`); return {}; }
  const out = {};
  for (const [k, v] of Object.entries(si)) {
    /* « ou » : au moins une des conditions (chacune validée comme un « si ») */
    if (k === "ou") {
      if (!Array.isArray(v) || !v.length || v.length > 10) { err.push(`${ou} : « ou » doit être une liste de 1 à 10 conditions`); continue; }
      out.or = v.map((x) => validerSi(table, x, err, ou));
      continue;
    }
    if (!champOk(table, k)) { err.push(`${ou} : champ inconnu « ${k} » dans ${table.name}`); continue; }
    if (v === null || ["string", "number", "boolean"].includes(typeof v)) out[k] = relatif(v);
    else if (Array.isArray(v) && v.every((x) => ["string", "number"].includes(typeof x))) out[k] = { in: v };
    else if (typeof v === "object" && Object.keys(v).length === 1 && typeof v.vide === "boolean") out[k] = v.vide ? null : "__non_vide__";
    else if (typeof v === "object" && Object.keys(v).length === 1 && (typeof v.commence === "string" || typeof v.contient === "string")) {
      const t = String(v.commence ?? v.contient).replace(/[\\%_]/g, (c) => "\\" + c);
      out[k] = { ilike: v.commence !== undefined ? t + "%" : "%" + t + "%", fullMatch: true };
    } else if (typeof v === "object" && Object.keys(v).every((x) => ["gt", "lt", "non"].includes(x))) {
      if (v.non !== undefined) out[k] = { not: { in: [].concat(v.non) } };
      else out[k] = { ...(v.gt !== undefined ? { gt: relatif(v.gt) } : {}), ...(v.lt !== undefined ? { lt: relatif(v.lt) } : {}) };
    } else err.push(`${ou} : valeur non prise en charge pour « ${k} »`);
  }
  for (const [k, v] of Object.entries(out)) if (v === "__non_vide__") { delete out[k]; out.not = { ...(out.not || {}), [k]: null }; }
  return out;
};

const validerMesure = (table, nom, m, err) => {
  const ou = `mesure « ${nom} »`;
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(nom)) err.push(`${ou} : nom invalide (minuscules, chiffres, _)`);
  if (!m || !FNS.includes(m.fn)) { err.push(`${ou} : fn doit être ${FNS.join(", ")}`); return null; }
  if (m.fn.startsWith("duree_")) {
    if (!champOk(table, m.de) || !champOk(table, m.a)) err.push(`${ou} : « de » et « a » doivent être deux champs date de ${table.name}`);
  } else if (m.fn === "taux" && !(m.si && Object.keys(m.si).length)) err.push(`${ou} : « taux » demande une condition « si »`);
  else if (!["count", "taux"].includes(m.fn) && !champOk(table, m.champ)) err.push(`${ou} : champ « ${m.champ} » inconnu dans ${table.name}`);
  return { fn: m.fn, champ: m.champ, de: m.de, a: m.a, si: validerSi(table, m.si, err, ou) };
};

const valider = (def) => {
  const Table = require("@saltcorn/data/models/table");
  const err = [];
  if (!def || typeof def !== "object") return { err: ["définition vide ou illisible"] };
  const table = Table.findOne({ name: def.table });
  if (!table || table.name === TABLE) return { err: [`table « ${def.table} » introuvable`] };
  const type = def.type || "agregat";
  if (!TYPES.includes(type)) err.push(`type doit être ${TYPES.join(", ")}`);
  const plan = { table: table.name, type, fixe: validerSi(table, def.fixe, err, "fixe"), filtres: {}, mesures: {} };

  for (const [param, f] of Object.entries(def.filtres || {})) {
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(param)) { err.push(`filtre « ${param} » : nom invalide`); continue; }
    const spec = typeof f === "string" ? { mode: f, champ: param } : { champ: param, ...f };
    if (spec.mode === "cherche") {
      const champs = [].concat(spec.champs || []);
      if (!champs.every((c) => champOk(table, c))) err.push(`filtre « ${param} » : champs de recherche inconnus`);
      /* recherche aussi dans des tables liées : { table, ref, champ, si } */
      const enfants = [];
      for (const e of [].concat(spec.enfants || [])) {
        const ct = Table.findOne({ name: e && e.table });
        if (!ct || !champOk(ct, e.ref) || !champOk(ct, e.champ)) { err.push(`filtre « ${param} » : table liée ou champ inconnu`); continue; }
        enfants.push({ table: ct.name, ref: e.ref, champ: e.champ, si: validerSi(ct, e.si, err, `filtre « ${param} »`) });
      }
      if (!champs.length && !enfants.length) err.push(`filtre « ${param} » : aucun champ de recherche`);
      plan.filtres[param] = { mode: "cherche", champs, enfants };
    } else if (["egal", "periode", "vide", "min", "max", "commence"].includes(spec.mode)) {
      if (!champOk(table, spec.champ)) { err.push(`filtre « ${param} » : champ « ${spec.champ} » inconnu`); continue; }
      if (spec.mode === "periode" && !estDate(table, spec.champ)) err.push(`filtre « ${param} » : « ${spec.champ} » n'est pas une date`);
      const t = typeDe(table, spec.champ);
      plan.filtres[param] = { mode: spec.mode, champ: spec.champ, texte: ["String", "HTML"].includes((t && t.name) || t), entier: ((t && t.name) || t) === "Integer" };
      /* noms des paramètres de période (par défaut du, au, periode, j) */
      if (spec.mode === "periode") for (const k of ["du", "au", "jours", "raccourci"]) if (spec[k] && /^[a-z][a-z0-9_]{0,20}$/.test(spec[k])) plan.filtres[param][k] = spec[k];
    } else if (spec.mode === "lien") {
      /* valeur lue dans une autre table : ?id=12 → champ = (champ de la ligne cle = 12 dans table)
         ex. l'e-mail d'origine d'une demande : { mode: "lien", champ: "id", table: "lead", cle: "id", valeur: "email_brut" } */
      const lt = Table.findOne({ name: spec.table });
      if (!champOk(table, spec.champ) || !lt || !champOk(lt, spec.cle || "id") || !champOk(lt, spec.valeur)) { err.push(`filtre « ${param} » : lien vers une table ou un champ inconnu`); continue; }
      const tc = typeDe(lt, spec.cle || "id");
      plan.filtres[param] = { mode: "lien", champ: spec.champ, table: lt.name, cle: spec.cle || "id", valeur: spec.valeur, entier: ((tc && tc.name) || tc) === "Integer" };
      plan.liens = [...(plan.liens || []), { table: lt.name }];
    } else if (spec.mode === "sauf") {
      if (!champOk(table, spec.champ)) { err.push(`filtre « ${param} » : champ « ${spec.champ} » inconnu`); continue; }
      const ts = typeDe(table, spec.champ);
      plan.filtres[param] = { mode: "sauf", champ: spec.champ, entier: ((ts && ts.name) || ts) === "Integer" };
    } else if (spec.mode === "choix") {
      /* valeur du paramètre → condition prédéfinie : { "1": {si…}, "0": {si…} } */
      const options = {};
      for (const [val, si] of Object.entries(spec.options || {})) {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(val)) { err.push(`filtre « ${param} » : valeur « ${val} » invalide`); continue; }
        options[val] = validerSi(table, si, err, `filtre « ${param} »`);
      }
      if (!Object.keys(options).length) err.push(`filtre « ${param} » : aucune option`);
      plan.filtres[param] = { mode: "choix", options };
      /* option appliquée quand le paramètre est absent (ex. doublons repliés sauf ?tout=1) */
      if (spec.defaut !== undefined) {
        if (options[String(spec.defaut)]) plan.filtres[param].defaut = String(spec.defaut);
        else err.push(`filtre « ${param} » : défaut « ${spec.defaut} » absent des options`);
      }
    } else if (spec.mode === "existe") {
      /* ?x=1 : lignes qui ont au moins une ligne liée dans une autre table ; ?x=0 : celles qui n'en ont aucune
         ex. les biens qui ont reçu une demande : { mode: "existe", champ: "bien", table: "demande", valeur: "bien" } */
      const lt = Table.findOne({ name: spec.table });
      if (!champOk(table, spec.champ) || !lt || !champOk(lt, spec.valeur)) { err.push(`filtre « ${param} » : lien vers une table ou un champ inconnu`); continue; }
      plan.filtres[param] = { mode: "existe", champ: spec.champ, table: lt.name, valeur: spec.valeur, si: validerSi(lt, spec.si, err, `filtre « ${param} »`) };
      plan.liens = [...(plan.liens || []), { table: lt.name }];
    } else err.push(`filtre « ${param} » : mode doit être egal, periode, vide, cherche, min, max, commence, choix, lien, sauf ou existe`);
  }
  if (Object.values(plan.filtres).filter((f) => f.mode === "periode").length > 1) err.push("un seul filtre de période par source");

  if (type === "liste") {
    const champs = [].concat(def.champs || ["id"]);
    if (!champs.includes("id")) champs.unshift("id");
    for (const c of champs) if (!champOk(table, c)) err.push(`champ « ${c} » inconnu dans ${table.name}`);
    plan.champs = champs;
    /* nombre ou somme des lignes liées d'une autre table, lus en une fois pour toute la liste, et triables :
       { table, ref, cle, fn: count | sum, champ, si } ; ref = cle ; aucune ligne liée : 0 */
    plan.comptes = {};
    for (const [nom, e] of Object.entries(def.comptes || {})) {
      if (!/^[a-z][a-z0-9_]{0,40}$/.test(nom) || champOk(table, nom)) { err.push(`compte « ${nom} » : nom invalide ou déjà pris par un champ`); continue; }
      const ct = Table.findOne({ name: e && e.table }), fn = (e && e.fn) || "count";
      if (!ct || !champOk(ct, e.ref) || !champOk(table, e.cle)) { err.push(`compte « ${nom} » : table, « ref » ou « cle » inconnus`); continue; }
      if (!["count", "sum"].includes(fn) || (fn === "sum" && !champOk(ct, e.champ))) { err.push(`compte « ${nom} » : fn doit être count, ou sum avec « champ »`); continue; }
      plan.comptes[nom] = { table: ct.name, ref: e.ref, cle: e.cle, fn, champ: e.champ, si: validerSi(ct, e.si, err, `compte « ${nom} »`) };
    }
    const tris = [].concat(def.tris || [def.tri || "id"]);
    for (const c of tris) if (!champOk(table, c) && !Object.hasOwn(plan.comptes, c)) err.push(`tri « ${c} » inconnu`);
    plan.tris = tris;
    plan.tri = def.tri && tris.includes(def.tri) ? def.tri : tris[0];
    plan.sens = def.sens === "asc" ? "asc" : "desc";
    plan.par_page = Math.min(Math.max(+def.par_page || 50, 1), 200);
    /* valeur d'une ligne parente, via un champ clé : { champ, table, valeur } ; « liste » : le champ contient plusieurs numéros (« 3, 1, 2 ») */
    plan.parents = {};
    for (const [nom, e] of Object.entries(def.parents || {})) {
      if (!/^[a-z][a-z0-9_]{0,40}$/.test(nom) || champOk(table, nom)) { err.push(`parent « ${nom} » : nom invalide ou déjà pris par un champ`); continue; }
      const pt = Table.findOne({ name: e && e.table });
      if (!pt || !champOk(table, e.champ) || !champOk(pt, e.valeur)) { err.push(`parent « ${nom} » : table, champ clé ou valeur inconnus`); continue; }
      plan.parents[nom] = { table: pt.name, champ: e.champ, valeur: e.valeur, liste: e.liste === true };
    }
    plan.enfants = {};
    for (const [nom, e] of Object.entries(def.enfants || {})) {
      if (!/^[a-z][a-z0-9_]{0,40}$/.test(nom) || champOk(table, nom)) { err.push(`enfant « ${nom} » : nom invalide ou déjà pris par un champ`); continue; }
      const ct = Table.findOne({ name: e && e.table });
      if (!ct) { err.push(`enfant « ${nom} » : table « ${e && e.table} » introuvable`); continue; }
      if (!champOk(ct, e.ref)) { err.push(`enfant « ${nom} » : champ de lien « ${e.ref} » inconnu dans ${ct.name}`); continue; }
      const fn = e.fn || "dernier";
      if (!["dernier", "premier", "count", "sum", "min", "max"].includes(fn)) err.push(`enfant « ${nom} » : fn doit être dernier, premier, count, sum, min ou max`);
      if (fn !== "count" && !champOk(ct, e.champ)) err.push(`enfant « ${nom} » : champ « ${e.champ} » inconnu dans ${ct.name}`);
      const cle = e.cle || "id";
      if (!champOk(table, cle)) err.push(`enfant « ${nom} » : colonne « ${cle} » inconnue dans ${table.name}`);
      plan.enfants[nom] = { table: ct.name, ref: e.ref, cle, champ: e.champ, fn, si: validerSi(ct, e.si, err, `enfant « ${nom} »`) };
    }
  } else {
    const mesures = def.mesures || { total: { fn: "count" } };
    for (const [nom, m] of Object.entries(mesures)) { const v = validerMesure(table, nom, m, err); if (v) plan.mesures[nom] = v; }
    if (!Object.keys(plan.mesures).length) err.push("au moins une mesure");
    const g = def.groupe;
    if (type === "serie") {
      const gg = typeof g === "string" ? { champ: g, par: "jour" } : g || {};
      if (!champOk(table, gg.champ) || !estDate(table, gg.champ)) err.push("série : « groupe.champ » doit être un champ date");
      if (!PAS[gg.par || "jour"] && gg.par !== "auto") err.push(`série : « groupe.par » doit être ${Object.keys(PAS).join(", ")} ou auto`);
      plan.groupe = { champ: gg.champ, par: gg.par || "jour" };
    } else if (g) {
      const gg = typeof g === "string" ? { champ: g } : g;
      if (!champOk(table, gg.champ)) err.push(`groupe : champ « ${gg.champ} » inconnu`);
      plan.groupe = { champ: gg.champ, par: gg.par && PAS[gg.par] ? gg.par : null };
    }
    plan.limite = Math.min(Math.max(+def.limite || 50, 1), MAX_LIGNES);
    /* « ordre: "cle" » : groupes rangés par nom (une longue liste à choisir), au lieu du plus grand au plus petit */
    plan.parCle = def.ordre === "cle";
    plan.comparer = !!def.comparer;
  }
  return { err, plan };
};

/* ── construction SQL ──────────────────────────────────────────────────── */
const q = (s) => `"${String(s).replace(/"/g, "")}"`;

/* compteur de paramètres partagé entre les morceaux d'une même requête */
const params = () => {
  const values = [];
  return { values, push: (v) => { values.push(v); return `$${values.length}`; } };
};
const whereSql = (obj, ph) => {
  if (!obj || !Object.keys(obj).length) return "";
  const { mkWhere } = require("@saltcorn/db-common/internal");
  const { where, values } = mkWhere(obj, false, ph.values.length);
  ph.values.push(...values);
  return where.replace(/^where /, "");
};

const fuseau = () => {
  const { getState } = require("@saltcorn/data/db/state");
  const tz = (getState().getConfig && getState().getConfig("timezone")) || "Europe/Paris";
  try { Intl.DateTimeFormat("fr-FR", { timeZone: tz }); return tz; } catch (e) { return "Europe/Paris"; }
};

const jourIso = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !isNaN(Date.parse(s)) ? s : null);
const plusJours = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const aujourdhui = (tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const jourDe = (iso, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
/* série « auto » : par jour sur un mois ou moins, par semaine au-delà ou sans période */
const PAR_AUTO_JOURS = 31;
const parDe = (g, periode) => {
  if (g.par !== "auto") return g.par;
  const jours = periode && periode.du && periode.au ? (Date.parse(periode.au) - Date.parse(periode.du)) / 864e5 : Infinity;
  return jours <= PAR_AUTO_JOURS ? "jour" : "semaine";
};

/* période demandée → bornes [du, au[ en jours locaux */
const bornes = (query, tz, f = {}) => {
  const du = jourIso(query[f.du || "du"]), au = jourIso(query[f.au || "au"]);
  /* dès qu'une date est posée, elle prime sur les raccourcis */
  if (du || au) return { du, au: au ? plusJours(au, 1) : null };
  const p = String(query[f.raccourci || "periode"] || "");
  if (p in PERIODES) { const auj = aujourdhui(tz); return { du: plusJours(auj, -PERIODES[p]), au: plusJours(auj, 1) }; }
  /* « reçu depuis N jours », glissant à l'instant près */
  const j = Number(query[f.jours || "j"]);
  if (Number.isFinite(j) && j > 0 && j <= 3650) return { depuis: new Date(Date.now() - j * 864e5).toISOString() };
  return null;
};

/* filtres de l'URL → objet where (seuls les filtres déclarés) ; « garde(table) » : condition imposée aux lignes d'une autre table lue au passage */
const whereDe = (plan, query, tz, decalage, garde) => {
  /* une condition vide (celui qui voit tout) donnerait « and () » en SQL */
  const toutes = (...c) => ({ and: c.filter((x) => x && Object.keys(x).length) });
  const where = { ...plan.fixe };
  const extras = [];
  let periode = null;
  for (const [param, f] of Object.entries(plan.filtres)) {
    if (f.mode === "periode") {
      const b = bornes(query, tz, f);
      if (!b) continue;
      if (b.depuis) {
        /* fenêtre glissante : la période précédente est la même durée juste avant */
        if (decalage) {
          const debut = new Date(2 * Date.parse(b.depuis) - Date.now()).toISOString();
          where[f.champ] = [{ gt: debut, equal: true }, { lt: b.depuis }];
        } else where[f.champ] = { gt: b.depuis, equal: true };
        /* en jours locaux, pour comparer et pour compléter une série (le premier jour est partiel) */
        periode = { champ: f.champ, du: jourDe(b.depuis, tz), au: plusJours(aujourdhui(tz), 1) };
        continue;
      }
      periode = { ...b, champ: f.champ };
      let { du, au } = b;
      if (decalage && du && au) { const n = Math.round((Date.parse(au) - Date.parse(du)) / 864e5); au = du; du = plusJours(du, -n); }
      const cond = [];
      if (du) cond.push({ gt: `${du}T00:00:00`, equal: true });
      if (au) cond.push({ lt: `${au}T00:00:00` });
      /* bornes exprimées dans le fuseau du site */
      where[f.champ] = cond.map((c) => { const k = c.gt ? "gt" : "lt"; return { ...c, [k]: enUtc(c[k], tz) }; });
      continue;
    }
    const v = query[param];
    if (f.mode === "choix" && f.defaut !== undefined && (v === undefined || v === "" || !f.options[String(v)])) {
      where.and = [...(where.and || []), f.options[f.defaut]];
      continue;
    }
    if (v === undefined || v === "") continue;
    if (f.mode === "egal") {
      const vals = String(v).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50).filter((x) => !f.entier || ENTIER.test(x));
      where[f.champ] = vals.length === 1 ? vals[0] : { in: vals };
    } else if (f.mode === "min" || f.mode === "max") {
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n)) continue;
      /* colonnes texte (« 120 m² ») : comparées en nombre, sans être modifiées */
      extras.push({ champ: f.champ, texte: f.texte, op: f.mode === "min" ? ">=" : "<=", n });
    } else if (f.mode === "commence") {
      where[f.champ] = { ilike: String(v).slice(0, 40).replace(/[\\%_]/g, (c) => "\\" + c) + "%", fullMatch: true };
    } else if ((f.mode === "lien" || f.mode === "sauf") && f.entier && !ENTIER.test(String(v))) {
      /* identifiant illisible : aucune ligne pour lien, aucune exclusion pour sauf */
      if (f.mode === "lien") where.and = [...(where.and || []), { [f.champ]: { in: [] } }];
    } else if (f.mode === "lien") {
      const db = require("@saltcorn/data/db");
      where.and = [...(where.and || []), { [f.champ]: { inSelect: { table: f.table, field: f.valeur, tenant: db.getTenantSchema(), where: toutes({ [f.cle]: String(v).slice(0, 100) }, garde && garde(f.table)) } } }];
    } else if (f.mode === "existe") {
      if (v !== "1" && v !== "0") continue;
      const db = require("@saltcorn/data/db");
      /* « not in » avec une valeur vide dans la liste ne rendrait rien : les lignes liées sans valeur sont écartées */
      const ont = { [f.champ]: { inSelect: { table: f.table, field: f.valeur, tenant: db.getTenantSchema(), where: toutes({ not: { [f.valeur]: null } }, f.si, garde && garde(f.table)) } } };
      where.and = [...(where.and || []), v === "1" ? ont : { not: ont }];
    } else if (f.mode === "sauf") {
      where.and = [...(where.and || []), { not: { [f.champ]: String(v).slice(0, 100) } }];
    } else if (f.mode === "choix") {
      const si = f.options[String(v)];
      if (si) where.and = [...(where.and || []), si];
    } else if (f.mode === "vide") {
      if (v === "oui") where[f.champ] = null;
      else if (v === "non") where.not = { ...(where.not || {}), [f.champ]: null };
    } else if (f.mode === "cherche") {
      /* % et _ sont du texte, pas des jokers */
      const t = String(v).slice(0, 100).replace(/[\\%_]/g, (c) => "\\" + c);
      const db = require("@saltcorn/data/db");
      where.or = [
        ...f.champs.map((c) => ({ [c]: { ilike: t } })),
        ...(f.enfants || []).map((e) => ({ id: { inSelect: { table: e.table, field: e.ref, tenant: db.getTenantSchema(), where: { ...e.si, [e.champ]: { ilike: t } } } } })),
      ];
    }
  }
  return { where, periode, extras };
};

/* where + conditions numériques + condition imposée (toujours en plus des filtres, jamais à leur place), dans le même compteur de paramètres */
const clause = (where, extras, ph, impose) => {
  const parts = [];
  for (const x of [where, impose]) { const w = whereSql(x, ph); if (w) parts.push(w); }
  for (const x of extras || []) {
    const col = x.texte ? `nullif(replace(regexp_replace(a.${q(x.champ)}::text, '[^0-9,.-]', '', 'g'), ',', '.'), '')::numeric` : `a.${q(x.champ)}`;
    parts.push(`${col} ${x.op} ${ph.push(x.n)}`);
  }
  return parts.join(" and ");
};

/* « 2026-09-01T00:00:00 » heure de Paris → instant UTC ISO */
const enUtc = (local, tz) => {
  const guess = new Date(local + "Z");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(guess);
  const g = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const vu = Date.UTC(+g.year, +g.month - 1, +g.day, +g.hour, +g.minute, +g.second);
  return new Date(guess.getTime() - (vu - guess.getTime())).toISOString();
};

const mesureSql = (m, ph) => {
  const filtre = m.si && Object.keys(m.si).length ? ` filter (where ${whereSql(m.si, ph)})` : "";
  switch (m.fn) {
    case "count": return `count(*)${filtre}`;
    /* part des lignes qui remplissent « si », en %, à une décimale */
    case "taux": return `round(100.0 * count(*)${filtre} / nullif(count(*), 0), 1)`;
    case "countunique": return `count(distinct a.${q(m.champ)})${filtre}`;
    case "mediane": return `percentile_cont(0.5) within group (order by a.${q(m.champ)})${filtre}`;
    case "duree_moyenne": return `avg(extract(epoch from (a.${q(m.a)} - a.${q(m.de)})) / 60)${filtre}`;
    case "duree_mediane": return `percentile_cont(0.5) within group (order by extract(epoch from (a.${q(m.a)} - a.${q(m.de)})) / 60)${filtre}`;
    default: return `${m.fn}(a.${q(m.champ)})${filtre}`;
  }
};

const nombre = (v) => (v === null || v === undefined ? null : isNaN(+v) ? v : Math.round(+v * 100) / 100);

/* lecture seule, arrêtée au bout de TIMEOUT_MS. Client dédié : db.withTransaction
   ne fait pas passer db.query dans la transaction (vérifié sur 1.6.2). */
const lire = async (sql, values) => {
  const db = require("@saltcorn/data/db");
  const c = await db.getClient();
  try {
    await c.query("begin read only");
    await c.query(`set local statement_timeout = ${TIMEOUT_MS}`);
    const r = await c.query(sql, values);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally { c.release(); }
};

/* « garde » (src/espace.js) : table → condition que chaque ligne lue doit remplir, quels que soient les filtres */
const executer = async (plan, query, user, garde) => {
  const Table = require("@saltcorn/data/models/table");
  const db = require("@saltcorn/data/db");
  const schema = db.getTenantSchemaPrefix();
  const table = Table.findOne({ name: plan.table });
  const tz = fuseau();
  const ph = params();
  const impose = garde ? garde(plan.table) : null;
  const { where, periode, extras } = whereDe(plan, query, tz, false, garde);
  /* rôle au-dessus du minimum de lecture : seulement ses propres lignes (propriété) */
  if (user.role_id > (table.min_role_read ?? 1)) {
    const r = table.updateWhereWithOwnership(where, user, true);
    if (r && r.notAuthorized) throw Object.assign(new Error("accès refusé"), { code: 403 });
  }
  const w = clause(where, extras, ph, impose);
  const from = `${schema}${q(plan.table)} a${w ? ` where ${w}` : ""}`;

  if (plan.type === "liste") {
    const tri = plan.tris.includes(query.tri) ? query.tri : plan.tri;
    const sens = query.sens === "asc" ? "asc" : query.sens === "desc" ? "desc" : plan.sens;
    const parPage = Math.min(Math.max(+query.par_page || plan.par_page, 1), 200);
    const page = Math.max(Math.floor(+query.page || 1), 1);
    const cols = plan.champs.map((c) => `a.${q(c)}`);
    for (const [nom, e] of Object.entries(plan.parents || {}))
      cols.push(e.liste
        ? `(select string_agg(coalesce(p.${q(e.valeur)}::text, 'n° ' || n.v), ', ' order by p.${q(e.valeur)}::text nulls last, n.v) from (select distinct v from regexp_split_to_table(a.${q(e.champ)}::text, '[^0-9]+') v where v <> '') n left join ${schema}${q(e.table)} p on p."id"::text = n.v) as ${q(nom)}`
        : `(select p.${q(e.valeur)} from ${schema}${q(e.table)} p where p."id" = a.${q(e.champ)}) as ${q(nom)}`);
    for (const [nom, e] of Object.entries(plan.enfants)) {
      const extra = e.si && Object.keys(e.si).length ? ` and ${whereSql(e.si, ph)}` : "";
      const base = `from ${schema}${q(e.table)} c where c.${q(e.ref)} = a.${q(e.cle || "id")}${extra}`;
      const sub = e.fn === "count" ? `select count(*)::int ${base}`
        : ["sum", "min", "max"].includes(e.fn) ? `select ${e.fn}(c.${q(e.champ)}) ${base}`
        : `select c.${q(e.champ)} ${base} order by c."id" ${e.fn === "premier" ? "asc" : "desc"} limit 1`;
      cols.push(`(${sub}) as ${q(nom)}`);
    }
    let liees = "", triSql = `a.${q(tri)}`;
    Object.entries(plan.comptes).forEach(([nom, e], i) => {
      const wc = clause(e.si, [], ph, garde ? garde(e.table) : null), valeur = `coalesce(k${i}.dz_n, 0)`;
      liees += ` left join (select ${q(e.ref)} as dz_cle, ${e.fn === "count" ? "count(*)::int" : `sum(${q(e.champ)})::float8`} as dz_n from ${schema}${q(e.table)}${wc ? ` where ${wc}` : ""} group by 1) k${i} on k${i}.dz_cle = a.${q(e.cle)}`;
      cols.push(`${valeur} as ${q(nom)}`);
      if (nom === tri) triSql = valeur;
    });
    const lim = ph.push(parPage), off = ph.push((page - 1) * parPage);
    const lignes = await lire(`select ${cols.join(", ")} from ${schema}${q(plan.table)} a${liees}${w ? ` where ${w}` : ""} order by ${triSql} ${sens} nulls last, a."id" ${sens} limit ${lim} offset ${off}`, ph.values);
    const ph2 = params();
    const w2 = clause(where, extras, ph2, impose);
    const total = +(await lire(`select count(*) as n from ${schema}${q(plan.table)} a${w2 ? ` where ${w2}` : ""}`, ph2.values))[0].n;
    return { type: "liste", lignes, total, page, par_page: parPage, tri, sens, tris: plan.tris };
  }

  const mesures = Object.entries(plan.mesures).map(([nom, m]) => `${mesureSql(m, ph)} as ${q(nom)}`);
  const noms = Object.keys(plan.mesures);
  const propre = (r) => { const o = {}; for (const n of noms) o[n] = nombre(r[n]); return o; };

  if (!plan.groupe) {
    const r = (await lire(`select ${mesures.join(", ")} from ${from}`, ph.values))[0] || {};
    const out = { type: "agregat", valeurs: propre(r) };
    if (plan.comparer && periode && periode.du && periode.au) {
      const php = params();
      const prec = whereDe(plan, query, tz, true, garde);
      const wp = clause(prec.where, prec.extras, php, impose);
      const mp = Object.entries(plan.mesures).map(([nom, m]) => `${mesureSql(m, php)} as ${q(nom)}`);
      const rp = (await lire(`select ${mp.join(", ")} from ${schema}${q(plan.table)} a${wp ? ` where ${wp}` : ""}`, php.values))[0] || {};
      out.precedent = propre(rp);
    }
    return out;
  }

  const g = plan.groupe;
  const par = parDe(g, periode);
  const cle = par
    ? `to_char(date_trunc('${PAS[par]}', a.${q(g.champ)} at time zone ${ph.push(tz)}), '${par === "heure" ? "YYYY-MM-DD\"T\"HH24" : "YYYY-MM-DD"}')`
    : `a.${q(g.champ)}`;
  const ordre = par || plan.parCle ? "1 asc" : `2 desc nulls last`;
  const rows = await lire(`select ${cle} as cle, ${mesures.join(", ")} from ${from} group by 1 order by ${ordre} limit ${plan.type === "serie" ? 2000 : plan.limite}`, ph.values);
  let lignes = rows.map((r) => ({ cle: r.cle, ...propre(r) }));
  if (plan.type === "serie" && (par === "jour" || par === "semaine" || par === "mois")) lignes = remplir(lignes, par, periode, noms);
  return { type: plan.type, par: par || null, lignes };
};

/* série continue : les jours sans donnée valent 0 (sinon la courbe ment) */
const remplir = (lignes, par, periode, noms) => {
  if (!lignes.length && !periode) return lignes;
  const par0 = new Map(lignes.map((l) => [l.cle, l]));
  const debut = (periode && periode.du) || (lignes[0] && lignes[0].cle);
  const fin = (periode && periode.au && plusJours(periode.au, -1)) || (lignes[lignes.length - 1] && lignes[lignes.length - 1].cle);
  if (!debut || !fin) return lignes;
  const aligne = (iso) => {
    const d = new Date(iso + "T00:00:00Z");
    if (par === "semaine") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    if (par === "mois") d.setUTCDate(1);
    return d;
  };
  const out = [];
  for (let d = aligne(debut), n = 0; d <= new Date(fin + "T00:00:00Z") && n < 800; n++) {
    const k = d.toISOString().slice(0, 10);
    out.push(par0.get(k) || { cle: k, ...Object.fromEntries(noms.map((x) => [x, 0])) });
    if (par === "jour") d.setUTCDate(d.getUTCDate() + 1);
    else if (par === "semaine") d.setUTCDate(d.getUTCDate() + 7);
    else d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
};

/* ── lecture d'une source (route publique, droits vérifiés) ────────────── */
const CACHE = new Map();
const cacheVider = () => CACHE.clear();

const trouver = async (nom) => {
  const Table = require("@saltcorn/data/models/table");
  const t = Table.findOne({ name: TABLE });
  if (!t) return null;
  return await t.getRow({ nom });
};

const peutLire = (plan, user) => {
  const Table = require("@saltcorn/data/models/table");
  const t = Table.findOne({ name: plan.table });
  if (!t) return false;
  /* table principale : rôle suffisant, ou propriété des lignes (vérifiée à l'exécution) */
  const principale = user.role_id <= (t.min_role_read ?? 1) || (user.role_id < 100 && !!(t.ownership_field_id || t.ownership_formula));
  /* tables enfants : rôle suffisant, sans exception */
  const enfants = [...Object.values(plan.enfants || {}), ...Object.values(plan.parents || {}), ...Object.values(plan.comptes || {}), ...(plan.liens || [])].every((e) => { const c = Table.findOne({ name: e.table }); return c && user.role_id <= (c.min_role_read ?? 1); });
  return principale && enfants;
};

const lireSource = async (nom, query, user) => {
  const db = require("@saltcorn/data/db");
  const src = await trouver(nom);
  if (!src) throw Object.assign(new Error("source introuvable"), { code: 404 });
  if (user.role_id > (src.role_min ?? 1)) throw Object.assign(new Error("accès refusé"), { code: 403 });
  let def;
  try { def = JSON.parse(src.definition || "{}"); } catch (e) { throw Object.assign(new Error("définition illisible"), { code: 500 }); }
  const { err, plan } = valider(def);
  if (err.length) throw Object.assign(new Error("source invalide : " + err[0]), { code: 500 });
  if (!peutLire(plan, user)) throw Object.assign(new Error("accès refusé"), { code: 403 });
  const frais = query && query._dz_frais === "1";
  const propres = Object.fromEntries(Object.entries(query || {}).filter(([k, v]) => k !== "_dz_frais" && typeof v === "string").sort());
  const cle = JSON.stringify([db.getTenantSchema(), nom, user.role_id === 1 ? "admin" : user.id || "public", propres]);
  const ttl = Math.max(0, src.cache_s ?? 30) * 1000;
  const hit = CACHE.get(cle);
  if (!frais && ttl && hit && hit.t > Date.now() - ttl) return { ...hit.r, cache: true };
  const t0 = Date.now();
  const r = await executer(plan, propres, user);
  r.ms = Date.now() - t0;
  if (ttl) { CACHE.set(cle, { t: Date.now(), r }); if (CACHE.size > 1000) CACHE.delete(CACHE.keys().next().value); }
  return r;
};

const route = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const nom = String((req.params && req.params.nom) || "");
  if (!NOM_RE.test(nom)) return res.status(404).json({ erreur: "source introuvable" });
  try {
    const user = req.user || { role_id: 100 };
    res.json(await lireSource(nom, req.query || {}, user));
  } catch (e) {
    const code = e.code && e.code < 600 ? e.code : 500;
    if (code === 500 && req.user && req.user.role_id === 1) return res.status(500).json({ erreur: String(e.message || e) });
    res.status(code).json({ erreur: code === 500 ? "erreur de lecture" : e.message });
  }
};

module.exports = { TABLE, NOM_RE, champOk, validerSi, ensureTable, valider, executer, lireSource, route, cacheVider, trouver, _enUtc: enUtc, _bornes: bornes };
