# Écrans d'application sans code propre

## Présentation des applications (3.15)

Le réglage `application_ui` contient `{ "enabled": true, "pages": { ... } }`. Chaque page peut déclarer un titre, des `sections` (`title`, `sources`), un `layout` (`standard` ou `property`), `charts` et `inline_sources`. Les sources sont celles de ses blocs DZ Écran existants. Les blocs ajoutés ensuite restent visibles dans la première rubrique.

Sur ces pages seulement, le module applique les filtres regroupés, tableaux à défilement, pagination haute, rubriques clavier et panneaux givrés. Le clair/sombre suit le choix natif du visiteur (`DZ.setTheme`). Le menu, les formulaires, les actions métier, les sources et les droits restent natifs. Aucun panneau de comparaison ni bandeau de démonstration n’est ajouté.

Pour une migration depuis Run JS serveur, utiliser `Actions.dz_ui_application({ operation: "verifier", presentation })`, puis `operation: "activer"`. La vérification contrôle les pages et sources sans écriture ; l’activation garde les cinq dernières configurations. Relancer ne crée pas une seconde sauvegarde. `operation: "restaurer"` rétablit la dernière présentation sauvegardée. Ces opérations exigent le rôle administrateur.

Un écran (tableau de bord, liste, fiche, formulaire) se construit avec dysizz-ui seul. On n'écrit ni CSS ni JavaScript dans la page, et on n'utilise pas de vue d'édition native. Tout se règle dans le tenant.

## 1. Navigation (réglages du plugin → étape « Navigation »)

| Réglage | Effet |
|---|---|
| Forme du menu | `latéral` (colonne à gauche, sous-menus), `en haut`, ou `thème` (ne rien changer). Posé sur le thème any-bootstrap-theme. |
| Afficher le nom et le logo | Coupé : la marque disparaît du menu (en haut comme sur le côté). |
| Entrée « Accueil » | Coupée par défaut : l'entrée vers `/dysizz` est retirée du menu ; l'accueil reste à son adresse. |
| Entrées admin en ambre | Dans le menu de l'administrateur, les entrées et sections au rôle 1 sont en ambre. |

L'entrée active du menu est celle dont les paramètres correspondent à l'adresse. `/page/gestion?t=equipe` n'allume que « Équipe », même quand l'onglet change sans recharger.

Les sections et sous-menus se créent dans l'éditeur de menu de Saltcorn : un en-tête (*Header*) avec des entrées dessous. Chaque entrée a un rôle minimal, et `max_role` vaut 1.

## 2. Mise en page (classes)

```html
<div class="dz-ecran">
  <div class="dz-ecran-niveau">Page réservée à l'administrateur</div>   <!-- facultatif -->
  <a class="dz-ecran-retour" href="/page/liste">← Retour</a>
  <div class="dz-ecran-titre"><h1>Titre</h1></div>
  <p class="dz-ecran-intro">Une phrase qui dit à quoi sert l'écran.</p>
  <div class="dz-ecran-grille dz-ecran-chiffres">…chiffres clés…</div>
  <div class="dz-ecran-grille dz-ecran-principale"><div class="dz-ecran-col">…</div><div class="dz-ecran-col">…</div></div>
  <p class="dz-ecran-note">Remarque discrète.</p>
  <a class="dz-ecran-bt" href="…">Action</a> <a class="dz-ecran-bt sec" href="…">Autre</a>
</div>
```

Grilles :
- `dz-ecran-chiffres` : tuiles de 170 px ;
- `dz-ecran-tuiles` : 230 px ;
- `dz-ecran-principale` : 2/3 + 1/3 ;
- `dz-ecran-moities` : deux moitiés.

Sous 980 px, tout passe sur une colonne.

## 3. Chiffres, listes, filtres, onglets : bloc « tableau »

