/* Présentation « application » et pages de compte dans un vrai navigateur.
   Lancer après le build : cd tools && node ../tests/presentation-client.test.mjs */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "tools/package.json"))("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const dort = (ms) => new Promise((r) => setTimeout(r, ms));
const ouvrir = async (corps, { adresse = "/page/x", plan = null, moteur = false, largeur = 1400 } = {}) => {
  const p = await browser.newPage({ viewport: { width: largeur, height: 850 } }); p.erreurs = []; p.on("pageerror", (e) => p.erreurs.push(e.message));
  await p.route("http://test.local/**", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html class="${plan ? "dz-app-ui" : ""}"><body><div id="page-inner-content">${corps}</div></body></html>` }));
  await p.goto("http://test.local" + adresse);
  if (moteur) { await p.evaluate(() => { window.__dzFam = { map: {}, url: "", w: "" }; }); await p.addScriptTag({ path: path.join(root, "build/dz.js") }); }
  if (plan) { await p.addStyleTag({ path: path.join(root, "build/dz-core.css") }); await p.addStyleTag({ path: path.join(root, "build/dz-application.css") }); await p.evaluate((x) => { window.__dzApplication = x; }, plan); await p.addScriptTag({ path: path.join(root, "client/application.js") }); }
  await dort(120); return p;
};
const bloc = (vue, dedans = "", source = "s", plus = "") => `<div data-dz-widget="tableau" data-vue="${vue}" data-source="${source}" class="dzw-tb" ${plus}>${dedans}</div>`;
const tableau = (n, cols = 3) => `<table class="dzw-tb-table"><thead><tr>${"<th>Colonne</th>".repeat(cols)}</tr></thead><tbody>${`<tr>${"<td>valeur</td>".repeat(cols)}</tr>`.repeat(n)}</tbody></table>`;
const commun = { commun: true, title: "", layout: "standard", charts: false, inline_sources: [], sections: [] };
const plan = (sections, charts = false) => ({ title: "T", layout: "standard", charts, inline_sources: [], sections });
const boite = (p, s) => p.locator(s).boundingBox();
const essais = {
  "connexion : l'ancienne adresse passe par la vérification des droits": async () => {
    const f = (v) => `<form action="/auth/login"><input name="dest" value="${v}"><input name="email"></form>`;
    let p = await ouvrir(f(encodeURIComponent("/table?a=1")), { adresse: "/auth/login?dest=%2Ftable", moteur: true });
    const apres = decodeURIComponent(await p.inputValue("[name=dest]"));
    assert.equal(apres, "/dysizz/suite?vers=" + encodeURIComponent("/table?a=1")); await p.close();
    p = await ouvrir(f("https%3A%2F%2Fautre.test"), { adresse: "/auth/login", moteur: true });
    assert.equal(await p.inputValue("[name=dest]"), "https%3A%2F%2Fautre.test", "une adresse étrangère reste au contrôle de Saltcorn"); await p.close();
    p = await ouvrir(f("%2Ftable"), { adresse: "/page/x", moteur: true }); assert.equal(await p.inputValue("[name=dest]"), "%2Ftable", "ailleurs, rien ne change"); await p.close();
  },
  "réglages d'un module : pas de lien vers l'administration": async () => {
    const p = await ouvrir(`<ol class="breadcrumb"><li><a href="/settings">Settings</a></li><li><a href="/plugins">Modules</a></li><li>dysizz-ui</li></ol>`, { adresse: "/plugins/user_configure/dysizz-ui", moteur: true });
    assert.deepEqual(await p.$$eval(".breadcrumb a", (a) => a.map((x) => [x.getAttribute("href"), x.textContent])), [["/auth/settings", "Mes réglages"]]); await p.close();
  },
  "messages de Saltcorn en français, y compris ceux ajoutés après": async () => {
    const t = (x) => `<div class="toast"><div class="toast-header"><strong>${x}</strong></div></div>`;
    const p = await ouvrir(t("success") + "<div id=z></div>", { moteur: true });
    await p.evaluate((h) => { document.getElementById("z").innerHTML = h; }, t("error")); await dort(250);
    assert.deepEqual(await p.$$eval(".toast strong", (s) => s.map((x) => x.textContent)), ["C’est fait", "Erreur"]); await p.close();
  },
  "menu du compte : son nom reste quand une notification attend": async () => {
    const lien = (c, d) => `<a class="nav-link ${c}" href="#">${d}</a>`;
    const p = await ouvrir(lien("user-nav-section", '<i class="fas fa-user"></i>Mon compte') + lien("user-nav-section-with-span", '<i class="fas fa-user"></i><span>Mon compte</span>'), { moteur: true });
    /* ce que fait Saltcorn (check_saltcorn_notifications) */
    await p.evaluate(() => { document.querySelector(".user-nav-section").innerHTML = '<i class="fas fa-user"></i>User (2)'; document.querySelector(".user-nav-section-with-span").innerHTML = '<i class="fas fa-user"></i><span>User (2)</span>'; window.update_theme_notification_count(2); });
    assert.deepEqual(await p.$$eval("a.nav-link", (a) => a.map((x) => x.textContent)), ["Mon compte (2)", "Mon compte (2)"]); assert.equal(await p.locator("a.nav-link i").count(), 2); await p.close();
  },
  "page des notifications en français": async () => {
    const p = await ouvrir("<main><p>6 minutes ago</p><p>an hour ago</p><p>a few seconds ago</p><p>3 days ago</p><a href=/x>Link</a><p>Link utile</p></main>", { adresse: "/notifications", moteur: true });
    assert.deepEqual(await p.$$eval("main *", (a) => a.map((x) => x.textContent)), ["il y a 6 min", "il y a 1 h", "à l’instant", "il y a 3 j", "Ouvrir", "Link utile"]); await p.close();
  },
  "écran sans plan : la disposition d'origine est gardée": async () => {
    const p = await ouvrir(`<div class="dz-ecran dz-page"><a class="dz-ecran-retour" href="/">← Retour</a><div class="dz-ecran-titre"><h1>Tickets</h1></div><p class="dz-ecran-intro">${"Aide ".repeat(60)}</p>
      <p><a class="dz-ecran-bt" href="/n">Nouvelle demande</a></p><div class="d-inline" id="l">${bloc("liste", "<div>" + tableau(3) + "</div>")}</div><form id="f"><button>ok</button></form></div>`, { plan: commun });
    assert.deepEqual(p.erreurs, []);
    assert.deepEqual(await p.$eval(".dz-ecran", (e) => [...e.children].map((c) => c.id || c.className || c.tagName)), ["dz-ecran-retour ux-back", "dz-ecran-titre", "ux-context-help", "P", "l", "f"]);
    const [t, b] = [await boite(p, "h1"), await boite(p, ".dz-ecran-bt")];
    assert.ok(t.x >= 28, "le contenu ne colle pas au bord"); assert.ok(b.y < t.y + t.height + 30 && b.x > 900, "l'action principale est en haut à droite"); await p.close();
  },
  "formulaire : une colonne centrée, un seul cadre": async () => {
    const p = await ouvrir(`<div class="dz-ecran dz-page"><a class="dz-ecran-retour" href="/">← Retour</a><div class="dz-card"><div class="d-inline"><div data-dz-widget="fiche" class="dzw dzw-fi"><h3>Congé</h3></div></div></div></div>`, { plan: commun });
    const f = await boite(p, ".dzw-fi"), r = await boite(p, ".dz-ecran-retour");
    assert.ok(Math.abs(f.x - (1400 - f.x - f.width)) < 6, "centré"); assert.ok(Math.abs(f.x - r.x) < 2, "le lien retour est aligné dessus");
    assert.equal(await p.$eval(".dz-card", (e) => getComputedStyle(e).borderTopWidth), "0px"); await p.close();
  },
  "aide « i » : reste ouverte à l'actualisation, une seule à la fois, se ferme ailleurs": async () => {
    const k = (t) => bloc("kpi", `<h3>${t}</h3><div class="corps"><b>1</b><p class="dzw-tb-sous">aide ${t}</p></div>`, t);
    const p = await ouvrir(`<h1>T</h1>${k("a")}${k("b")}`, { plan: plan([]) }), ouvertes = () => p.$$eval(".ux-inline-help", (d) => d.map((x) => x.open));
    await p.click("[data-source=a] summary"); await dort(60); assert.deepEqual(await ouvertes(), [true, false]);
    await p.evaluate(() => { const q = document.createElement("p"); q.className = "dzw-tb-sous"; q.textContent = "neuf"; document.querySelector("[data-source=a] .corps").replaceChildren(q); }); await dort(120);
    assert.deepEqual(await ouvertes(), [true, false], "toujours ouverte");
    await p.click("[data-source=b] summary"); await dort(60); assert.deepEqual(await ouvertes(), [false, true]);
    await p.keyboard.press("Escape"); await dort(60); assert.deepEqual(await ouvertes(), [false, false]);
    await p.click("[data-source=b] summary"); await p.mouse.click(700, 600); await dort(60); assert.deepEqual(await ouvertes(), [false, false]); await p.close();
  },
  "outils de tableau : seulement quand ils servent": async () => {
    const p = await ouvrir(`<h1>T</h1>${bloc("liste", "<div>" + tableau(3) + "</div>", "petit")}${bloc("liste", "<div>" + tableau(40) + "</div>", "grand")}`, { plan: plan([]) });
    assert.equal(await p.locator("[data-source=petit] .ux-table-toolbar").count(), 0);
    assert.deepEqual(await p.$$eval("[data-source=grand] .ux-table-toolbar button", (b) => b.map((x) => x.textContent)), ["Compact", "Colonnes"]); await p.close();
  },
  "« Lignes » dit le nombre de lignes de la page, même hors des choix habituels": async () => {
    const p = await ouvrir(["40", "50", ""].map((t, i) => bloc("liste", "<div>" + tableau(40) + "</div>", "l" + i, t && `data-dz-page-size="${t}"`)).join(""), { plan: plan([]) });
    const lu = (i) => p.$eval(`[data-source=l${i}] .ux-table-toolbar select`, (s) => [s.value, [...s.options].map((o) => o.value).join()]);
    assert.deepEqual([await lu(0), await lu(1), await lu(2)], [["40", "25,40,50,100,200"], ["50", "25,50,100,200"], ["25", "25,50,100,200"]]); await p.close();
  },
  "espace : l'onglet ouvert est marqué, le nom de la personne est à part": async () => {
    const lien = (t, c, actif) => `<li class="nav-item${actif ? " active" : ""}"><a class="nav-link ${c}" href="#">${t}</a></li>`;
    const p = await ouvrir(`<nav class="navbar navbar-expand-md"><div class="container"><ul class="navbar-nav">${lien("Leads", "dz-espace-onglet", true)}${lien("Agence", "dz-espace-onglet")}${lien("Paul", "disabled dz-espace-nom")}</ul></div></nav>`, { plan: plan([]) });
    await p.evaluate(() => { document.body.classList.add("dz-espace", "dz-espace-menu"); }); await dort(60);
    const [ouvert, autre, nom] = await p.$$eval(".nav-link", (e) => e.map((x) => { const c = getComputedStyle(x); return { trait: c.boxShadow, bord: parseFloat(c.borderLeftWidth), gras: Number(c.fontWeight), couleur: c.color }; }));
    assert.match(ouvert.trait, /inset/, "un trait sous l'onglet ouvert"); assert.equal(autre.trait, "none"); assert.ok(ouvert.gras > autre.gras);
    assert.ok(nom.bord >= 1 && autre.bord === 0, "un trait fin sépare le nom des onglets"); assert.notEqual(nom.couleur, autre.couleur); await p.close();
  },
  "espace : le bien est à droite d'une demande, la photo reste à gauche sur la page d'un bien": async () => {
    const corps = bloc("fiche", '<dl class="dzw-tb-fiche"><dt>A</dt><dd>b</dd></dl>', "f") + bloc("liste", tableau(2), "l") + bloc("grille", '<div class="dzw-tb-grille"><div class="dzw-tb-tuile">x</div></div>', "g");
    const cote = async (layout) => { const p = await ouvrir(corps, { plan: { ...plan([{ title: "S", sources: ["g", "f"] }, { title: "T", sources: ["l"] }]), layout } }); await p.evaluate(() => document.body.classList.add("dz-espace")); await dort(60);
      const g = await boite(p, "[data-source=g]"), f = await boite(p, "[data-source=f]"); await p.close(); return [g.x > f.x, Math.abs(g.y - f.y) < 4]; };
    assert.deepEqual(await cote("standard"), [true, true]); assert.deepEqual(await cote("property"), [false, true]);
  },
  "fiches : pas de trou à côté d'une carte": async () => {
    const f = (s, h) => bloc("fiche", `<dl class="dzw-tb-fiche" style="height:${h}px"><dt>A</dt><dd>b</dd></dl>`, s);
    const p = await ouvrir(`<h1>T</h1>${f("a", 80)}${bloc("liste", "<div>" + tableau(2) + "</div>", "l")}${bloc("fiche", '<h3>Actions</h3><dl class="dzw-tb-fiche"><dd class="plein"><a class="dzw-tb-action">Un</a></dd><dd class="plein"><a class="dzw-tb-action">Deux</a></dd></dl>', "act")}`,
      { plan: plan([{ title: "Fiche", sources: ["act", "a"] }, { title: "Liste", sources: ["l"] }]) });
    const [c, a] = [await boite(p, "[data-source=act]"), await boite(p, "[data-source=a]")];
    assert.ok(Math.abs(c.width - a.width) < 2, "une carte seule prend toute la ligne");
    const d = await p.$$eval("[data-source=act] dd", (x) => x.map((e) => e.getBoundingClientRect().y)); assert.equal(d[0], d[1], "les actions sont côte à côte"); await p.close();
  },
  "jours travaillés : des noms, pas des numéros": async () => {
    const p = await ouvrir(`<h1>T</h1>${bloc("fiche", '<dl class="dzw-tb-fiche"><dt>Rythme</dt><dd><div class="dzw-tb-l">temps partiel, jours 1,2,4</div></dd><dt>Autre</dt><dd><div class="dzw-tb-l">absent 3 jours</div></dd></dl>')}`, { plan: plan([]) });
    assert.deepEqual(await p.$$eval("dd", (d) => d.map((x) => x.textContent)), ["temps partiel, Lun · Mar · Jeu", "absent 3 jours"]); await p.close();
  },
  "graphiques : pas de colonne vide, un grand tableau garde toute la largeur": async () => {
    const g = (s, h) => bloc("barres", `<div style="height:${h}px"></div>`, s);
    const p = await ouvrir(`<h1>T</h1>${g("a", 200)}${g("b", 700)}${g("c", 200)}${g("d", 200)}${bloc("liste", "<div>" + tableau(4, 9) + "</div>", "t")}`, { plan: plan([{ title: "S", sources: ["a", "b", "c", "d", "t"] }], true) });
    await p.waitForFunction(() => document.querySelector("[data-source=t]").getBoundingClientRect().width > 1000, null, { timeout: 4000 }).catch(() => {}); await dort(100); const B = {}; for (const s of "abcdt") B[s] = await boite(p, `[data-source=${s}]`);
    assert.ok(B.c.y - (B.a.y + B.a.height) < 30 && B.d.y - (B.c.y + B.c.height) < 30, "les cartes courtes se suivent");
    assert.ok(B.t.width > B.a.width * 1.9 && B.t.y >= B.b.y + B.b.height, "le tableau large est dessous, sur toute la largeur"); await p.close();
  },
  "onglets de page : au-dessus des chiffres, ils ne bougent pas quand les chiffres disparaissent": async () => {
    const champs = (t) => `data-champs='${JSON.stringify([{ type: t, param: "t", titre: "", options: [["", "Un"], ["b", "Deux"]] }])}'`, barre = (x) => `<div class="dzw-tb-filtres">${x}</div>`;
    const p = await ouvrir(`<div class="dz-ecran-niveau">Page réservée à l'administrateur</div>${bloc("filtres", barre('<div role="group"><button class="on">Un</button><button>Deux</button></div>'), "", champs("boutons"))}${bloc("kpi", "<h3>Total</h3>", "k")}${bloc("filtres", barre("<label>Recherche<input></label>"), "", champs("texte"))}${bloc("liste", tableau(2), "l")}`, { plan: plan([]) });
    const ordre = await p.$eval(".dz-app-content", (e) => [...e.querySelectorAll(".ux-tabs,.ux-kpi-row,input,table")].map((x) => x.className || x.tagName)); assert.deepEqual(ordre.map((x) => x.split(" ").pop()), ["ux-tabs", "ux-kpi-row", "INPUT", "dzw-tb-table"]);
    assert.equal(await p.locator(".dz-ecran-niveau").isVisible(), false, "pas de pastille perdue sous la page"); await p.close();
  },
  "un filtre reste au-dessus de la liste qu'il filtre ; « Tout ouvrir » est dans la barre du tableau": async () => {
    const tab = `data-montrer='{"param":"t","valeurs":[""],"defaut":""}'`;
    const p = await ouvrir(bloc("liste", tableau(2), "a", tab) + bloc("filtres", '<div class="dzw-tb-filtres"><label>Recherche<input></label></div>', "", tab) + bloc("liste", `<div><div class="dzw-tb-bascule-groupes"><button onclick="window.vu=1">Tout ouvrir</button><button>Tout fermer</button></div>${tableau(30)}</div>`, "b", tab), { plan: plan([]) });
    assert.deepEqual(await p.$$eval(".dz-app-stack > *", (e) => e.map((x) => x.dataset.vue + x.dataset.source)), ["listea", "filtres", "listeb"]);
    const b = await p.$$eval("[data-source=b] .right button", (x) => x.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().y)])); assert.deepEqual(b.map((x) => x[0]), ["Tout ouvrir", "Tout fermer", "Compact", "Colonnes"]); assert.equal(new Set(b.map((x) => x[1])).size, 1, "sur une seule ligne");
    await p.click("text=Tout ouvrir"); assert.equal(await p.evaluate(() => window.vu), 1); await p.close();
  },
  "téléphone : logo entier, bouton du menu visible, prix sur une ligne, dernier chiffre sur toute la largeur": async () => {
    const image = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="306" height="164"/>');
    const menu = `<nav class="navbar navbar-dark"><div class="container"><a class="navbar-brand" href="/"><img src='${image}' width="30" height="30">Sélection Habitat</a><button class="navbar-toggler"><span class="navbar-toggler-icon">x</span></button></div></nav>`;
    const p = await ouvrir(menu + ["a", "b", "c"].map((s) => bloc("kpi", "<h3>Total</h3><b>3</b>", s)).join("") + bloc("liste", `<table class="dzw-tb-table"><thead><tr>${"<th>C</th>".repeat(8)}</tr></thead><tbody><tr><td class="num" id="prix">328 600 €</td>${"<td>un texte assez long</td>".repeat(7)}</tr></tbody></table>`, "l"), { plan: plan([]), largeur: 390 });
    const img = await boite(p, ".navbar-brand img"), marque = await boite(p, ".navbar-brand"); assert.ok(img.x >= 8 && img.x >= marque.x, "logo coupé"); assert.ok(await p.$eval(".navbar-brand", (e) => e.scrollWidth <= e.clientWidth + 1), "le nom tient dans son cadre");
    assert.match(await p.$eval(".navbar-toggler-icon", (e) => getComputedStyle(e).backgroundImage), /%23183b2d/, "traits foncés sur fond clair");
    await p.evaluate(() => document.documentElement.setAttribute("data-bs-theme", "dark")); assert.deepEqual(await p.$eval(".navbar-toggler-icon", (e) => [getComputedStyle(e).filter, /%23183b2d/.test(getComputedStyle(e).backgroundImage)]), ["none", false], "traits clairs en sombre"); await p.evaluate(() => document.documentElement.removeAttribute("data-bs-theme"));
    assert.ok((await boite(p, "#prix")).height < 60); const a = await boite(p, "[data-source=a]"), c = await boite(p, "[data-source=c]"); assert.ok(c.width > a.width * 1.8); await p.close();
  },
  "téléphone : un grand montant tient dans sa carte, outils sur deux lignes, fiche serrée, pas de vide sans chiffres": async () => {
    const kpi = (v) => `<h3>Total</h3><div class="dzw-tb-kpi"><b>${v}</b></div>`, pied = '<div class="dzw-tb-pied"><span>388 résultats</span><span><button>‹ Précédent</button><span>1 / 2</span><button>Suivant ›</button></span></div>';
    const p = await ouvrir(bloc("kpi", kpi("2 225"), "a") + bloc("kpi", kpi("913\u202f420\u202f636\u00a0€"), "b") + bloc("liste", `<div>${tableau(30, 6)}${pied}</div>`, "l") + bloc("fiche", '<dl class="dzw-tb-fiche"><dt>Téléphone</dt><dd>06</dd><dt>E-mail</dt><dd>a@b.fr</dd></dl>', "f"), { plan: plan([]), largeur: 390 });
    const c = await boite(p, "[data-source=b]"), m = await boite(p, "[data-source=b] b"); assert.ok(m.x + m.width <= c.x + c.width - 8 && m.height < 40, "le montant déborde");
    const y = await p.$$eval("[data-source=l] .ux-table-toolbar :is(select,button)", (e) => new Set(e.map((x) => Math.round(x.getBoundingClientRect().y / 12))).size); assert.ok(y <= 2, "outils sur " + y + " lignes");
    const f = await p.$$eval("[data-source=f] :is(dt,dd)", (e) => e.map((x) => x.getBoundingClientRect())); assert.ok(f[1].y - f[0].bottom < 6 && f[2].y > f[1].y + 20, "la valeur est juste sous son nom");
    await p.$$eval("[data-vue=kpi]", (e) => e.forEach((x) => { x.hidden = true; })); assert.equal(await p.$eval(".ux-kpi-row", (e) => getComputedStyle(e).display), "none"); await p.close();
  },
  "pages de compte : une seule police, la croix d'une notification se voit": async () => {
    const p = await ouvrir('<style>p{font-family:Georgia}body{font-family:Inter,sans-serif}.btn-primary{background:#326b3e}</style><p>texte</p><button class="btn">Modifier</button><button class="btn-link text-muted btn btn-primary p-0" id="x"><i>x</i></button>', { plan: commun });
    assert.equal(await p.$$eval("p,.btn", (e) => new Set(e.map((x) => getComputedStyle(x).fontFamily)).size), 1); assert.equal(await p.$eval("#x", (e) => getComputedStyle(e).backgroundColor), "rgba(0, 0, 0, 0)"); assert.ok((await boite(p, "#x")).width >= 32); await p.close();
  },
  "écran non réglé : les cartes posées l'une après l'autre ne se touchent pas": async () => {
    const vue = (x) => `<div class="d-inline">${x}</div>`;
    const p = await ouvrir(`<style>.d-inline{display:inline!important}</style><div class="dz-ecran"><h1>Sources</h1><p class="intro">${"Texte d'explication un peu long. ".repeat(8)}</p>${vue(bloc("liste", tableau(2), "a"))}${vue(bloc("liste", tableau(2), "b"))}</div>`, { plan: commun });
    const a = await boite(p, "[data-source=a]"), b = await boite(p, "[data-source=b]"); assert.ok(b.y - (a.y + a.height) >= 12, "cartes collées"); assert.equal(await p.locator(".ux-context-help .intro").count(), 1, "le long texte est replié"); await p.close();
  },
};
let rates = 0;
try { await Promise.all(Object.entries(essais).map(async ([nom, f]) => { try { await f(); console.log("ok   " + nom); } catch (e) { rates++; console.log("RATÉ " + nom + " : " + String(e.message).split("\n").slice(0, 10).join(" ")); } })); }
finally { await browser.close(); }
if (rates) process.exitCode = 1; else console.log("Présentation : connexion, réglages, messages, écrans communs, formulaires, aides, tableaux et grilles OK");
