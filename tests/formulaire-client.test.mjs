/* Fiche de saisie dans un vrai navigateur : contrôles avant l'envoi, signe d'attente, jamais deux envois.
   Lancer après le build : cd tools && node ../tests/formulaire-client.test.mjs */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(path.join(root, "tools/package.json"))("playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const attr = (o) => Object.entries(o).map(([k, v]) => `data-${k}='${(typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/'/g, "&#39;")}'`).join(" ");
const ouvrir = async (reglages, champs, envoi = () => ({ success: 7 }), fiche = {}) => {
  const p = await browser.newPage({ viewport: { width: 1100, height: 800 } }), envois = [];
  await p.route("http://test.local/**", async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith("/dysizz/fiche/")) return r.fulfill({ json: { champs, droits: { ecrire: true }, ...fiche } });
    if (u.pathname.startsWith("/api/")) { envois.push(r.request().postDataJSON()); const j = await envoi(); return r.fulfill({ status: j.status || 200, json: j }); }
    if (u.pathname === "/apres") await new Promise((ok) => setTimeout(ok, 400));
    return r.fulfill({ contentType: "text/html; charset=utf-8", body: `<body><div id="f" ${attr(reglages)}></div></body>` });
  });
  await p.goto("http://test.local/page/x"); await p.addScriptTag({ path: path.join(root, "build/dz-w-fiche.js") });
  await p.evaluate(() => window.DZW.fiche(document.getElementById("f"))); await p.waitForSelector("#f form");
  return { p, envois, bouton: () => p.textContent("#f .ok"), erreurs: () => p.$$eval("#f .msg", (m) => m.map((x) => x.textContent)) };
};
const T = (nom, plus = {}) => ({ nom, libelle: nom, type: "texte", valeur: null, ...plus });
const essais = {
  "champ rendu obligatoire par la page, adresse incomplète refusée": async () => {
    const { p, envois, erreurs } = await ouvrir({ table: "t", apres: "/apres", requis: ["email"] }, [T("libelle"), T("email", { type: "email" })]);
    assert.equal(await p.locator('[data-champ="email"] .req').count(), 1, "l'étoile est montrée");
    await p.click(".ok"); assert.deepEqual(await erreurs(), ["À remplir"]);
    for (const faux of ["pas une adresse", "a@b", "a b@c.fr", "a@b.fr;c@d.fr"]) { await p.fill('[data-champ="email"] input', faux); await p.click(".ok"); assert.deepEqual(await erreurs(), ["Adresse e-mail incomplète"], faux); }
    assert.equal(envois.length, 0); await p.fill('[data-champ="email"] input', " a.b-c@d.co.uk "); await p.click(".ok"); await p.waitForTimeout(80); assert.equal(envois[0].email, "a.b-c@d.co.uk"); await p.close();
  },
  "liste d'adresses dans un texte : chacune est vérifiée": async () => {
    const { p, envois, erreurs } = await ouvrir({ table: "t", apres: "/apres", emails: ["libres"] }, [T("libres")]);
    await p.fill('[data-champ="libres"] input', "a@b.fr, c@d"); await p.click(".ok"); assert.deepEqual(await erreurs(), ["Adresse e-mail incomplète : c@d"]);
    await p.fill('[data-champ="libres"] input', "a@b.fr, c@d.fr"); await p.click(".ok"); await p.waitForTimeout(80); assert.equal(envois.length, 1); await p.close();
  },
  "une adresse déjà enregistrée ainsi ne bloque pas une autre modification": async () => {
    const { p, envois } = await ouvrir({ table: "t", id: "3", apres: "/apres" }, [T("nom", { valeur: "A" }), T("email", { type: "email", valeur: "ancienne adresse" })], undefined, { id: 3 });
    await p.fill('[data-champ="nom"] input', "B"); await p.click(".ok"); await p.waitForTimeout(80); assert.equal(envois.length, 1); await p.close();
  },
  "l'attente se voit et un double clic n'envoie qu'une fois": async () => {
    let libere; const { p, envois, bouton } = await ouvrir({ table: "t", apres: "/apres" }, [T("nom")], () => new Promise((ok) => { libere = () => ok({ success: 7 }); }));
    await p.fill('[data-champ="nom"] input', "A"); await p.click(".ok"); await p.waitForTimeout(60);
    assert.equal(await bouton(), "Enregistrement…"); assert.equal(await p.isDisabled(".ok"), true); assert.equal(await p.getAttribute("#f form", "aria-busy"), "true");
    libere(); await p.waitForTimeout(120); await p.click(".ok", { force: true, timeout: 500 }).catch(() => {}); assert.equal(envois.length, 1, "pas de second envoi pendant l'ouverture de la page suivante"); await p.close();
  },
  "l'enregistrement est noté pour que les listes soient relues": async () => {
    const { p } = await ouvrir({ table: "t", bouton: "Envoyer" }, [T("nom")]);
    assert.equal(await p.evaluate(() => sessionStorage.getItem("dz:ecrit")), null); await p.click(".ok"); await p.waitForTimeout(100);
    assert.ok(Date.now() - Number(await p.evaluate(() => sessionStorage.getItem("dz:ecrit"))) < 5000); await p.close();
  },
  "refus du serveur : le bouton revient": async () => {
    const { p, bouton } = await ouvrir({ table: "t", bouton: "Envoyer" }, [T("nom")], () => ({ error: "La fin est avant le début" }));
    await p.click(".ok"); await p.waitForTimeout(100); assert.equal(await bouton(), "Envoyer"); assert.equal(await p.isDisabled(".ok"), false);
    assert.match(await p.textContent(".dzw-fi-err"), /La fin est avant le début/); await p.close();
  },
};
let rates = 0;
try { await Promise.all(Object.entries(essais).map(async ([nom, f]) => { try { await f(); console.log("ok   " + nom); } catch (e) { rates++; console.log("RATÉ " + nom + " : " + String(e.message).split("\n").slice(0, 8).join(" ")); } })); }
finally { await browser.close(); }
if (rates) process.exitCode = 1; else console.log("Fiche de saisie : contrôles, attente visible, un seul envoi OK");