Il lit une source de données (`/dysizz-ui/sources`). Vues :
- `kpi`, `courbe`, `barres`, `anneau` ;
- `barres` : `max` lignes (12), puis `tout` (ex. `"origines"`) pour une ligne « + n autres » qui ouvre toutes les
  lignes dans une fenêtre en tableau (recherche, tri par en-tête, pages de 20) sans allonger la page ; `tout-colonnes`
  ajoute des colonnes à cette fenêtre ;
- `filtres` : `recherche: true` sur une liste de choix longue (recherche, 10 choix affichés au plus) ;
- `filtres` : à partir de cinq filtres, une partie est rangée sous « Tous les filtres » ; `premier: true` garde un filtre
  visible (quatre au plus) ;
- `liste` : groupée et repliable avec `grouper` / `replie` ;
- `grille` : `lien_si` dans la tuile (nom d'un champ) : la tuile ne s'ouvre que si ce champ est rempli ;
- `fiche`, `grille`, `titre`, `note` ;
- `filtres` : les filtres et les onglets `boutons` vivent dans l'adresse.

Un bloc n'apparaît que pour certains onglets avec `montrer`.

## 4. Formulaires : bloc « fiche »

```html
<div data-dz-widget="fiche" data-table="absence"
     data-champs='["personne","motif","debut","fin",{"section":"Qui reçoit à sa place"},"remplacant","remplacant_adresse"]'
     data-titres='{"remplacant":"Une personne de l&#39;équipe"}'
     data-aides='{"fin":"Vide = sans date de fin"}'
     data-valeurs='{"motif":"congés"}'
     data-apres="/page/gestion?t=absences" data-supprimer="true"></div>
```

- **Création ou modification** : avec `?id=12` dans l'adresse (ou `data-id`), la fiche modifie la ligne ; sans id, elle en crée une.
- **Valeurs de départ** : les paramètres d'adresse au nom d'un champ (`?personne=14`) préremplissent la création.
- **Listes** :
  - les clés vers une autre table deviennent une liste de noms (champ de résumé, condition `where` du champ respectée) ;
  - les champs à choix deviennent une liste, avec des libellés lisibles par `data-libelles='{"champ":{"valeur":"Libellé"}}'`.
- **Champs sous condition** : `data-si='{"jours":{"temps":"mi_temps"}}'`.
- **Champs cachés** :
  - `data-caches='["ticket"]'` envoie ces champs sans les montrer (valeur de départ ou de la ligne) ;
  - `data-utilisateur='["auteur"]'` les remplit avec l'utilisateur connecté.

  Le champ propriétaire de la table est toujours rempli ainsi.
- **Sécurité** : l'écriture passe par l'API de Saltcorn, donc le serveur vérifie tout, comme pour une vue native :
  - rôle de la table, propriétaire ;
  - champs `min_role_write` (affichés en lecture seule pour qui ne peut pas les écrire) ;
  - déclencheurs Validate, Insert, Update.

  La lecture (`GET /dysizz/fiche/:table`) ne renvoie que ce que l'utilisateur peut lire.

## 5. Modifier plusieurs lignes d'un coup : réglage `selection` du bloc « tableau »

```html
<div data-dz-widget="tableau" data-source="equipe-liste" data-vue="liste" data-grouper="agence_nom"
     data-selection='{"table":"equipe","champs":["groupe","temps","jours","assistante","actif"],
                      "libelles":{"temps":{"plein":"Temps plein","mi_temps":"Temps partiel"}}}'></div>
```

Cases à cocher, « sélectionner le groupe », « Sélectionner les N résultats » (tous les résultats des filtres), puis « Modifier la sélection » : on choisit un ou plusieurs champs et leur nouvelle valeur (ou « vider ») ; chaque ligne est écrite par l'API de Saltcorn (droits vérifiés, déclencheurs lancés).

## 6. Rattacher des lignes, cocher plusieurs personnes : `membres` et `multiples` du bloc « fiche »

- `data-membres='{"table":"equipe","champ":"groupe","titre":"Qui est dans ce groupe ?","libelle":"nom","grouper":"agence_nom"}'` : dans la fiche d'un groupe, on coche ses membres (les autres lignes de `equipe` dont `groupe` vaut ce groupe).
- `data-multiples='{"personnes":{"table":"equipe","libelle":"nom","grouper":"agence_nom","si":{"role":"negociateur"}}}'` : le champ texte `personnes` (numéros "3,7,9") devient une liste à cocher.

## 7. Éditeur de pages : blocs « DZ Écran »

Un bloc « tableau » ou « fiche » se pose dans l'éditeur de page comme une vraie vue Saltcorn, **sans HTML** :

1. Composant **View**, vue `dz_ecran`, **State : Fixed**.
2. Colonne de droite, « View state fields » : type de bloc, source, présentation, titre, colonnes (JSON)…
   Chaque attribut `data-…` des exemples ci-dessus est un champ (`data-titre-nouveau` → « Titre d'une nouvelle fiche ») ;
   les attributs rares vont dans « Autres réglages (JSON) », ex. `{"clic":"…","selection":"1"}`.
3. Enregistrer : la page publiée affiche le bloc ; dans l'éditeur, un aperçu dit ce qu'il montre.

Une seule vue `dz_ecran` sert à tous les blocs ; elle repose sur la table `dz_ecran_reglages`, **vide**, qui ne sert
qu'à déclarer les réglages (Saltcorn ne garde que les champs de la table de la vue). Ne pas la remplir ni la supprimer.
Le message « invalid relation » de l'éditeur est normal : le bloc n'a pas besoin de relation.

Pages anciennes :
- Page Santé → « Blocs de page modifiables dans l'éditeur » convertit les blocs HTML `<div data-dz-widget=…>` en blocs
  « DZ Écran » (mêmes réglages, même affichage). Un bloc HTML qui contient autre chose (texte, style) reste tel quel.
- Elle retire aussi les « Preset … » enregistrés par l'éditeur avant dysizz-ui 3.14 (ils remplaçaient les réglages par l'IP).
- `tools/html2layout.py` produit directement des blocs « DZ Écran » pour une page écrite en HTML.

## 8. Maintenance (réglages du plugin → étape « Maintenance »)

- Cocher « Site en maintenance » et enregistrer : tout le monde voit la page `maintenance` (vue « DZ Maintenance »),
  **sauf l'administrateur** (rôle 1), qui voit le site normal avec un bandeau rouge et un bouton « Couper la maintenance ».
- Titre, message et « Retour prévu » (heure de Paris, `2026-10-01 18:30`) : la page affiche un compte à rebours et se
  recharge toute seule quand la maintenance est coupée (vérifie toutes les 30 s).
- S'appuie sur le mode maintenance de Saltcorn (`maintenance_mode_enabled`, `maintenance_mode_page`) : pages, vues,
  API, fichiers, recherche et menu sont fermés aux non-admins. Les routes des plugins restent ouvertes, mais gardent
  leurs propres droits.
- La page `maintenance` et la vue `dz_maintenance` sont créées à la première activation ; on peut modifier la page dans
  l'éditeur (ajouter un logo, un texte).
- Saltcorn 1.6.2 n'envoie pas la page de maintenance sur une adresse `/view/…` (le navigateur attend sans fin) :
  la vue « DZ Maintenance » l'envoie elle-même (code 503).

## 9. Espace : ouvrir des écrans depuis un autre outil, limités à la personne

Un autre outil de la maison (tableau de pilotage…) ouvre des écrans de l'application à une personne qui n'a pas de compte Saltcorn. Elle voit
seulement ce qui la concerne : les lignes, mais aussi les choix des filtres, les totaux, les colonnes et les blocs. Rien ne lui dit qu'il existe
autre chose. Lecture seule.

**Parcours.** L'autre outil appelle `GET /dzf/liaison/entree` (dysizz-flow, jeton exigé) avec le périmètre (`tout=1`, ou `agences=1,2` et / ou
`negos=3`), le `profil` et le `nom`. Il reçoit une adresse valable une minute et y envoie le navigateur. La personne reçoit un accès d'une heure
(cookie signé, propre au tenant, limité à `/dysizz/espace`). Ensuite, la page repasse par `retour` avec `vers` (la page) et `q` (les filtres) :
l'autre outil redonne une adresse si la personne y est encore connectée, en ajoutant `&vers=…&q=…` tels quels.

