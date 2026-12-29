/* Comportement des écrans dans un vrai navigateur : numéros lisibles, boutons qui répondent toujours, actualisation discrète.
   Lancer après le build : cd tools && node ../tests/ecrans-client.test.mjs */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "tools/package.json"))("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const attr = (o) => Object.entries(o).map(([k, v]) => `data-${k}='${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "&#39;")}'`).join(" ");
/* une page avec des blocs ; « rep(source, adresse) » donne la réponse du serveur */
const ouvrir = async (blocs, rep, adresse = "/page/x") => {
  const p = await browser.newPage({ viewport: { width: 1200, height: 800 } }), lus = [], erreurs = [];
  p.on("pageerror", (e) => erreurs.push(e.message));
  await p.route("http://test.local/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/dysizz/donnees/")) {
      const s = u.pathname.split("/").pop(); lus.push(s + u.search);
      const r = await rep(s, u);
      return route.fulfill({ status: r.status || 200, contentType: "application/json", body: JSON.stringify(r) });
    }
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<body>${blocs.map((b, i) => `<div id="b${i}" ${attr(b)}></div>`).join("")}</body>` });
  });
  await p.goto("http://test.local" + adresse);
  await p.addScriptTag({ path: path.join(root, "build/dz-w-tableau.js") });
  await p.evaluate((n) => { for (let i = 0; i < n; i++) window.DZW.tableau(document.getElementById("b" + i)); }, blocs.length);
  await p.waitForTimeout(120);
  return { p, lus, erreurs };
};
const dort = (ms) => new Promise((r) => setTimeout(r, ms));
const essais = {
  "un numéro écrit en texte n'est pas un nombre": async () => {
    const { p } = await ouvrir([{ source: "l", vue: "liste", colonnes: [{ champ: "ref", titre: "Référence" }, { champ: "tel", titre: "Téléphone", lignes: [{ champ: "tel", lien: "tel:{tel}" }] }, { champ: "n", titre: "Nombre" }, { champ: "prix", format: "euro" }] },
      { source: "l", vue: "titre", entete: "{nom}", sous: "{n} acquéreur(s) · {un} bien(s)" }],
    () => ({ type: "liste", total: 2, page: 1, par_page: 50, lignes: [{ id: 1, nom: "A", ref: "9007366835", tel: "+33680134258", n: 15431, un: 1, prix: 145000 }, { id: 2, nom: "B", ref: "00812", tel: "0677342403", n: 3, un: 2, prix: "98000" }] }));
    const c = await p.$$eval("#b0 tbody td", (t) => t.map((x) => x.textContent.replace(/[\u202f\u00a0]/g, " ")));
    assert.deepEqual(c, ["9007366835", "+33 6 80 13 42 58", "15 431", "145 000 €", "00812", "06 77 34 24 03", "3", "98 000 €"]);
    assert.deepEqual(await p.$$eval("#b0 tbody a", (a) => a.map((x) => x.getAttribute("href"))), ["tel:+33680134258", "tel:0677342403"]);
    assert.equal(await p.$eval("#b0 tbody a", (a) => getComputedStyle(a.closest("div")).whiteSpace), "nowrap", "un téléphone tient sur une ligne");
    assert.match((await p.textContent("#b1 p")).replace(/[\u202f\u00a0]/g, " "), /^15 ?431 acquéreurs · 1 bien$/);
    await p.close();
  },
  "un long texte garde une colonne lisible, même si le tableau est étroit": async () => {
    const colonnes = ["a", "b", "c", "d", "e", "f", "note"].map((champ) => ({ champ, titre: champ }));
    const { p } = await ouvrir([{ vue: "liste", source: "s", colonnes }], () => ({ lignes: [{ a: "Nom et prénom", b: "Une agence", c: "valeur", d: "valeur", e: "valeur", f: "valeur", note: "bien non trouvé : pas de référence ni de prix, la recherche par critères exige le prix et la commune" }], total: 1, page: 1, par_page: 50 }));
    await p.setViewportSize({ width: 320, height: 700 }); assert.ok((await p.locator("td").last().boundingBox()).width >= 240); await p.close();
    const q = (await ouvrir([{ vue: "liste", source: "s", colonnes: [...colonnes.slice(0, 6), { champ: "note", titre: "note", lignes: [{ modele: "les leads de {note}" }] }] }], () => ({ lignes: [{ a: "Nom et prénom", b: "Une agence", c: "v", d: "v", e: "v", f: "v", note: "Alexis Martin, Anne Durand, Julien Petit, Marie Laurent, Paul Simon" }], total: 1, page: 1, par_page: 50 }))).p;
    await q.setViewportSize({ width: 320, height: 700 }); assert.ok((await q.locator("td").last().boundingBox()).width >= 240, "aussi quand la phrase est composée"); await q.close();
  },
  "le nombre de lignes suit le filtre, même quand il n'en reste qu'une": async () => {
    let total = 3; const { p } = await ouvrir([{ vue: "liste", titre: "Demandes", source: "s", rafraichir: 1, colonnes: [{ champ: "a", titre: "A" }] }], () => ({ type: "liste", lignes: Array.from({ length: total }, () => ({ a: "x" })), total, page: 1, par_page: 50 }));
    assert.equal(await p.textContent("h3 small, small"), "3"); total = 1; await p.evaluate(() => { history.replaceState(null, "", "?u=1"); window.dispatchEvent(new Event("dz:filtres")); }); await p.waitForTimeout(500);
    assert.equal(await p.locator("tbody tr").count(), 1); assert.equal(await p.textContent("h3 small, small"), "1"); await p.close();
    const g = (await ouvrir([{ vue: "grille", titre: "Le bien", source: "s", carte: { titre: "a" } }], () => ({ type: "liste", lignes: [{ a: "x" }], total: 1, page: 1, par_page: 50 }))).p; assert.equal(await g.textContent("h3 small"), "", "une carte seule n'a pas besoin d'un « 1 »"); await g.close();
  },
  "une valeur rangée par nom s'affiche sans accolades": async () => {
    const { p } = await ouvrir([{ source: "l", vue: "fiche", colonnes: [{ champ: "a", titre: "E-mails" }, { champ: "b", titre: "Vide" }, { champ: "c", titre: "Texte" }] }],
      () => ({ type: "liste", total: 1, lignes: [{ id: 1, a: '{"email":"a@b.fr","email_leasing":null}', b: '{"x":null}', c: "{pas du json}" }] }));
    assert.deepEqual(await p.$$eval("#b0 dd", (d) => d.map((x) => x.textContent)), ["a@b.fr", "—", "{pas du json}"]); await p.close();
  },
  "l'aide d'un chiffre ne pose pas son filtre": async () => {
    const { p } = await ouvrir([{ source: "k", vue: "kpi", titre: "Bien", mesure: "n", sur: "t", clic: { bien: "0" } }], () => ({ type: "agregat", valeurs: { n: 19, t: 15431 } }));
    assert.equal((await p.textContent("#b0 .dzw-tb-pct")).trim(), "< 1 %", "19 sur 15 431 n'est pas 0 %");
    await p.evaluate(() => { const d = document.createElement("details"); d.innerHTML = "<summary id=i>i</summary>aide"; document.querySelector("#b0 h3").append(d); });
    await p.click("#i"); await p.focus("#i"); await p.keyboard.press("Enter");
    assert.equal(new URL(p.url()).search, "", "l'aide s'ouvre, le filtre n'est pas posé");
    await p.click("#b0 b"); assert.equal(new URL(p.url()).search, "?bien=0", "la carte, elle, filtre toujours");
    await p.close();
  },
  "seules les colonnes triables se cliquent, une seule flèche": async () => {
    const { p, lus } = await ouvrir([{ source: "l", vue: "liste", colonnes: [{ champ: "nom", titre: "Règle" }, { champ: "nom", titre: "Nom" }, { champ: "du", titre: "Du" }, { champ: "relais", titre: "Relais" }] }],
      (s, u) => ({ type: "liste", tri: u.searchParams.get("tri") || "nom", sens: u.searchParams.get("sens") || "asc", tris: ["nom", "du"], total: 1, page: 1, par_page: 50, lignes: [{ id: 1, nom: "A", du: "2026-01-01", relais: "B" }] }));
    assert.deepEqual(await p.$$eval("#b0 th", (t) => t.map((x) => [x.textContent, x.hasAttribute("data-tri")])), [["Règle ▲", true], ["Nom", true], ["Du", true], ["Relais", false]]);
    const n = lus.length; await p.click("#b0 th:nth-child(4)"); await dort(60); assert.equal(lus.length, n, "un en-tête sans tri ne relance rien");
    await p.focus("#b0 th:nth-child(3)"); await p.keyboard.press("Enter"); await dort(80);
    assert.match(lus.at(-1), /tri=du&sens=desc/); assert.equal(await p.getAttribute("#b0 th:nth-child(3)", "aria-sort"), "descending");
    await p.close();
  },
  "un bouton pressé pendant une actualisation répond": async () => {
    let n = 0, clics = 0;
    const { p, lus } = await ouvrir([{ source: "l", vue: "liste", rafraichir: "15", colonnes: [{ champ: "nom", titre: "Nom" }] }], async () => { n++; if (n > 1) await dort(60); return { type: "liste", total: 120, page: 1, par_page: 50, lignes: [{ id: 1, nom: "lecture " + n }] }; });
    const b = await p.locator("#b0 .dzw-tb-pied button", { hasText: "Suivant" }).boundingBox();
    await p.focus("#b0 thead th"); await p.mouse.move(b.x + 5, b.y + 5); await p.mouse.down(); await dort(320);
    await p.evaluate(() => window.dispatchEvent(new Event("dz:rafraichir"))); await dort(160);
    assert.match(await p.textContent("#b0 td"), /lecture 1/, "rien n'est redessiné sous le doigt");
    await p.mouse.up(); await dort(200);
    assert.ok(lus.some((x) => /page=2/.test(x)), "le clic a bien changé de page");
    await p.close();
  },
  "actualisation en attente appliquée après le relâchement": async () => {
    let n = 0;
    const { p } = await ouvrir([{ source: "l", vue: "liste", rafraichir: "15", colonnes: [{ champ: "nom", titre: "Nom" }] }], () => ({ type: "liste", total: 1, page: 1, par_page: 50, lignes: [{ id: 1, nom: "lecture " + ++n }] }));
    await p.mouse.move(600, 700); await p.mouse.down(); await p.evaluate(() => window.dispatchEvent(new Event("dz:rafraichir"))); await dort(120);
    assert.match(await p.textContent("#b0 td"), /lecture 1/);
    await p.mouse.up(); await dort(600); assert.doesNotMatch(await p.textContent("#b0 td"), /lecture 1$/, "les nouvelles données arrivent ensuite");
    await p.close();
  },
  "l'actualisation ne fait pas clignoter le bloc": async () => {
    const { p } = await ouvrir([{ source: "l", vue: "liste", rafraichir: "15", colonnes: [{ champ: "nom", titre: "Nom" }] }], async (s, u) => { if (u.searchParams.get("_dz_frais")) await dort(120); return { type: "liste", total: 1, page: 1, par_page: 50, lignes: [{ id: 1, nom: "A" }] }; });
    await p.evaluate(() => window.dispatchEvent(new Event("dz:rafraichir"))); await dort(50);
    assert.equal(await p.$eval("#b0", (e) => e.classList.contains("charge")), false);
    await p.close();
  },
  "juste après un enregistrement, la liste est relue sans la réserve": async () => {
    const { p, lus } = await ouvrir([{ source: "l", vue: "liste", colonnes: [{ champ: "nom", titre: "Nom" }] }], () => ({ type: "liste", total: 1, page: 1, par_page: 50, lignes: [{ id: 1, nom: "A" }] }));
    assert.doesNotMatch(lus.at(-1), /_dz_frais/); const relit = async (age) => { await p.evaluate((t) => { sessionStorage.setItem("dz:ecrit", String(Date.now() - t)); window.dispatchEvent(new Event("dz:filtres")); }, age); await dort(80); return /_dz_frais=1/.test(lus.at(-1)); };
    assert.equal(await relit(1000), true); assert.equal(await relit(120000), false, "au-delà d'une minute, lecture normale"); await p.close();
  },
  "cliquer ailleurs ne relit pas tout": async () => {
    const { p, lus } = await ouvrir([{ source: "l", vue: "liste", colonnes: [{ champ: "nom", titre: "Nom" }], lien: "/page/y?id={id}" }], () => ({ type: "liste", total: 1, page: 1, par_page: 50, lignes: [{ id: 1, nom: "A" }] }));
    const n = lus.length; await p.focus("#b0 tbody tr"); await p.evaluate(() => document.activeElement.blur()); await dort(80);
    assert.equal(lus.length, n); await p.close();
  },
  "un bloc refusé n'est pas redemandé en boucle": async () => {
    const { p, lus } = await ouvrir([{ source: "l", vue: "liste", "masquer-refus": "true" }], () => ({ status: 403, erreur: "accès refusé" }));
    for (let i = 0; i < 3; i++) { await p.evaluate(() => window.dispatchEvent(new Event("dz:rafraichir"))); await dort(50); }
    assert.equal(lus.length, 1); assert.equal(await p.$eval("#b0", (e) => e.hidden), true); await p.close();
  },
  "une fenêtre passe devant le menu": async () => {
    const { p } = await ouvrir([{ source: "d", vue: "document", "champ-texte": "t", bouton: "Voir l'e-mail" }], () => ({ type: "liste", lignes: [{ id: 1, t: "bonjour" }] }));
    await p.click("#b0 button"); assert.ok(+(await p.$eval(".dzw-tb-modale", (e) => getComputedStyle(e).zIndex)) > 1040);
    assert.equal(await p.evaluate(() => document.activeElement.textContent), "Fermer");
    await p.keyboard.press("Escape"); assert.equal(await p.locator(".dzw-tb-modale").count(), 0); assert.equal(await p.evaluate(() => document.activeElement.textContent), "Voir l'e-mail");
    await p.close();
  },
};
let rates = 0;
try { await Promise.all(Object.entries(essais).map(async ([nom, f]) => { try { await f(); console.log("ok   " + nom); } catch (e) { rates++; console.log("RATÉ " + nom + " : " + String(e.message).split("\n").slice(0, 12).join(" ")); } })); }
finally { await browser.close(); }
if (rates) process.exitCode = 1; else console.log("Écrans : numéros, boutons, tri, aide, actualisation et fenêtres OK");
