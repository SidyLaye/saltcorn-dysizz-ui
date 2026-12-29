/* dysizz-ui — constantes et petits utilitaires partagés */
"use strict";

const PLUGIN = "dysizz-ui";
/* injecté par tools/build.mjs (esbuild --define) */
const VERSION = typeof __DZ_VERSION__ !== "undefined" ? __DZ_VERSION__ : "dev";
/* le numéro de version dans l'URL casse le cache navigateur à chaque mise à jour */
const pub = (file) => `/dysizz-ui/a/${VERSION}/${file}`;
const isAdmin = (req) => !!(req.user && req.user.role_id === 1);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const post = (req) => req.body || {};
const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "bloc";
/* page d'administration ouverte par quelqu'un d'autre : session finie → connexion (puis retour ici) ; sinon une vraie page, avec un lien pour repartir */
const denied = (res) => {
  const req = res.req || {};
  const pageVoulue = req.method === "GET" && !req.xhr && /text\/html/.test(String((req.headers || {}).accept || ""));
  if (pageVoulue && !(req.user && req.user.id)) return res.redirect("/auth/login?dest=" + encodeURIComponent(req.originalUrl || "/"));
  if (pageVoulue && typeof res.sendWrap === "function") return res.status(403).sendWrap("Page réservée", { above: [{ type: "blank", isHTML: true, contents: '<div style="max-width:560px;margin:12vh auto;text-align:center"><h1 style="font-size:1.4rem">Cette page est réservée à l’administrateur</h1><p><a href="/">Retour à l’accueil</a></p></div>' }] });
  return res.status(403).send("Réservé aux administrateurs");
};

module.exports = { PLUGIN, VERSION, pub, isAdmin, esc, post, slug, denied };
