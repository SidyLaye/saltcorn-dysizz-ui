/* dysizz-ui — l'écran affiché : quelle page, quelle présentation, et où aller après la connexion. */
"use strict";

const chemin = (req) => String((req && (req.originalUrl || req.url)) || "").split(/[?#]/)[0];
const decoder = (s) => { try { return decodeURIComponent(s); } catch (e) { return ""; } };
const role = (user) => (user && user.role_id ? +user.role_id : 100);
const trouver = (modele, name) => { try { const M = require("@saltcorn/data/models/" + modele); return M.findOne({ name }) || null; } catch (e) { return null; } };

/* nom de la page affichée ; « / » montre la page d'accueil du rôle, sans changer d'adresse */
const pageDe = (req) => {
  const c = chemin(req);
  const m = /^\/page\/([^/]+)\/?$/.exec(c);
  if (m) return decoder(m[1]);
  if (c !== "/" || !req.user) return "";
  const { getState } = require("@saltcorn/data/db/state");
  const parRole = getState().getConfig("home_page_by_role", false);
  const nom = parRole && parRole[role(req.user)];
  return typeof nom === "string" ? nom : "";
};

const aUnEcran = (layout) => {
  if (!layout || typeof layout !== "object") return false;
  if (layout.view === "dz_ecran") return true;
  return Object.values(layout).some((v) => typeof v === "object" && aUnEcran(v));
};
/* calculé une fois par version de la page : Saltcorn recrée l'objet quand la page est modifiée */
const connus = new WeakMap();
const estEcran = (page) => {
  if (!page || !page.layout || typeof page.layout !== "object" || +page.min_role >= 100) return false;
  if (!connus.has(page.layout)) connus.set(page.layout, aUnEcran(page.layout));
  return connus.get(page.layout);
};
/* pages de compte de Saltcorn, vues par tous les utilisateurs */
const COMPTE = /^\/(auth\/settings|notifications|plugins\/user_configure\/[^/]+)\/?$/;

/* « ecran » : page de l'application ; « compte » : mes réglages, notifications ; « » : tout le reste */
const genre = (req) => {
  if (COMPTE.test(chemin(req))) return "compte";
  const nom = pageDe(req);
  return nom && estEcran(trouver("page", nom)) ? "ecran" : "";
};

/* pages réservées à l'administrateur par Saltcorn ou par dysizz-ui */
const ADMIN = /^\/(settings|table|field|list|admin|useradmin|roleadmin|viewedit|pageedit|page_groupedit|library|config|menu|eventlog|crashlog|tag|entities|site-structure|events|actions|models|diagram|registry|registry_editor|packs|tenant|search\/config|dysizz\/sante|dysizz-ui|dysizz-flow)(\/|$)/;
const RESERVE = (c) => ADMIN.test(c) || (/^\/plugins(\/|$)/.test(c) && !/^\/plugins\/user_configure\//.test(c)) || /^\/files\/?$/.test(c);

/* où aller après la connexion : l'adresse demandée si la personne peut l'ouvrir, sinon son accueil */
const apresConnexion = (vers, user) => {
  if (typeof vers !== "string" || !/^\/(?![/\\])/.test(vers)) return "/";
  const c = vers.split(/[?#]/)[0], r = role(user);
  if (r === 1) return vers;
  if (RESERVE(c)) return "/";
  const m = /^\/(page|view)\/([^/]+)/.exec(c);
  const cible = m && trouver(m[1], decoder(m[2]));
  return cible && +cible.min_role < r ? "/" : vers;
};

/* GET /dysizz/suite?vers=/page/… : le formulaire de connexion passe par ici (client/dz.js) */
const suite = (req, res) => {
  const vers = req.query && req.query.vers;
  if (!req.user || !req.user.id) return res.redirect("/auth/login" + (typeof vers === "string" ? "?dest=" + encodeURIComponent(vers) : ""));
  res.redirect(apresConnexion(vers, req.user));
};

module.exports = { pageDe, genre, apresConnexion, suite };
