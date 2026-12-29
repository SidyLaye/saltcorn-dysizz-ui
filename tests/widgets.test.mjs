/* Widgets « briques d'outils » dans un vrai Chromium : on les utilise comme un
   humain (clics, glisser, clavier) et on vérifie ce qui est enregistré dans le champ.
   Lancer après le build : node tests/widgets.test.mjs */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/* adresse file:// valide aussi sous Windows (C:\… -> file:///C:/…) */
const ROOT_URL = pathToFileURL(ROOT).href;
const require = createRequire(path.join(ROOT, "tools", "package.json"));
const { chromium } = require("playwright");
const exe = ["/opt/pw-browsers/chromium", process.env.CHROMIUM_PATH].find((p) => p && fs.existsSync(p));
const page = (body) => `<!doctype html><html class="dz-skin dz-js" data-dz-motion="off"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${ROOT_URL}/build/dz-core.css"></head><body><form>${body}</form>
<script>window.__dzFam={map:{},url:"",w:"${ROOT_URL}/build/dz-w-"};</script><script src="${ROOT_URL}/build/dz.js"></script></body></html>`;

const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const tmp = path.join(os.tmpdir(), `dz-widgets-${process.pid}.html`);
export const ouvrir = async (body, largeur = 1100) => {
  fs.writeFileSync(tmp, page(body));
  const p = await browser.newPage();
  await p.setViewportSize({ width: largeur, height: 800 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(pathToFileURL(tmp).href);
  await p.waitForTimeout(400);
  return { p, errs };
};
const valeur = (p, nom) => p.evaluate((n) => { const v = document.querySelector(`[name="${n}"]`).value; return v ? JSON.parse(v) : null; }, nom);
const ok = [];

try {
  /* ---------- parcours ---------- */
  {
    const { p, errs } = await ouvrir('<input type="hidden" name="schema" value=""><div data-dz-widget="parcours" data-champ="schema" data-hauteur="500"></div>');
    assert.ok(await p.isVisible("text=Ajoute une première étape"), "état vide expliqué");
    await p.click('.dzw-pc-pal button[title="Début"]');
    await p.click('.dzw-pc-pal button[title="Étape"]'); /* reliée toute seule à l'étape choisie */
    await p.fill(".dzw-pc-panneau input[aria-label=\"Nom de l'étape\"]", "Vérifier le dossier");
    await p.click('.dzw-pc-pal button[title="Fin"]');
    await p.waitForTimeout(600);
    let v = await valeur(p, "schema");
    assert.strictEqual(v.noeuds.length, 3, "3 étapes enregistrées dans le champ");
    assert.strictEqual(v.liens.length, 2, "reliées automatiquement dans l'ordre d'ajout");
    assert.strictEqual(v.noeuds[1].titre, "Vérifier le dossier");
    assert.ok(await p.isVisible("text=Parcours complet"), "contrôle du schéma au vert");
    assert.ok(!/\bnull\b|undefined/.test(await p.innerText("body")), "jamais de « null » ni « undefined » affiché");

    /* relier à la main : ajouter une condition, tirer sa sortie « non » vers la fin */
    await p.click(".dzw-pc-zone", { position: { x: 30, y: 30 } }); /* rien de choisi : pas de liaison auto */
    await p.click('.dzw-pc-pal button[title="Condition"]');
    await p.waitForTimeout(100);
    const non = p.locator(".dzw-pc-n.sel .dzw-pc-p.out").nth(1);
    const fin = p.locator(".dzw-pc-n", { hasText: "Fin" }).first();
    const a = await non.boundingBox(), b = await fin.boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(500);
    v = await valeur(p, "schema");
    assert.ok(v.liens.some((l) => l.si === "non"), "flèche « non » créée en tirant");
    assert.ok(await p.isVisible("text=jamais atteinte"), "la condition isolée est signalée");

    /* clavier : Suppr retire l'étape choisie, Ctrl+Z la remet */
    await p.locator(".dzw-pc-n", { hasText: "Condition" }).first().click();
    await p.keyboard.press("Delete"); await p.waitForTimeout(400);
    assert.strictEqual((await valeur(p, "schema")).noeuds.length, 3);
    await p.keyboard.press("Control+z"); await p.waitForTimeout(400);
    assert.strictEqual((await valeur(p, "schema")).noeuds.length, 4, "annuler remet l'étape");
    assert.deepStrictEqual(errs, []);
    await p.close();
    ok.push("parcours");
  }
  /* parcours en lecture : étapes passées et en cours, pas de palette, rien d'écrit */
  {
    const doc = { v: 1, noeuds: [{ id: "d", type: "debut", cle: "debut", x: 0, y: 0 }, { id: "e", type: "etape", cle: "etape", titre: "Étape", x: 260, y: 0 }], liens: [{ id: "l", de: "d", vers: "e" }] };
    const { p, errs } = await ouvrir(`<div data-dz-widget="parcours" data-lecture="true" data-trace='["d"]' data-actif="e" data-valeur='${JSON.stringify(doc)}'></div>`, 390);
    assert.strictEqual(await p.locator(".dzw-pc-pal").count(), 0, "pas d'ajout en lecture");
    assert.strictEqual(await p.locator(".dzw-pc-n.passe").count(), 1);
    assert.strictEqual(await p.locator(".dzw-pc-n.actif").count(), 1);
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "pas de débordement sur mobile");
    assert.deepStrictEqual(errs, []);
    await p.close();
    ok.push("parcours en lecture");
  }
  /* ---------- formulaire : construire ---------- */
  {
    const { p, errs } = await ouvrir('<input type="hidden" name="f" value=""><div data-dz-widget="formulaire" data-champ="f"></div>');
    await p.fill('input[aria-label="Titre du formulaire"]', "Inscription");
    await p.click('.dzw-fo-types button[title="E-mail"]');
    await p.fill(".dzw-fo-edit input >> nth=0", "Votre e-mail");
    await p.click('.dzw-fo-edit input[type=checkbox]');
    await p.click('.dzw-fo-types button[title="Un choix"]');
    await p.fill(".dzw-fo-edit textarea", "Matin\nAprès-midi");
    await p.waitForTimeout(500);
    const v = await valeur(p, "f");
    assert.strictEqual(v.titre, "Inscription");
    assert.deepStrictEqual(v.champs.map((c) => c.type), ["email", "choix"]);
    assert.strictEqual(v.champs[0].requis, true); assert.deepStrictEqual(v.champs[1].options, ["Matin", "Après-midi"]);
    assert.ok(await p.isVisible('.dzw-fo-col[aria-label="Aperçu"] >> text=Après-midi'), "aperçu en direct");
    assert.ok(!/\bnull\b|undefined/.test(await p.innerText("body")), "jamais de « null » ni « undefined » affiché");
    await p.click('.dzw-fo-it >> nth=1 >> button[title="Monter"]'); await p.waitForTimeout(400);
    assert.strictEqual((await valeur(p, "f")).champs[0].type, "choix", "réordonner");
    assert.deepStrictEqual(errs, []); await p.close(); ok.push("formulaire (construire)");
  }
  /* ---------- formulaire : remplir, avec contrôles ---------- */
  {
    const sc = { v: 1, titre: "T", champs: [{ id: "n", type: "texte", label: "Nom", requis: true }, { id: "m", type: "email", label: "E-mail" }, { id: "c", type: "choix", label: "Créneau", options: ["Matin", "Soir"], requis: true }, { id: "e", type: "note", label: "Note", max: 5 }] };
    const { p, errs } = await ouvrir(`<input type="hidden" name="r" value=""><div data-dz-widget="formulaire" data-mode="remplir" data-champ="r" data-schema='${JSON.stringify(sc)}'></div><button id="go">Envoyer</button>`, 390);
    await p.evaluate(() => { document.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); window.__envoye = true; }); });
    await p.click("#go");
    assert.ok(!(await p.evaluate(() => window.__envoye)), "envoi bloqué tant qu'il manque des réponses");
    assert.ok(await p.isVisible("text=2 réponse(s) à corriger"));
    await p.fill("input[aria-required=true] >> nth=0", "Awa");
    await p.fill('input[type=email]', "pas-un-mail"); await p.press('input[type=email]', "Tab");
    assert.ok(await p.isVisible("text=Adresse e-mail invalide"), "format vérifié en direct");
    await p.fill('input[type=email]', "awa@exemple.fr");
    await p.click("text=Soir");
    await p.click('button[aria-label="4 sur 5"]');
    await p.click("#go");
    assert.ok(await p.evaluate(() => window.__envoye), "envoi accepté quand tout est bon");
    const r = await valeur(p, "r");
    assert.deepStrictEqual(r, { n: "Awa", m: "awa@exemple.fr", c: "Soir", e: 4 });
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "pas de débordement sur mobile");
    assert.deepStrictEqual(errs, []); await p.close(); ok.push("formulaire (remplir)");
  }
  /* ---------- règles ---------- */
  {
    const champs = [{ nom: "montant", label: "Montant", type: "nombre" }, { nom: "service", label: "Service", type: "choix", options: ["Achats", "RH"] }, { nom: "ref", label: "Référence", type: "texte" }];
    const { p, errs } = await ouvrir(`<input type="hidden" name="g" value=""><div data-dz-widget="regles" data-champ="g" data-champs='${JSON.stringify(champs)}'></div>`);
    await p.click('button[title="Ajouter une condition"]');
    await p.selectOption('select[aria-label="Opérateur"]', "sup");
    await p.fill('input[aria-label="Valeur"]', "500");
    await p.click('button[title="Ajouter une condition"]');
    await p.selectOption('select[aria-label="Champ"] >> nth=1', "service");
    await p.selectOption('select[aria-label="Valeur"]', "Achats");
    await p.waitForTimeout(400);
    const v = await valeur(p, "g");
    assert.strictEqual(v.texte, "Si Montant > « 500 » et Service est « Achats »");
    const f = new Function("ctx", `return (${v.expression});`);
    assert.strictEqual(f({ montant: 800, service: "Achats" }), true);
    assert.strictEqual(f({ montant: 800, service: "RH" }), false);
    assert.strictEqual(f({ montant: 100, service: "Achats" }), false);
    /* une valeur piégée reste une chaîne, jamais du code */
    await p.click('button[title="Ajouter une condition"]');
    await p.selectOption('select[aria-label="Champ"] >> nth=2', "ref");
    await p.fill('input[type=text][aria-label="Valeur"]', '") || process.exit(1) || ("');
    await p.waitForTimeout(400);
    const ex = (await valeur(p, "g")).expression;
    assert.strictEqual(new Function("ctx", `return (${ex});`)({ montant: 800, service: "Achats", ref: '") || process.exit(1) || ("' }), true, "la valeur piégée est comparée comme du texte, jamais exécutée");
    assert.deepStrictEqual(errs, []); await p.close(); ok.push("règles");
  }
  /* ---------- document ---------- */
  {
    const { p, errs } = await ouvrir('<input type="hidden" name="d" value=""><div data-dz-widget="document" data-champ="d"></div>');
    const b0 = p.locator(".dzw-doc-b [contenteditable] >> nth=0");
    await b0.click(); await p.keyboard.type("/tit");
    assert.ok(await p.isVisible(".dzw-doc-menu"), "menu « / »");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Compte rendu");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Présents : Awa et Moussa");
    await p.keyboard.press("Enter"); await p.keyboard.type("/case"); await p.keyboard.press("Enter");
    await p.keyboard.type("Envoyer le devis");
    await p.waitForTimeout(500);
    let v = await valeur(p, "d");
    assert.deepStrictEqual(v.blocs.map((b) => b.t), ["h1", "p", "tache"].map((t, i) => (i === 0 ? v.blocs[0].t : t)));
    assert.ok(["h1", "h2", "h3"].includes(v.blocs[0].t), "titre choisi au clavier");
    assert.strictEqual(v.blocs[2].html, "Envoyer le devis");
    await p.click('.dzw-doc-b.t-tache input[type=checkbox]'); await p.waitForTimeout(400);
    assert.strictEqual((await valeur(p, "d")).blocs[2].fait, true);
    /* nettoyage : un script collé ou injecté ne survit pas */
    await p.evaluate(() => { const e = document.querySelectorAll(".dzw-doc-b [contenteditable]")[1]; e.innerHTML = 'ok <img src=x onerror="window.__pwn=1"><script>window.__pwn=1</script><a href="javascript:alert(1)">x</a>'; e.dispatchEvent(new Event("input", { bubbles: true })); });
    await p.waitForTimeout(500);
    v = await valeur(p, "d");
    assert.ok(!/img|script|javascript:/i.test(v.blocs[1].html), `HTML nettoyé : ${v.blocs[1].html}`);
    assert.deepStrictEqual(errs, []); await p.close(); ok.push("document");
  }
  /* ---------- planning ---------- */
  {
    const { p, errs } = await ouvrir('<input type="hidden" name="pl" value=""><div data-dz-widget="planning" data-champ="pl" data-date="2026-09-28" data-jours="5" data-hauteur="560"></div>');
    const col = p.locator(".dzw-pl-col >> nth=1");
    const bb = await col.boundingBox();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + 60); await p.mouse.down();
    await p.mouse.move(bb.x + bb.width / 2, bb.y + 140, { steps: 6 }); await p.mouse.up();
    await p.waitForTimeout(200);
    assert.ok(await p.isVisible(".dzw-pl-pop"), "fenêtre de modification ouverte après création");
    await p.fill('.dzw-pl-pop input[aria-label="Titre"]', "Rendez-vous banque");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(400);
    let v = await valeur(p, "pl");
    assert.strictEqual(v.evenements.length, 1);
    assert.strictEqual(v.evenements[0].titre, "Rendez-vous banque"); assert.strictEqual(v.evenements[0].date, "2026-09-29");
    const avant = v.evenements[0].debut;
    await p.locator(".dzw-pl-ev").focus(); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(400);
    v = await valeur(p, "pl");
    assert.notStrictEqual(v.evenements[0].debut, avant, "déplacé au clavier (heure)"); assert.strictEqual(v.evenements[0].date, "2026-09-30", "déplacé au clavier (jour)");
    await p.locator(".dzw-pl-ev").focus(); await p.keyboard.press("Delete"); await p.waitForTimeout(400);
    assert.strictEqual((await valeur(p, "pl")).evenements.length, 0);
    await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(300);
    assert.strictEqual(await p.locator(".dzw-pl-col").count(), 1, "un jour à la fois sur téléphone");
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "pas de débordement sur mobile");
    assert.deepStrictEqual(errs, []); await p.close(); ok.push("planning");
  }
  /* ---------- tableau de bord (sources de données simulées par un petit serveur) ---------- */
  {
    const http = await import("node:http");
    const appels = [];
    const donnees = (nom, q) => {
      if (nom === "resume") return { type: "agregat", valeurs: { total: q.source === "b" ? 5 : 120, rejets: 12 }, precedent: { total: 100, rejets: 15 } };
      if (nom === "jours") return { type: "serie", par: "jour", lignes: Array.from({ length: 14 }, (_, i) => ({ cle: `2026-09-${String(i + 1).padStart(2, "0")}`, total: (i * 7) % 11 })) };
      if (nom === "un-point") return { type: "serie", par: "semaine", lignes: [{ cle: "2026-10-19", total: 37 }] };
      if (nom === "portails") return { type: "agregat", lignes: [{ cle: "a", total: 80 }, { cle: "b", total: 40 }] };
      if (nom === "liste") { const page = +q.page || 1; return { type: "liste", total: 120, page, par_page: 50, tri: q.tri || "cree_le", sens: q.sens || "desc", lignes: Array.from({ length: 3 }, (_, i) => ({ id: page * 10 + i, cree_le: "2026-09-20T10:00:00Z", nom: "Nom" + i, source: "a", statut: i ? "ok" : "ko", actif: i ? 1 : false })) }; }
      return null;
    };
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (u.pathname.startsWith("/dysizz/donnees/")) {
        const nom = u.pathname.split("/").pop(), q = Object.fromEntries(u.searchParams);
        appels.push({ nom, q });
        const d = donnees(nom, q);
        res.writeHead(d ? 200 : 404, { "Content-Type": "application/json" }); return res.end(JSON.stringify(d || { erreur: "source introuvable" }));
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(page(`<div data-dz-widget="tableau" data-vue="filtres" data-champs='[{"type":"periode","param":"periode","defaut":"30j"},{"param":"source","titre":"Portail","source":"portails"},{"type":"texte","param":"q"}]' data-libelles='{"a":"Portail A","b":"Portail B"}'></div>
<div data-dz-widget="tableau" data-source="resume" data-vue="kpi" data-titre="Demandes" data-mesure="total"></div>
<div data-dz-widget="tableau" data-source="resume" data-vue="kpi" data-titre="Rejets" data-mesure="rejets" data-inverse="true"></div>
<div data-dz-widget="tableau" data-source="jours" data-vue="courbe" data-titre="Par jour"></div>
<div data-dz-widget="tableau" data-source="un-point" data-vue="courbe" data-titre="Demandes par {par} ({dernier} en cours)" id="un-point"></div>
<div data-dz-widget="tableau" data-source="jours" data-vue="courbe" data-titre="Demandes par {par} ({dernier} en cours)" id="titre-jour"></div>
<div id="onglet-cache" hidden><div data-dz-widget="tableau" data-source="jours" data-vue="courbe" data-titre="Dans un onglet caché" id="courbe-cachee"></div></div>
<div data-dz-widget="tableau" data-source="portails" data-vue="barres" data-filtre="source" data-libelles='{"a":"Portail A","b":"Portail B"}'></div>
<div data-dz-widget="tableau" data-source="portails" data-vue="anneau"></div>
<div data-dz-widget="tableau" data-source="absente" data-vue="kpi"></div>
<div data-dz-widget="tableau" data-source="liste" data-vue="liste" data-lien="/fiche?id={id}" data-colonnes='[{"champ":"nom","titre":"Nom"},{"champ":"statut","titre":"Statut","pastilles":{"ok":{"texte":"Bon","couleur":"#047857"}}},{"champ":"actif","titre":"Actif","format":"oui_non"}]'></div>`).replaceAll(`${ROOT_URL}/build/`, "/build/"));
    });
    /* les fichiers du kit, servis par le même serveur */
    const servirFichier = srv.listeners("request")[0];
    srv.removeAllListeners("request");
    srv.on("request", (req, res) => {
      if (req.url.startsWith("/build/")) { const f = path.join(ROOT, req.url.split("?")[0]); if (fs.existsSync(f)) { res.writeHead(200, { "Content-Type": f.endsWith(".css") ? "text/css" : "text/javascript" }); return res.end(fs.readFileSync(f)); } }
      servirFichier(req, res);
    });
    await new Promise((r) => srv.listen(0, r));
    const base = `http://127.0.0.1:${srv.address().port}`;
    const p = await browser.newPage();
    await p.setViewportSize({ width: 1100, height: 900 });
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(base + "/");
    await p.waitForSelector(".dzw-tb-table");
    await p.waitForTimeout(300);
    assert.ok(p.url().includes("periode=30j"), "période par défaut posée dans l'adresse");
    assert.ok(appels.filter((a) => a.nom === "resume").every((a) => a.q.periode === "30j"), "les chiffres lisent la période par défaut");
    const txt = await p.innerText("body");
    assert.ok(txt.includes("120") && /\+20 %/.test(txt), "chiffre clé et écart avec la période précédente");
    assert.ok(await p.isVisible(".dzw-tb-delta.inv.down"), "baisse des rejets affichée en bien (inverse)");
    assert.ok(await p.locator(".dzw-tb-barre", { hasText: "Portail A" }).isVisible(), "libellés appliqués");
    assert.ok(await p.isVisible("text=Lecture impossible : source introuvable"), "erreur de source expliquée");
    assert.ok(await p.isVisible("text=120 résultats"), "total de la liste");
    assert.deepStrictEqual(await p.locator(".dzw-tb-table tbody tr td:last-child").allTextContents().then((t) => t.map((x) => x.trim())), ["non", "oui", "oui"], "format oui_non (booléen, 1)");
    assert.ok(await p.isVisible("text=Bon"), "pastille de statut");
    assert.ok((await p.locator(".dzw-tb svg polyline").count()) >= 1, "courbe dessinée");
    /* une période courte groupée par semaine n'a qu'un point : il doit se voir (une ligne d'un seul point est invisible) */
    const point = p.locator("#un-point svg circle");
    assert.strictEqual(await point.count(), 1, "un point marqué pour une série d'une seule valeur");
    assert.ok(await point.isVisible(), "le point unique est visible");
    /* le titre suit le groupement que la source a choisi (série « auto » : par jour ou par semaine) */
    assert.strictEqual((await p.locator("#un-point h3 span").textContent()).trim(), "Demandes par semaine (dernière semaine en cours)");
    assert.strictEqual((await p.locator("#titre-jour h3 span").textContent()).trim(), "Demandes par jour (dernier jour en cours)");
    /* une courbe dessinée dans un onglet caché (largeur 0) prend sa vraie largeur quand l'onglet s'ouvre (conseil, 23/10) */
    await p.evaluate(() => { document.getElementById("onglet-cache").hidden = false; });
    await p.waitForTimeout(300);
    const cadre = await p.evaluate(() => { const el = document.getElementById("courbe-cachee"); return { vb: +el.querySelector("svg").getAttribute("viewBox").split(" ")[2], largeur: el.clientWidth - 36 }; });
    assert.ok(Math.abs(cadre.vb - cadre.largeur) <= 10, `courbe redessinée à la largeur du bloc (${cadre.vb} pour ${cadre.largeur})`);
    /* une barre cliquable s'utilise aussi au clavier */
    assert.strictEqual(await p.getAttribute('.dzw-tb-barre[data-cle="a"]', "tabindex"), "0", "barre atteignable avec Tab");
    await p.focus('.dzw-tb-barre[data-cle="a"]'); await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    assert.ok(p.url().includes("source=a"), "Entrée sur une barre filtre comme un clic");
    /* un clic sur une barre filtre toute la page, sans recharger */
    await p.evaluate(() => { window.__pasRecharge = 1; });
    const avant = appels.length;
    await p.click('.dzw-tb-barre[data-cle="b"]');
    await p.waitForTimeout(500);
    assert.ok(p.url().includes("source=b"), "filtre écrit dans l'adresse");
    assert.strictEqual(await p.evaluate(() => window.__pasRecharge), 1, "page non rechargée");
    assert.ok(appels.slice(avant).some((a) => a.nom === "resume" && a.q.source === "b"), "les blocs relisent avec le filtre");
    assert.ok((await p.innerText("body")).includes("5"), "chiffre mis à jour");
    /* la barre de filtres suit l'adresse tout de suite (avant : seulement au rechargement, l'ancien choix restait affiché) */
    assert.strictEqual(await p.locator(".dzw-tb-filtres select").inputValue(), "b", "la liste déroulante suit l'adresse sans recharger");
    /* pagination et tri */
    await p.click("text=Suivant ›"); await p.waitForTimeout(300);
    assert.ok(await p.isVisible("text=2 / 3"), "page suivante");
    await p.click('th[data-tri="nom"]'); await p.waitForTimeout(300);
    assert.ok(appels.at(-1).q.tri === "nom" && [undefined, "1"].includes(appels.at(-1).q.page), "tri demandé au serveur, retour page 1");
    /* recherche avec délai de frappe */
    await p.fill(".dzw-tb-filtres input[type=search]", "dupont"); await p.waitForTimeout(700);
    assert.ok(appels.some((a) => a.q.q === "dupont"), "recherche transmise");
    /* Retour du navigateur : les filtres reviennent */
    await p.goBack(); await p.waitForTimeout(500);
    assert.ok(!p.url().includes("dupont"), "retour arrière");
    /* ligne cliquable */
    await p.click(".dzw-tb-table tbody tr >> nth=0"); await p.waitForTimeout(300);
    assert.ok(p.url().includes("/fiche?id="), "ligne ouvre sa fiche");
    await p.goBack(); await p.waitForSelector(".dzw-tb-table");
    await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400);
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "pas de débordement sur mobile");
    assert.deepStrictEqual(errs, []); await p.close(); srv.close(); ok.push("tableau de bord");
  }
  /* ---------- barres : réglage « tout » (toutes les lignes sans allonger la page) ---------- */
  {
    const http = await import("node:http");
    /* 40 origines aux valeurs très inégales, noms jamais figés dans le composant : « Réseau Est » (recherche sans
       accent), « Non identifié » (leads dont l'origine n'est pas reconnue), « Zeta » vaut 1 (< 1 %) */
    const noms = Array.from({ length: 40 }, (_, i) => (i === 20 ? "Réseau Est" : i === 30 ? "Non identifié" : i === 39 ? "Zeta" : `Origine ${String(i + 1).padStart(2, "0")}`));
    const lignes = noms.map((cle, i) => ({ cle, demandes: i === 39 ? 1 : Math.max(2, Math.round(600 / (i + 1))) }));
    const total = lignes.reduce((x, l) => x + l.demandes, 0);
    /* les mêmes avec la qualité (comme la source « qualité par origine ») ; « Origine 05 » a le meilleur contact */
    const qualite = lignes.map((l, i) => ({ ...l, contact: i === 4 ? 99 : 50 + (i % 40), tel: 40 + (i % 50), bien: i % 7 ? 60 : null }));
    /* période libre (du/au) : d'autres origines, pour voir que la carte et la fenêtre suivent la période */
    const libre = Array.from({ length: 21 }, (_, i) => ({ cle: `Période libre ${String(i + 1).padStart(2, "0")}`, demandes: 50 - i * 2 }));
    const appels = [];
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (req.url.startsWith("/build/")) { const f = path.join(ROOT, req.url.split("?")[0]); res.writeHead(200, { "Content-Type": f.endsWith(".css") ? "text/css" : "text/javascript" }); return res.end(fs.readFileSync(f)); }
      if (u.pathname.startsWith("/dysizz/donnees/")) {
        const nom = u.pathname.split("/").pop(), q = Object.fromEntries(u.searchParams);
        appels.push({ nom, q });
        const d = { origines: q.du ? libre : lignes, qualite, peu: lignes.slice(0, 10), seize: lignes.slice(0, 16), canaux: lignes.slice(0, 7) }[nom];
        res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ type: "agregat", lignes: d }));
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      /* filtres comme la page de statistiques : 7/90 jours par défaut, ou dates libres Du / Au ; origine avec recherche */
      res.end(page(`<div data-dz-widget="tableau" data-vue="filtres" data-champs='[{"param":"j","titre":"Période","options":[["7","7 jours"],["90","90 jours"]],"tous":"Toute la période","defaut":"90","exclut":["du","au"],"libre":"— dates choisies —"},{"type":"date","param":"du","titre":"Du"},{"type":"date","param":"au","titre":"Au"},{"param":"origine","titre":"Origine","tous":"Toutes les origines","source":"origines","recherche":true}]'></div>
<div id="avant" data-dz-widget="tableau" data-source="origines" data-vue="barres"></div>
<div id="tout" data-dz-widget="tableau" data-source="origines" data-vue="barres" data-titre="Par origine (15 premières)" data-max="15" data-tout="origines" data-pourcent="true" data-filtre="origine"></div>
<div id="qualite" data-dz-widget="tableau" data-source="qualite" data-vue="barres" data-titre="Par origine" data-mesure="demandes" data-max="15" data-tout="origines" data-pourcent="true" data-filtre="origine" data-tout-colonnes='[{"champ":"contact","titre":"Contact complet","format":"pourcent","aide":"nom + téléphone ou e-mail"},{"champ":"tel","titre":"Téléphone","format":"pourcent"},{"champ":"bien","titre":"Bien retrouvé","format":"pourcent"}]'></div>
<div id="peu" data-dz-widget="tableau" data-source="peu" data-vue="barres" data-max="15" data-tout="origines"></div>
<div id="seize" data-dz-widget="tableau" data-source="seize" data-vue="barres" data-max="15" data-tout="origines"></div>
<div id="canaux" data-dz-widget="tableau" data-source="canaux" data-vue="barres" data-max="5" data-tout="canal/canaux"></div>`).replaceAll(`${ROOT_URL}/build/`, "/build/"));
    });
    await new Promise((r) => srv.listen(0, r));
    const p = await browser.newPage();
    await p.setViewportSize({ width: 1440, height: 900 });
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    await p.waitForSelector("#tout .dzw-tb-reste");
    await p.waitForTimeout(300);
    const resume = () => p.locator(".dzw-tb-fen .dzw-tb-pied span[aria-live]").innerText();
    const lignesFen = ".dzw-tb-fen-liste tbody tr";
    const nomsFen = () => p.locator(`${lignesFen} td:first-child`).allInnerTexts();
    /* sans « tout » : comportement d'avant, 12 lignes et rien d'autre */
    assert.strictEqual(await p.locator("#avant .dzw-tb-barre").count(), 12, "sans « tout » : coupé à 12 comme avant");
    assert.strictEqual(await p.locator("#avant .dzw-tb-reste").count(), 0, "sans « tout » : pas de ligne « autres »");
    /* avec « tout » : max lignes + une ligne qui dit le reste et son poids */
    assert.strictEqual(await p.locator("#tout .dzw-tb-barre:not(.dzw-tb-reste)").count(), 15, "les 15 premières dans la carte");
    const reste = (await p.locator("#tout .dzw-tb-reste").innerText()).replace(/\s+/g, " ");
    const sommeReste = lignes.slice(15).reduce((x, l) => x + l.demandes, 0);
    assert.ok(reste.includes("+ 25 autres origines") && reste.includes(String(sommeReste)) && reste.includes(`${Math.round((sommeReste / total) * 100)} %`), `ligne du reste : ${reste}`);
    assert.strictEqual(await p.locator("#peu .dzw-tb-reste").count(), 0, "pas de ligne « autres » quand tout tient");
    assert.ok((await p.locator("#seize .dzw-tb-reste").innerText()).includes("+ 1 autre origine"), "singulier");
    assert.ok((await p.locator("#canaux .dzw-tb-reste").innerText()).includes("+ 2 autres canaux"), "pluriel donné (canal/canaux)");
    const hauteurPage = await p.evaluate(() => document.documentElement.scrollHeight);
    /* la fenêtre : un tableau de l'application, pages de 20 avec le pied des listes, total, curseur dans la recherche */
    await p.click("#tout .dzw-tb-reste");
    await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    assert.strictEqual(await p.locator(lignesFen).count(), 20, "20 origines par page");
    assert.deepStrictEqual(await p.locator(".dzw-tb-fen thead th").allTextContents().then((t) => t.map((x) => x.replace(/[▲▼]/g, "").trim())), ["Origine", "Demandes", "Part"], "colonnes : nom, nombre, part");
    assert.ok((await p.locator(".dzw-tb-fen .dzw-tb-pied").innerText()).replace(/\s+/g, " ").includes("‹ Précédent 1 / 2 Suivant ›"), "pagination des listes de l'application");
    assert.strictEqual((await p.locator(".dzw-tb-fen h2").innerText()).trim(), "Par origine", "titre sans « (15 premières) »");
    assert.strictEqual(await resume(), `40 origines · ${new Intl.NumberFormat("fr-FR").format(total)} demandes`, "nombre d'origines et total");
    assert.strictEqual(await p.evaluate(() => document.activeElement.type), "search", "curseur dans la recherche (souris)");
    assert.ok(await p.evaluate(() => document.documentElement.classList.contains("dzw-tb-fige")), "la page derrière ne défile plus");
    assert.ok(await p.evaluate(() => { const l = document.querySelector(".dzw-tb-fen-liste"); return l.scrollHeight <= l.clientHeight + 1; }), "une page tient sans défiler (PC)");
    const h0 = await p.evaluate(() => document.querySelector(".dzw-tb-fen .boite").offsetHeight);
    await p.click(".dzw-tb-fen .dzw-tb-pied >> text=Suivant ›");
    assert.strictEqual(await p.locator(lignesFen).count(), 20, "page 2 : les 20 dernières");
    assert.ok(await p.locator(".dzw-tb-fen .dzw-tb-pied >> text=Suivant ›").isDisabled(), "Suivant grisé à la dernière page");
    assert.ok((await p.locator(lignesFen, { hasText: "Zeta" }).innerText()).includes("< 1 %"), "petite valeur : « < 1 % », pas « 0 % »");
    assert.strictEqual(await p.evaluate(() => document.querySelector(".dzw-tb-fen .boite").offsetHeight), h0, "hauteur gardée d'une page à l'autre");
    /* recherche sans accent ni majuscule : retour page 1, la fenêtre garde sa hauteur */
    await p.fill(".dzw-tb-fen input[type=search]", "RESEAU"); await p.waitForTimeout(300);
    assert.deepStrictEqual(await nomsFen(), ["Réseau Est"], "« RESEAU » trouve « Réseau Est »");
    assert.ok((await resume()).startsWith("1 sur 40 origines"), "résumé de la recherche");
    assert.ok(await p.locator(".dzw-tb-fen .dzw-tb-pied >> text=Suivant ›").isHidden(), "pas de pagination pour une seule page");
    assert.strictEqual(await p.evaluate(() => document.querySelector(".dzw-tb-fen .boite").offsetHeight), h0, "hauteur gardée pendant la recherche");
    await p.fill(".dzw-tb-fen input[type=search]", "non ident"); await p.waitForTimeout(300);
    assert.deepStrictEqual(await nomsFen(), ["Non identifié"], "la ligne des leads non identifiés se trouve");
    await p.fill(".dzw-tb-fen input[type=search]", "introuvable"); await p.waitForTimeout(300);
    assert.ok(await p.isVisible("text=Aucun résultat pour « introuvable »."), "recherche vide expliquée");
    await p.fill(".dzw-tb-fen input[type=search]", ""); await p.waitForTimeout(300);
    /* tri en cliquant les en-têtes, comme les listes : nom de A à Z, puis de Z à A */
    await p.click('.dzw-tb-fen thead button:has-text("Origine")');
    const az = noms.slice().sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base", numeric: true }));
    assert.deepStrictEqual(await nomsFen(), az.slice(0, 20), "tri de A à Z sur l'ensemble, page 1");
    assert.strictEqual(await p.getAttribute(".dzw-tb-fen thead th >> nth=0", "aria-sort"), "ascending");
    assert.ok(await p.evaluate(() => document.activeElement.classList.contains("dzw-tb-fen-tri")), "le bouton de tri garde le focus");
    await p.keyboard.press("Enter");
    assert.deepStrictEqual(await nomsFen(), az.slice().reverse().slice(0, 20), "Entrée sur l'en-tête : de Z à A");
    /* Échap ferme et rend la main à la ligne « autres » */
    await p.keyboard.press("Escape"); await p.waitForTimeout(200);
    assert.strictEqual(await p.locator(".dzw-tb-fen").count(), 0, "Échap ferme");
    assert.ok(await p.evaluate(() => document.activeElement.classList.contains("dzw-tb-reste")), "focus rendu à la ligne « autres »");
    assert.ok(!(await p.evaluate(() => document.documentElement.classList.contains("dzw-tb-fige"))), "page de nouveau libre");
    /* une ligne de la fenêtre filtre la page comme une barre, et ferme la fenêtre */
    await p.keyboard.press("Enter"); await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    await p.fill(".dzw-tb-fen input[type=search]", "réseau"); await p.waitForTimeout(300);
    await p.click(`${lignesFen}[data-cle="Réseau Est"]`); await p.waitForTimeout(400);
    assert.strictEqual(new URL(p.url()).searchParams.get("origine"), "Réseau Est", "clic dans la fenêtre = filtre de la page");
    assert.strictEqual(await p.locator(".dzw-tb-fen").count(), 0, "fenêtre fermée après le choix");
    /* clic à côté ferme ; la page n'a pas grandi */
    await p.click("#tout .dzw-tb-reste"); await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    await p.mouse.click(8, 8); await p.waitForTimeout(200);
    assert.strictEqual(await p.locator(".dzw-tb-fen").count(), 0, "clic à côté ferme");
    assert.strictEqual(await p.evaluate(() => document.documentElement.scrollHeight), hauteurPage, "la page garde sa hauteur");
    /* « tout-colonnes » : la fenêtre reprend les colonnes de qualité (une seule liste complète sur la page) */
    await p.click("#qualite .dzw-tb-reste"); await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    assert.deepStrictEqual(await p.locator(".dzw-tb-fen thead th").allTextContents().then((t) => t.map((x) => x.replace(/[▲▼]/g, "").trim())), ["Origine", "Demandes", "Part", "Contact complet", "Téléphone", "Bien retrouvé"], "colonnes de qualité dans la fenêtre");
    assert.strictEqual(await p.getAttribute('.dzw-tb-fen thead th:has-text("Contact complet")', "title"), "nom + téléphone ou e-mail", "définition au survol de l'en-tête");
    assert.ok(await p.locator(".dzw-tb-fen.large").count(), "fenêtre élargie pour les colonnes");
    await p.click('.dzw-tb-fen thead button:has-text("Contact complet")');
    assert.strictEqual((await nomsFen())[0], "Origine 05", "tri par contact complet, le meilleur d'abord");
    assert.ok((await p.locator(`${lignesFen} >> nth=0`).innerText()).includes("99 %"), "taux affiché en pourcentage");
    await p.click('.dzw-tb-fen thead button:has-text("Bien retrouvé")');
    const biens = await p.locator(`${lignesFen} td:nth-child(6)`).allInnerTexts();
    assert.ok(!biens.slice(0, 5).includes("—"), "valeur vide jamais en tête d'un tri");
    await p.keyboard.press("Escape");
    /* période libre (23/10 : « tous les graphes doivent être affectés par la période ») : dates Du / Au choisies,
       la carte reste affichée, la source reçoit du/au, et la fenêtre montre les origines de cette période */
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    await p.waitForSelector("#tout .dzw-tb-reste");
    assert.strictEqual(appels.filter((a) => a.nom === "origines" && a.q.j).at(-1).q.j, "90", "période par défaut transmise");
    await p.fill(".dzw-tb-filtres input[type=date] >> nth=0", "2026-10-01"); await p.waitForTimeout(400);
    await p.fill(".dzw-tb-filtres input[type=date] >> nth=1", "2026-10-31"); await p.waitForTimeout(500);
    const dernier = appels.filter((a) => a.nom === "origines" && a.q.du).at(-1).q;
    assert.ok(dernier.du === "2026-10-01" && dernier.au === "2026-10-31" && !dernier.j, `dates libres transmises à la source : ${JSON.stringify(dernier)}`);
    assert.ok(await p.locator("#tout").isVisible(), "la carte ne disparaît pas avec une période libre");
    assert.strictEqual(await p.locator("#tout .dzw-tb-barre span:first-child").first().innerText(), "Période libre 01", "la carte suit la période libre");
    assert.ok((await p.locator("#tout .dzw-tb-reste").innerText()).includes("+ 6 autres origines"), "le reste suit la période libre");
    await p.click("#tout .dzw-tb-reste"); await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    assert.ok((await resume()).startsWith("21 origines · "), "la fenêtre montre les 21 origines de la période");
    assert.strictEqual((await nomsFen())[0], "Période libre 01");
    /* un choix dans la fenêtre s'applique tout de suite et garde la période libre */
    await p.click(`${lignesFen}[data-cle="Période libre 03"]`); await p.waitForTimeout(400);
    const apres = new URL(p.url()).searchParams;
    assert.ok(apres.get("origine") === "Période libre 03" && apres.get("du") === "2026-10-01" && apres.get("au") === "2026-10-31", `filtre posé, période gardée : ${apres}`);
    assert.strictEqual(appels.filter((a) => a.nom === "origines").at(-1).q.origine, "Période libre 03", "les blocs relisent aussitôt, sans bouton « Afficher »");
    /* filtre « Origine » avec recherche : même allure que les autres listes, 10 choix au plus, clavier compris */
    await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    await p.waitForSelector(".dzw-tb-choix"); await p.waitForTimeout(300);
    const forme = (sel) => p.locator(sel).first().evaluate((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return { h: Math.round(r.height), bord: s.borderTopWidth + " " + s.borderTopStyle, rayon: s.borderTopLeftRadius, police: s.fontSize }; });
    assert.deepStrictEqual(await forme(".dzw-tb-choix"), await forme(".dzw-tb-filtres select"), "même allure que la liste « Période »");
    await p.click(".dzw-tb-choix");
    assert.strictEqual(await p.evaluate(() => document.activeElement.getAttribute("role")), "combobox", "curseur dans la recherche du filtre");
    assert.strictEqual(await p.locator(".dzw-tb-choix-liste li").count(), 10, "10 choix au plus");
    assert.strictEqual((await p.locator(".dzw-tb-choix-liste li").first().innerText()).trim(), "Toutes les origines");
    assert.strictEqual((await p.locator(".dzw-tb-choix-reste").innerText()).trim(), "+ 31 autres : précisez la recherche", "le reste se trouve en tapant");
    await p.keyboard.type("reseau"); await p.waitForTimeout(100);
    assert.deepStrictEqual(await p.locator(".dzw-tb-choix-liste li").allInnerTexts(), ["Réseau Est"], "recherche sans accent dans le filtre");
    await p.keyboard.press("Enter"); await p.waitForTimeout(400);
    assert.strictEqual(new URL(p.url()).searchParams.get("origine"), "Réseau Est", "Entrée pose le filtre tout de suite");
    assert.strictEqual(await p.locator(".dzw-tb-choix-pan").count(), 0, "panneau fermé après le choix");
    assert.strictEqual((await p.locator(".dzw-tb-choix .val").innerText()).trim(), "Réseau Est", "le bouton montre le choix");
    assert.ok(await p.evaluate(() => document.activeElement.classList.contains("dzw-tb-choix")), "focus revenu sur le filtre");
    assert.ok(await p.isVisible("text=Origine : Réseau Est"), "étiquette du filtre posé");
    /* une lettre tapée sur le bouton ouvre la recherche ; flèches et Entrée */
    await p.keyboard.type("z"); await p.waitForTimeout(100);
    assert.strictEqual(await p.inputValue(".dzw-tb-choix-pan input"), "z", "la lettre commence la recherche");
    assert.deepStrictEqual(await p.locator(".dzw-tb-choix-liste li").allInnerTexts(), ["Zeta"]);
    await p.keyboard.press("Enter"); await p.waitForTimeout(400);
    assert.strictEqual(new URL(p.url()).searchParams.get("origine"), "Zeta", "choix au clavier seul");
    await p.keyboard.press("ArrowDown"); await p.waitForSelector(".dzw-tb-choix-pan");
    await p.keyboard.press("Escape"); await p.waitForTimeout(100);
    assert.strictEqual(await p.locator(".dzw-tb-choix-pan").count(), 0, "Échap ferme le panneau");
    assert.ok(await p.evaluate(() => document.activeElement.classList.contains("dzw-tb-choix")), "Échap rend le focus au filtre");
    await p.click(".dzw-tb-choix"); await p.mouse.click(2, 2); await p.waitForTimeout(100);
    assert.strictEqual(await p.locator(".dzw-tb-choix-pan").count(), 0, "clic à côté ferme le panneau");
    await p.click(".dzw-tb-choix"); await p.click(".dzw-tb-choix-liste li >> nth=0"); await p.waitForTimeout(400);
    assert.strictEqual(new URL(p.url()).searchParams.get("origine"), null, "« Toutes les origines » retire le filtre");
    /* téléphone : rien ne déborde, fenêtre et panneau ouverts compris */
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
    assert.ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "pas de débordement à 390 px");
    await p.click(".dzw-tb-choix");
    assert.ok(await p.evaluate(() => { const b = document.querySelector(".dzw-tb-choix-pan").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }), "panneau du filtre dans l'écran à 390 px");
    await p.keyboard.press("Escape");
    await p.click("#tout .dzw-tb-reste"); await p.waitForSelector(".dzw-tb-fen [role=dialog]");
    assert.ok(await p.evaluate(() => { const b = document.querySelector(".dzw-tb-fen .boite").getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }), "fenêtre dans l'écran à 390 px");
    assert.deepStrictEqual(errs, []); await p.close(); srv.close(); ok.push("barres « tout »");
  }
  /* ---------- listes longues dans un filtre, titres des colonnes de nombres, tuile sans lien ---------- */
  {
    const http = await import("node:http");
    const noms = Array.from({ length: 386 }, (_, i) => ({ id: i + 1, num: 7000 + i, nom: `Nom ${String(i + 1).padStart(3, "0")}` })), appels = [];
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x");
      if (req.url.startsWith("/build/")) { const f = path.join(ROOT, req.url.split("?")[0]); res.writeHead(200, { "Content-Type": f.endsWith(".css") ? "text/css" : "text/javascript" }); return res.end(fs.readFileSync(f)); }
      if (u.pathname.startsWith("/dysizz/donnees/")) {
        const nom = u.pathname.split("/").pop(), q = Object.fromEntries(u.searchParams), n = +q.par_page || 50, pg = +q.page || 1;
        appels.push(nom + "?" + pg);
        const d = nom === "noms" ? { type: "liste", total: noms.length, page: pg, par_page: n, lignes: noms.slice((pg - 1) * n, pg * n) } : { type: "liste", total: 2, page: 1, par_page: 50, lignes: [{ id: 1, ville: "Dax", prix: 1000, vue: 1 }, { id: 2, ville: "Pau", prix: 2000, vue: 0 }] };
        res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify(d));
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(page(`<div data-dz-widget="tableau" data-vue="filtres" data-champs='[{"param":"ne","titre":"Négociateur","source":"noms","cle":"num","champ":"nom"},{"param":"court","titre":"Dix premiers","source":"noms","cle":"num","champ":"nom","params":"par_page=10"}]'></div>
<div id="biens" data-dz-widget="tableau" data-source="biens" data-vue="liste" data-colonnes='[{"champ":"ville","titre":"Commune"},{"champ":"prix","titre":"Prix","format":"euro"}]'></div>
<div id="tuiles" data-dz-widget="tableau" data-source="biens" data-vue="grille" data-lien="/bien?id={id}" data-tuile='{"titre":"{ville}","lien_si":{"champ":"vue","gt":0}}'></div>`).replaceAll(`${ROOT_URL}/build/`, "/build/"));
    });
    await new Promise((r) => srv.listen(0, r));
    const p = await browser.newPage(), errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/?ne=7385`);
    await p.waitForSelector("#tuiles .dzw-tb-tuile"); await p.waitForTimeout(300);
    assert.strictEqual(await p.locator("select >> nth=0 >> option").count(), 387, "les 386 noms sont proposés, pas seulement les 200 premiers");
    assert.ok((await p.innerText(".dzw-tb-puces")).includes("Nom 386"), "un nom au-delà du 200e s'affiche en clair");
    assert.strictEqual(await p.locator("select >> nth=1 >> option").count(), 11, "une liste limitée exprès le reste");
    assert.deepStrictEqual(appels.filter((x) => x.startsWith("noms")).sort(), ["noms?1", "noms?1", "noms?2"]);
    const align = (n) => p.locator(n).evaluate((e) => getComputedStyle(e).textAlign);
    assert.strictEqual(await align("#biens th >> nth=1"), "right", "titre au-dessus de ses montants"); assert.notStrictEqual(await align("#biens th >> nth=0"), "right");
    assert.deepStrictEqual(await p.locator("#tuiles .dzw-tb-tuile").evaluateAll((l) => l.map((e) => e.getAttribute("href"))), ["/bien?id=1", null], "tuile sans page à ouvrir : pas de lien");
    assert.deepStrictEqual(errs, []); await p.close(); srv.close(); ok.push("listes longues");
  }
  console.log("widgets ok :", ok.join(", "));
} finally {
  await browser.close();
  fs.rmSync(tmp, { force: true });
}
