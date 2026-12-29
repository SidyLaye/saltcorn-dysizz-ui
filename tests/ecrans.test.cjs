/* Quelle page est affichée, qui peut l'ouvrir, et où aller après la connexion. */
"use strict";
const assert = require("node:assert/strict"), Module = require("module"), vm = require("node:vm");
const bloc = { above: [{ view: "dz_ecran", configuration: { source: "x", vue: "liste" } }] };
const pages = [
  { name: "leads", min_role: 40, layout: bloc }, { name: "tickets", min_role: 80, layout: bloc }, { name: "conge", min_role: 40, layout: bloc },
  { name: "etat", min_role: 1, layout: bloc }, { name: "demo", min_role: 1, layout: { type: "html", contents: "démo" } }, { name: "lien", min_role: 100, layout: bloc },
];
const vues = [{ name: "fiche", min_role: 40 }, { name: "secret", min_role: 1 }];
const cfg = { home_page_by_role: { 1: "leads", 40: "leads", 80: "tickets" } };
const orig = Module._load;
Module._load = function (name, ...args) {
  if (name === "@saltcorn/data/models/page") return { findOne: ({ name: n }) => pages.find((p) => p.name === n) };
  if (name === "@saltcorn/data/models/view") return { findOne: ({ name: n }) => vues.find((v) => v.name === n) };
  if (name === "@saltcorn/data/db/state") return { getState: () => ({ getConfig: (k, d) => (k in cfg ? cfg[k] : d) }) };
  if (name.startsWith("@saltcorn/")) return class {};
  return orig.call(this, name, ...args);
};
try {
  const { pageDe, genre, apresConnexion, suite } = require("../src/ecrans");
  const { headers } = require("../src/headers");
  const req = (originalUrl, role) => ({ originalUrl, user: role ? { id: 9, role_id: role } : undefined, query: {} });

  /* la page réellement affichée, y compris à l'accueil (« / » suit le rôle) */
  assert.equal(pageDe(req("/page/conge?id=3", 40)), "conge");
  assert.equal(pageDe(req("/", 40)), "leads");
  assert.equal(pageDe(req("/?periode=7j", 80)), "tickets");
  assert.equal(pageDe(req("/", null)), "", "personne de connecté : pas de page d'accueil");
  assert.equal(pageDe(req("/pageedit/edit/leads", 1)), "");

  /* même présentation sur tous les écrans de l'application ; ni démo, ni page publique, ni administration */
  assert.equal(genre(req("/page/conge", 40)), "ecran");
  assert.equal(genre(req("/page/demo", 1)), "");
  assert.equal(genre(req("/page/lien", null)), "");
  assert.equal(genre(req("/table", 1)), "");
  for (const u of ["/auth/settings", "/notifications", "/plugins/user_configure/any-bootstrap-theme"]) assert.equal(genre(req(u, 40)), "compte", u);

  /* injection : l'accueil reçoit le plan de sa page, un écran non réglé reçoit la présentation commune */
  const plan = { enabled: true, pages: { leads: { title: "Demandes" } } };
  const h = headers({ application_ui: JSON.stringify(plan) });
  const joue = (r) => {
    const classes = new Set(), window = {};
    const document = { documentElement: { classList: { add: (k) => classes.add(k) }, setAttribute() {} }, createElement: () => ({}), head: { appendChild() {} } };
    const bac = { document, location: { pathname: r.originalUrl.split("?")[0] }, window, localStorage: { getItem: () => null }, setTimeout() {} };
    for (const x of h) if (x.headerTag && x.headerTag.startsWith("<script>") && (!x.only_if || x.only_if(r) === true)) vm.runInNewContext(x.headerTag.slice(8, -9), bac);
    return { app: classes.has("dz-app-ui"), plan: window.__dzApplication };
  };
  assert.equal(joue(req("/", 40)).plan.title, "Demandes", "l'accueil a la même présentation que /page/leads");
  assert.equal(joue(req("/page/leads", 40)).plan.title, "Demandes");
  assert.deepEqual({ ...joue(req("/page/conge", 40)) , plan: joue(req("/page/conge", 40)).plan.commun }, { app: true, plan: true });
  assert.equal(joue(req("/auth/settings", 40)).app, true);
  assert.equal(joue(req("/auth/settings", 40)).plan, undefined, "pages de compte : couleurs seulement");
  for (const u of ["/page/demo", "/table", "/settings", "/pageedit/edit/leads"]) assert.equal(joue(req(u, 1)).app, false, u);
  assert(!headers({}).some((x) => x.only_if), "les autres tenants ne reçoivent rien de plus");

  /* après la connexion : jamais vers une page que la personne ne peut pas ouvrir */
  const va = (vers, role) => apresConnexion(vers, { id: 9, role_id: role });
  assert.equal(va("/page/lead?id=12&x=1", 40), "/page/lead?id=12&x=1", "page inconnue du cache : adresse gardée, Saltcorn répond");
  assert.equal(va("/page/conge?id=3", 40), "/page/conge?id=3");
  assert.equal(va("/page/etat", 40), "/");
  for (const u of ["/dysizz-flow", "/dysizz-flow/leads/suivi", "/dysizz-flow/supervision"]) { assert.equal(va(u, 40), "/", u); assert.equal(va(u, 1), u); }
  assert.equal(va("/view/secret", 40), "/");
  assert.equal(va("/view/fiche?id=1", 40), "/view/fiche?id=1");
  for (const u of ["/settings", "/table", "/table/3", "/plugins", "/useradmin", "/admin/system", "/viewedit/edit/x", "/pageedit", "/actions", "/dysizz/sante", "/dysizz-ui/sources", "/files"]) { assert.equal(va(u, 40), "/", u); assert.equal(va(u, 1), u, u + " (administrateur)"); }
  for (const u of ["/plugins/user_configure/x", "/files/serve/a.pdf", "/auth/settings", "/dysizz", "/tabletop"]) assert.equal(va(u, 40), u);
  for (const u of ["//mechant.example", "https://mechant.example/", "/\\mechant.example", "javascript:alert(1)", "", undefined, ["/a"]]) assert.equal(va(u, 40), "/", String(u));

  let vu = null;
  suite({ user: { id: 9, role_id: 40 }, query: { vers: "/settings" } }, { redirect: (u) => { vu = u; } });
  assert.equal(vu, "/");
  suite({ query: { vers: "/page/conge" } }, { redirect: (u) => { vu = u; } });
  assert.equal(vu, "/auth/login?dest=%2Fpage%2Fconge");
  console.log("Écrans : page affichée, présentation commune, accueil et suite de connexion OK");
} finally { Module._load = orig; }