**Réglage** (réglages du plugin → « Espace ouvert depuis un autre outil », JSON) :

| Clé | Rôle |
|---|---|
| `enabled`, `accueil`, `retour` | `true` pour ouvrir l'espace ; nom de la première page ; adresse complète de l'autre outil. |
| `menu` | Les onglets du haut : `[{ "page": "biens", "texte": "Portefeuille", "pour": ["agence"] }]`. Un seul onglet possible : pas de menu. |
| `libelles` | Noms à la place des codes, partagés par plusieurs blocs : un bloc les prend avec `"libelles": true`. |
| `tables` | Comment limiter chaque table lue : `par` (nom du périmètre → champ), `si` (condition toujours ajoutée), ou `via` + `champ` + `valeur` pour une table liée à une table déjà limitée. **Une table absente est refusée.** |
| `sources` | Comme les sources de données (§ 3), sans `enfants` ni `parents`. |
| `pages` | `titre`, `blocs` (réglages du bloc « tableau »), `sections` (onglets), `revenir` (lien vers une autre page), `exige` (`source`, `param` : la page d'une ligne ; hors périmètre, elle répond « Page introuvable » ; avec `seul` : sans numéro, la page s'ouvre sur l'unique ligne de la personne, ex. sa propre agence), `layout` (`standard`, ou `property` : photo à gauche, fiches à droite). |
| `pour` | Liste de profils, sur un bloc, une colonne, un filtre, un champ, une source, une page : les autres profils ne le reçoivent pas. |

Une page existe seulement si toutes les tables lues par ses sources savent se limiter au périmètre de la personne. Sinon : « Page introuvable »,
et pas d'onglet. Ex. une personne limitée à deux négociateurs n'a pas d'onglet « Agence » si la table des agences n'a pas de champ pour eux.

Deux réglages de source servent surtout ici, parce qu'ils sont recalculés dans le périmètre (ils marchent aussi au § 3) :

- `comptes`, sur une liste : `"comptes": { "nb_demandes": { "table": "demandes", "ref": "bien_id", "cle": "id" } }` ajoute à chaque ligne le nombre
  de lignes liées (`"fn": "sum", "champ": "prix"` pour une somme, `si` pour une condition). Aucune ligne liée : 0. Se trie comme un champ.
- filtre `existe` : `{ "mode": "existe", "champ": "id", "table": "demandes", "valeur": "bien_id" }` ; `?x=1` garde les lignes qui ont une ligne liée,
  `?x=0` celles qui n'en ont pas.

Exemple :

```json
{ "enabled": true, "accueil": "demandes", "retour": "https://pilotage.exemple.fr/demandes",
  "tables": { "demandes": { "par": { "agences": "agence_id", "negos": "nego_id" }, "si": { "envoye": true } } },
  "sources": { "demandes": { "table": "demandes", "type": "liste", "champs": ["id", "nom", { "champ": "nego_nom", "pour": ["agence"] }], "tri": "id" } },
  "pages": { "demandes": { "titre": "Demandes", "blocs": [ { "vue": "liste", "source": "demandes",
    "colonnes": [ { "champ": "nom", "titre": "Nom" }, { "champ": "nego_nom", "titre": "Négociateur", "pour": ["agence"] } ] } ] } } }
```

Il faut une clé de session réglée sur le serveur (`SALTCORN_SESSION_SECRET`) : sans elle, l'espace refuse de s'ouvrir. Essai : `node tests/espace.test.cjs`.
