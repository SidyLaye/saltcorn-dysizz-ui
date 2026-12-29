# Journal des versions

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions [SemVer](https://semver.org/lang/fr/).

## 3.17.0

### Ajouté
- Espace : des écrans ouverts depuis un autre outil de la maison, sans compte Saltcorn, limités à ce qui concerne la personne (`/dysizz/espace/…`, réglage « Espace ouvert depuis un autre outil »). La limite porte sur les lignes, les choix des filtres, les totaux, les colonnes et les blocs : rien n'indique qu'il existe autre chose. Lecture seule, accès d'une heure renouvelé par l'autre outil. Description : `docs/ECRANS.md` § 9.
- Espace : plusieurs onglets en haut de page selon le profil (`menu`), l'onglet ouvert est marqué, le nom de la personne est à part. Une page dont une source lit une table que le périmètre ne sait pas limiter n'existe pas pour cette personne, et son onglet non plus.
- Sources de type liste : `comptes`, le nombre ou la somme des lignes liées d'une autre table, triable.
- Filtre `existe` : les lignes qui ont, ou n'ont pas, de ligne liée dans une autre table.
- Vue `grille` : `lien_si`, une tuile cliquable seulement si un champ de la ligne le dit.
- Sources de données groupées : `"ordre": "cle"` range les groupes par nom (sans ce réglage : du plus grand au plus petit, comme avant).
- Filtres : réglage `premier: true` pour garder un filtre visible au lieu de le ranger sous « Tous les filtres ».

### Changé
- `limite` d'une source groupée : 3 000 au plus (avant : 500). Sans réglage, toujours 50.

### Corrigé
- Une liste de choix de plus de 200 noms était coupée à 200 : elle est complète.
- « Lignes » affichait 25 quand la page en montrait un autre nombre (40, par exemple).
- Le titre d'une colonne de nombres est aligné sur ses nombres.
- Un numéro illisible dans l'adresse (`?id=abc`) ne rend aucune ligne, au lieu d'une erreur.

Sans le réglage « espace », ces adresses répondent « introuvable » ; les corrections, elles, valent pour tous les écrans.

## 3.16.0

### Ajouté
- Présentation « application » : tous les écrans faits avec les blocs dysizz ont la même apparence, même sans réglage de page (la disposition d'origine est gardée). Mes réglages et Notifications suivent aussi, en français.
- Sources de données : `parents` accepte `liste: true` (« 3, 1 » devient les noms ; « n° X » si la fiche manque).
- Bloc « fiche » : réglages `requis` et `emails` (champs à remplir, adresses vérifiées avant l'envoi).
- Après la connexion, l'adresse demandée est gardée seulement si la personne peut l'ouvrir ; sinon, son accueil.

### Corrigé
- Un clic fait pendant l'actualisation d'un bloc n'est plus perdu.
- Après un enregistrement, les listes sont relues tout de suite, sans la réserve de quelques secondes.
- « Enregistrement… » s'affiche pendant l'envoi d'une fiche et un double clic n'envoie qu'une fois. « Annuler » marche aussi dans un onglet neuf.
- Le nombre de lignes d'une liste suit le filtre, même quand il ne reste qu'une ligne.
- L'aide « i » d'un chiffre n'applique plus son filtre. Seules les colonnes triables se cliquent.
- Une fenêtre s'ouvre devant le menu. Un bloc refusé n'est plus redemandé en boucle.
- Téléphones écrits en entier, jours travaillés en toutes lettres, valeurs rangées par nom affichées sans accolades.
- Les onglets d'une page ne bougent plus quand un onglet n'a pas de chiffres ; chaque filtre reste au-dessus de sa liste.
- Un texte long garde une colonne lisible au lieu d'étirer la ligne. Un prix reste sur une ligne.
- Téléphone : logo entier, bouton du menu visible (clair et sombre), montants dans leur carte, outils de tableau sur deux lignes, fiches plus courtes.
- Page réservée à l'administrateur : connexion si la session est finie, sinon une page avec un lien vers l'accueil, au lieu d'une ligne de texte seule.

## 3.15.9

### Ajouté
- Bloc « tableau », vue `barres` : réglage `tout` (ex. `"tout": "origines"`, ou `"canal/canaux"` pour le
  singulier et le pluriel). Au-delà de `max`, une dernière ligne « + 73 autres origines · [Tout voir ›] » dit combien
  il en reste et ce qu'elles pèsent ensemble (nombre et part). Elle ouvre une fenêtre avec toutes les lignes, en tableau
  comme les listes : recherche sans accent ni majuscule, tri en cliquant un en-tête (▲▼), pages de 20 avec le pied des
  listes (« ‹ Précédent 1 / 5 Suivant › »). Un clic sur une ligne fait ce que fait la barre (filtre la page ou ouvre
  son lien). La page garde sa hauteur ; la fenêtre suit les filtres de la page, période libre comprise. Échap,
  « Fermer » ou un clic à côté la ferment. Une part non nulle qui s'arrondirait à 0 s'écrit « < 1 % ».
- Réglage `tout-colonnes` (JSON `[{champ, titre, format, aide}]`) : colonnes en plus dans la fenêtre (ex. la qualité
  par origine), triables ; `aide` s'affiche au survol de l'en-tête. Une valeur vide va toujours en fin de tri.
- Filtres : réglage `recherche: true` sur une liste de choix (ex. l'origine, 88 choix et plus). Même allure qu'une liste
  déroulante ; au clic, un petit panneau avec une recherche et les 10 premiers choix, puis « + n autres : précisez la
  recherche ». Clavier : ↓ ↑, Entrée, Échap ; une lettre tapée sur le bouton commence la recherche. Le choix
  s'applique tout de suite.
  Sans ces réglages, rien ne change (barres coupées à `max`, 12 par défaut ; listes déroulantes).
  Test : `tests/widgets.test.mjs` (« barres « tout » »).

## 3.15.8

### Ajouté
- Source série : `groupe.par: "auto"` groupe par jour quand la période fait un mois ou moins (31 jours),
  par semaine au-delà ou sans période ; la réponse dit le pas choisi (`par`).
- Titre d'une courbe : `{par}` et `{dernier}` suivent le pas choisi par la source (« Demandes par jour
  (dernier jour en cours) »).

### Corrigé
- Fenêtre glissante (`j` : 7, 30, 90 jours, 12 mois) : la comparaison avec la période précédente marche aussi
  (même durée juste avant) ; avant, l'écart ▲▼ des chiffres clés n'apparaissait qu'avec des dates choisies. Une
  série sur une fenêtre glissante est complétée jour par jour sur toute la fenêtre (le premier jour est partiel).
  Tests : `tests/donnees.test.cjs`, `tests/widgets.test.mjs`.

## 3.15.7

### Corrigé
- Courbe d'un bloc « tableau » : chaque valeur est marquée d'un point quand il y en a 60 ou moins. Une période
  courte groupée par semaine n'a qu'une valeur, et la courbe semblait vide (une ligne d'un seul point ne se voit
  pas). Test : `tests/widgets.test.mjs` (« un point marqué pour une série d'une seule valeur »).
- Courbe dessinée dans un onglet caché (largeur nulle) : elle est redessinée à la vraie largeur du bloc quand
  l'onglet s'ouvre ou que le bloc change de taille, sans relire la source. Avant, elle restait déformée. Test :
  `tests/widgets.test.mjs` (« courbe redessinée à la largeur du bloc »).

## 3.15.6

### Ajouté
- Fiche : un champ Fichier de la table devient un choix de pièce jointe (10 Mo au plus ; images, PDF, bureautique,
  zip), envoyée à l'enregistrement par `POST /dysizz/fiche/:table/fichier/:champ`. Réservé à qui peut écrire dans
  la table, sans ouvrir l'envoi de fichiers de Saltcorn à tous ; fichier lisible par les administrateurs et son auteur.
  Le fichier déjà joint est montré avec un lien. Test : `tests/fiche-fichier.test.cjs`.

## 3.15.5

### Ajouté
- Courbe à plusieurs séries : légende sous le graphique (couleur, nom, total de la période).
- Réglage `couleurs` de la courbe : une couleur fixe par série, dans l'ordre des mesures (la couleur suit l'entité, pas son rang).

## 3.15.4

### Corrigé
- Présentation d'application, rubriques de graphiques : les cartes s'empilent en colonnes (maçonnerie CSS native) au lieu d'une grille à lignes égales ; une carte courte remonte sous la précédente, plus de grands vides. Une seule colonne quand la place manque.
- Barres : libellés sur deux lignes au lieu d'être coupés (texte complet au survol) ; barres cliquables atteignables au clavier (Tab, Entrée ou Espace) avec un contour de focus visible.
- Valeur vide affichée « Non renseigné » au lieu de « (vide) ».

## 3.15.3

### Corrigé
- Indicateurs : l'aide « i » n'est plus ajoutée une fois de plus à chaque actualisation automatique (un seul « i » par indicateur).
- Présentation d'application : un titre de section (ex. « Le parcours d'une demande ») reste au-dessus de ses chiffres, et une introduction placée après l'écran rejoint l'en-tête, au lieu de rester en bas de page.

## 3.15.2

### Corrigé
- Les menus déroulants restent devant les cartes et les bandeaux, y compris avec le verre translucide.
- Les formulaires mêlant des filtres et un sélecteur d'affichage conservent leur disposition compacte ; le sélecteur reste visible et les critères restent disponibles.
- Une activation déjà enregistrée recharge aussi les fichiers de présentation et diffuse la configuration aux autres processus, sans réécrire les pages ni créer une nouvelle sauvegarde.

## 3.15.1

### Corrigé
- Chargement du plugin dans Saltcorn : l’action de présentation respecte le contrat des plugins configurables. Le modèle « DZ Écran » reste disponible après rechargement.
- Le test de chargement vérifie désormais les contributions avec le même appel de configuration que Saltcorn.

## 3.15.0

### Ajouté
- Présentation d’application activable par tenant et par page : verre translucide vert, palettes claire et sombre, logo compact et menu natif conservé.
- Filtres regroupés sans perte de critères, tableaux avec en-têtes fixes et pagination en haut, densité et colonnes mémorisées, rubriques de fiches accessibles au clavier.
- Action `dz_ui_application` : vérification sans écriture, activation relançable et restauration des réglages précédents. Les pages, sources et droits ne sont pas réécrits.

### Corrigé
- Les contrôles de pagination affichent le nombre de lignes réellement demandé par le bloc natif.
- Construction du kit sous Windows : interpréteur Python et encodage UTF-8.

## 3.14.2

### Ajouté
- Éditeur de page : les blocs « tableau » et « fiche » s'affichent pour de vrai, avec les vraies données, sous une
  petite étiquette (type, source, onglet). Un bloc d'un autre onglet est montré aussi. Les clics sélectionnent le bloc.

### Corrigé
- Blocs « DZ Écran » convertis depuis le HTML : une apostrophe écrite `&#x27;` restait telle quelle (« aujourd&#x27;hui »).
  La conversion décode maintenant toutes les entités, et les blocs déjà convertis sont réparés à l'affichage.

## 3.14.1

### Corrigé
- Page de maintenance : le menu n'est plus visible pour les utilisateurs hors administrateur, quelle que soit l'adresse
  ouverte (`/`, `/page/…`, `/view/…`). La page `maintenance` est créée avec l'option « pas de menu ».

## 3.14.0

### Ajouté
- Vue **« DZ Écran »** (`dz_ecran`) : les blocs « tableau » et « fiche » se posent et se règlent dans l'éditeur de page
  (composant View, état fixe, réglages dans la colonne de droite), sans HTML. Rendu identique au `<div data-dz-widget>`.
- Page Santé, « Blocs de page modifiables dans l'éditeur » : convertit les blocs HTML des pages en blocs « DZ Écran »
  (aperçu, puis clic), et retire les « Preset … » enregistrés par l'éditeur.
- `tools/html2layout.py` : un widget vide devient un bloc « DZ Écran ».
- **Mode maintenance** (réglages → étape « Maintenance ») : page `maintenance` pour tous sauf l'administrateur, titre,
  message, heure de retour avec compte à rebours, rechargement automatique à la fin ; bandeau de l'administrateur avec
  bouton « Couper la maintenance ». Routes `GET /dysizz/maintenance/etat` et `POST /dysizz/maintenance` (admin).

### Corrigé
- Saltcorn 1.6.2 : pendant la maintenance, une adresse `/view/…` ne répondait jamais ; la page de maintenance est envoyée (503).
- Éditeur de page : l'aperçu d'un bloc dit où le régler (vue « DZ Écran » ou page Santé pour un bloc HTML).

## 3.13.1

- Contrôle visuel (`tools/preview.mjs`) : une iframe vers un site externe (vidéo, carte) n'est plus jamais chargée (règle CSP de la page de contrôle, et page vide pour toute requête de document externe) ; les scripts de YouTube ne remontent plus comme erreurs du bloc (« Site · vidéo » échouait selon le réseau de la CI).
- Listes (bloc « tableau ») : format de colonne `oui_non` (booléen affiché « oui » ou « non », vide = non).

## 3.13.0

### Ajouté
- Bloc « tableau », **sélection multiple** (réglage `selection`) :
  - cases à cocher, « tout cocher » sur la page, « sélectionner le groupe » (liste groupée), « Sélectionner les N résultats » (tous les résultats des filtres) ;
  - puis « Modifier la sélection » : un ou plusieurs changements (n'importe quel champ autorisé, valeurs lisibles, ou vider), appliqués ligne par ligne par l'API Saltcorn, avec le décompte et les refus.
  - La barre survit aux actualisations.
- Bloc « fiche » :
  - `membres` : choisir les lignes d'une autre table rattachées à la fiche (ex. les personnes d'un groupe), avec cases à cocher, recherche et « tout cocher » par agence ;
  - `multiples` : un champ qui garde une liste de numéros devient une liste à cocher.
- Route `GET /dysizz/fiche/:table/lignes` : id et champs demandés seulement, lignes lisibles par l'utilisateur, 1000 au plus.
- Éditeur de pages : chaque bloc dit ce qu'il montre (« Tableau · liste — « Demandes » · source leads-liste · onglet(s) … »), aussi pour les blocs ajoutés ou modifiés après l'ouverture de l'éditeur.
- Navigation : les entrées « Admin Page » du menu (Tables, Vues, Pages…) sont aussi colorées en ambre pour l'administrateur.

## 3.12.0

### Ajouté
- **Bloc « fiche »** : formulaire relié à une table, à la place des vues d'édition natives de Saltcorn.
  - Il affiche les libellés en français, avec des listes déroulantes à noms lisibles : les clés vers une autre table et les listes de choix, avec `libelles`.
  - Il gère les sections, les aides, les champs obligatoires et les champs montrés sous condition (`si`).
  - Les champs protégés sont en lecture seule ; les champs peuvent aussi être cachés (`caches`) ou remplis avec l'utilisateur (`utilisateur`).
  - Il sait créer, modifier et supprimer, avec une adresse de retour après enregistrement.
  - L'écriture passe par l'API de Saltcorn : droits, propriétaire, champs `min_role_write` et déclencheurs Validate / Insert / Update restent vérifiés par le serveur.
  - Route de lecture : `GET /dysizz/fiche/:table`. Elle ne renvoie que les lignes et les listes que l'utilisateur peut lire.
- **Navigation** (réglages du plugin, nouvelle étape) :
  - forme du menu (latéral / en haut / laisser le thème) ;
  - nom et logo du site affichés ou non ;
  - entrée « Accueil » (coupée par défaut, retirée du menu si elle y est) ;
  - entrées réservées à l'administrateur en ambre.
  Tout est appliqué dès l'enregistrement, dans le tenant.
- Menu : l'entrée active est celle dont les paramètres correspondent à l'adresse (`/page/gestion?t=equipe`), y compris quand un onglet ou un filtre change l'adresse sans recharger la page.
- Mise en page d'application sans CSS propre à la page : `dz-ecran`, `dz-ecran-titre`, `dz-ecran-intro`, `dz-ecran-grille` (+ `dz-ecran-chiffres`, `dz-ecran-tuiles`, `dz-ecran-principale`, `dz-ecran-moities`), `dz-ecran-col`, `dz-ecran-note`, `dz-ecran-bt`, `dz-ecran-retour`, `dz-ecran-niveau`.

### Corrigé
- Barre de filtres : l'onglet ou le choix affiché suit l'adresse. Avant, en cliquant « Équipe », l'ancien onglet restait en surbrillance ; un filtre posé ailleurs (clic sur un chiffre, retour arrière) n'était pas reflété.

### Changé
- L'entrée « Accueil » n'est plus ajoutée d'office au menu. Elle se règle dans Navigation (réglage `dysizz_menu_accueil` abandonné).

## 3.11.0

### Ajouté
- Bloc « tableau », listes regroupées : `grouper` (une colonne, ex. l'agence) affiche un en-tête par groupe avec son nombre de lignes ; un clic replie ou déplie le groupe, « Tout ouvrir / Tout fermer » pour survoler. `replie` : les groupes arrivent fermés, sauf un petit résultat (recherche, filtre) qui reste ouvert. `sans-groupe` : libellé des lignes sans valeur.
- Filtres : un choix peut en exclure d'autres (`exclut`, ex. la période « 90 jours » et les dates libres). Poser une date retire le raccourci, même par défaut ; la liste affiche alors `libre` (ex. « — dates choisies — »). Choisir « Tous » sur un filtre qui a une valeur par défaut garde ce choix.
- Bloc note : plusieurs boutons (`boutons`, `[["/view/x", "Ajouter"], ["/page/y", "Autre", "sec"]]`), liens internes seulement.
- Sources : dates relatives `@+7j` / `@-30j` (minuit local, dans N jours ou il y a N jours), en plus de `@maintenant` et `@aujourdhui`.

### Corrigé
- Une colonne au titre vide (`"titre": ""`) n'affiche plus le nom du champ ; dans une fiche, une ligne sans titre (un bouton) prend toute la largeur au lieu de déborder.
- Contrôle visuel (`tools/preview.mjs`) : les vidéos sont masquées dans la comparaison bloc natif / bloc du builder ; selon la vitesse de la machine, la première image était chargée dans une photo et pas dans l'autre (« Site · vidéo » échouait parfois en CI).

## 3.10.0

### Ajouté — refaire une interface existante sans code propre
- Sources : filtres `min` / `max` (aussi sur une colonne texte qui contient un nombre, ex. « 85 m² »), `commence` (référence qui commence par…), `choix` (valeur de l'adresse → condition déclarée, ex. `?bien=0` → « sans bien »), période glissante `?j=7` et noms de paramètres réglables. Valeurs liées (`enfants`) reliées par une autre colonne que `id` (`cle`).
- Bloc « tableau » :
  - chiffre clé en pourcentage d'un autre (`sur`), cliquable pour filtrer (`clic`), en alerte (`alerte`) ;
  - cellules riches : plusieurs lignes par cellule (`lignes`), pastilles conditionnelles (`badges`), liens modèles `{champ}`, formats `age` et `jour` ;
  - listes : lignes à surveiller (`attention`), message vide, total ; vue **grille** (tuiles) et bascule grille/tableau ;
  - **document** : lecture d'un e-mail d'origine dans une fenêtre isolée (aucun script exécuté) ;
  - filtres nombre, boutons, étiquettes des filtres actifs avec « Tout effacer » ;
  - bloc masqué quand le rôle n'a pas le droit (`masquer-refus`).
- Bloc « tableau » : `niveau="admin"` affiche le bloc avec la couleur et l'étiquette « Administrateur » (on voit d'un coup d'œil ce que le siège ne voit pas).
- Menu : l'entrée « Accueil » (vers /dysizz) n'est ajoutée qu'une fois ; si l'admin la retire, elle ne revient plus au redémarrage.
- Actualisation automatique sans clignotement : rien n'est redessiné si les données n'ont pas changé ; relecture au retour sur l'onglet.
- Sources, suite : filtre `lien` (valeur lue dans une autre table, ex. l'e-mail d'origine d'une demande), `sauf` (exclure une ligne), option par défaut d'un `choix` (ex. doublons repliés sauf `?tout=1`), mesure `taux` (part des lignes qui remplissent une condition, en %), conditions `ou`. Un identifiant illisible donne « aucun résultat », jamais une erreur.
- Bloc « tableau », suite : vue `titre` (en-tête de fiche), vue `note` (texte et bouton), `montrer` (bloc affiché pour un onglet `?t=…`), lien lu dans une colonne (`@champ`, adresses du site seulement), listes de filtres étiquetées depuis une source, âge en pastille colorée, formats `heure`, `ms`, `brut`, textes longs coupés (`court`), colonnes sans retour à la ligne (`nowrap`), modèles qui retirent les morceaux vides (« Maison · 4 pièces » sans « · m² »).

## 3.9.0

### Ajouté — tableaux de bord calculés par la base
- **Sources de données** (`/dysizz-ui/sources`, table `dz_sources` du tenant) : chiffres (`agregat`, avec comparaison à la période précédente), courbes (`serie` par heure, jour, semaine, mois, année, jours vides à 0, au fuseau du site) et listes paginées et triables (`liste`, avec valeurs de tables liées). Lecture en JSON : `GET /dysizz/donnees/<nom>`.
- Filtres déclarés dans la source et seuls acceptés : égalité (une ou plusieurs valeurs), période (`aujourdhui`, `7j`, `30j`, `90j`, `12m` ou `du`/`au`), vide, recherche (y compris dans les tables liées).
- Listes : valeurs de la ligne parente (`parents`, ex. le nom de l'assistante d'une personne). Conditions à dates relatives `@maintenant` / `@aujourdhui` (congés en cours, tickets en retard), « commence par », « contient », « vide ».
- **Bloc « tableau »** (`data-dz-widget="tableau"`) : chiffre clé, courbe, barres, anneau, liste, fiche (une ligne en libellé → valeur), boutons d'action dans les listes, paramètres tirés de l'adresse (`params="ticket={id}"`), et barre de filtres partagée. Les filtres vivent dans l'adresse : un lien filtré se partage, Retour fonctionne, et changer un filtre ne relit que les blocs, sans recharger la page. Clic sur une barre = filtre. Lisible sur téléphone.

### Sécurité
- Seul un administrateur crée une source ; chaque nom de champ est vérifié contre la table, toutes les valeurs de l'adresse passent en paramètres SQL.
- Lecteur : rôle suffisant pour la source et pour chaque table lue (propriété des lignes respectée).
- Requête en lecture seule sur une connexion dédiée, arrêtée au bout de 5 s ; cache court par tenant et par rôle.

### Tests
- `tests/donnees.test.cjs` contre un vrai PostgreSQL (résultats, fuseau horaire, injections, droits, lecture seule, cache), ajouté à la CI avec un service PostgreSQL 16.
- Bloc « tableau » utilisé comme un humain dans `tests/widgets.test.mjs`.

## 3.8.0

### Ajouté — des briques pour construire des outils (famille Interactif)
- **Parcours** : éditeur visuel de processus (étapes, conditions oui/non, validations, fin, ou palette sur mesure) ; panneau de réglages, souris, doigt, clavier, zoom, contrôle du schéma, lecture seule avec étapes passées et en cours. Exécuté pour de vrai par le bloc dysizz-flow « Exécuter un parcours » (2.4.2).
- **Formulaire** : constructeur (11 types de questions, aperçu en direct) et remplissage (obligatoires et formats vérifiés en direct, envoi bloqué tant qu'il reste une erreur).
- **Règles** : conditions « si … et/ou … » par menus, relues en français, expression prête pour les parcours (chaque valeur saisie reste du texte, jamais du code).
- **Document** : éditeur par blocs façon Notion, menu « / », clavier complet, HTML nettoyé.
- **Planning** : semaine en glisser-déposer, clavier, un jour à la fois sur téléphone.
- Chacune : affichages de champ (saisie et lecture) et bloc de démonstration.

### Ajouté — design
- **8 nouveaux univers** : Néon, Pastel, Institution, Rétro, Nature, Suisse, Océan, Sahel (clair et sombre, polices dédiées), soit 14 identités.
- Matière **« doux »** (grands arrondis, ombres diffuses).
- Polices : Unbounded, Nunito, IBM Plex Sans, Rubik, Lora, Syne.

### Corrigé / UX
- Variables CSS passées en style aux widgets jamais appliquées (couleurs par type restées bleues).
- « null » affiché sous les questions sans aide.
- Boutons clés qui perdaient leur libellé sur téléphone.
- Cibles tactiles d'au moins 44 px au doigt (boutons du kit et des widgets).

### Tests
- `tests/widgets.test.mjs` : chaque brique utilisée comme un humain dans Chromium (clics, glisser, clavier, mobile), dans `npm test` et la CI.

## 3.7.0

### Ajouté
- **Page Santé et sécurité** (`/dysizz/sante`, tuile sur `/dysizz`) : 16 vérifications en feux tricolores, expliquées en mots simples — double authentification, inscriptions, mots de passe, sauvegardes (automatiques, hors serveur, chiffrées), e-mail chiffré, données et actions ouvertes au public, pages ou vues en double, **test réel des transactions** (avec la cause probable si elles ne marchent pas), clé du coffre, cookies sécurisés derrière le proxy, CORS, en-têtes HTTP, plugins GitHub pour les tenants, versions. Chaque correction montre d'abord ce qui va changer (rien n'est écrit), puis s'applique en un clic. Réservée aux admins ; les réglages du serveur n'apparaissent que dans le tenant racine.
- `docs/DEMARRAGE.md` : mettre une instance en sécurité pas à pas (secrets, Dokploy en HTTPS, sauvegardes hors serveur, mises à jour, tenants confiés à des tiers).

### Corrigé
- **Texte qui s'écrit, bouton Copier, effet 3D** : le marqueur « déjà initialisé » écrasait leur réglage (même attribut). Le texte ne s'animait jamais et les blocs du builder affichaient « mot 1 | mot 2 | mot 3 » en entier (hero 400 px trop haut) ; Copier copiait « 1 » ou ne réagissait pas ; la 3D tombait à 1°. Test navigateur ajouté (`tests/dz-client.test.mjs`).
- **Débordement horizontal sur mobile** causé par les textes réservés aux lecteurs d'écran (`.visually-hidden`) placés dans une zone qui défile : ils sont ancrés à leur bloc conteneur. Premier cas trouvé : « App · table d'administration ».
- Page d'accueil `dysizz-accueil` : plus de doublon sur double clic (existence vérifiée en base).

### Contrôle qualité
- Le contrôle visuel rend enfin la variante mobile **à 390 px** (tout était rendu en 1280 px, le débordement mobile n'était jamais détecté), démarre les widgets interactifs, reconnaît les blocs flottants, nomme l'élément qui déborde, et **fait échouer la CI** sur un vrai défaut (débordement, erreur JS, bloc invisible, écart ≥ 2 %).
- CI : fichier de workflow valide (elle ne démarrait jamais) ; `npm test` lance la vraie suite.

## 3.6.2

- Vidéos YouTube : fin de l'erreur 153. Saltcorn envoie « Referrer-Policy: same-origin », donc YouTube ne recevait pas l'adresse du site. Chaque lecteur YouTube de la page (y compris dans les anciennes vues et les fenêtres) reçoit sa propre règle et le paramètre origin, puis se recharge une fois.

## 3.6.1

- Mails en texte arrivés « à plat » (retours à la ligne perdus) : les lignes de citation et « Le … a écrit : » sont reconstituées, l'historique est replié.

## 3.6.0

- **Blocs interactifs** (famille « Interactif ») chargés seulement là où ils servent : visionneuse et **modeleur 3D** (three.js : formes, déplacer/tourner/taille, couleurs, import GLB/STL/OBJ, export GLB/STL, annuler), **mini-moteur de jeux** avec serpent, casse-briques, 2048, mémoire, morpion, coureur, quiz et jeu à coder soi-même, **carte** (Leaflet/OpenStreetMap, points d'une table, choisir une position), **tableur** (formules en français, copier-coller Excel, CSV), **tableau blanc**, **signature**, **chat IA** (intégré ou en bulle), **portefeuille crypto** (connexion, signature, paiement), **planning Gantt**, **scanner** QR / code-barres et photo.
- Nouveaux champs (fieldviews) : signature, position sur carte, tableur, tableau blanc, modeleur / visionneuse 3D, scanner, photo, image.

## 3.5.0

- Nouvelle vue **DZ Disponibilité** : page de statut, une barre par jour et par service, % de disponibilité (calcul fait par Postgres).
- Mails : historique des réponses replié (texte et HTML Gmail / Outlook / Apple), bouton pour le déplier.
- Images d'articles avec vignette de couleur quand il n'y en a pas, logos d'entreprise sur les offres, lien « Ouvrir sur YouTube » sous le lecteur.

## 3.4.0

- **Accueil façon Windows 8** sur `/dysizz` : une tuile par appli (Me et ses modules), outil Dysizz (kit UI, workflows) et page d'administration Saltcorn, avec des infos en direct (mails non lus, workflows en erreur…), recherche au clavier, clair / sombre. Ajouté en tête du menu Saltcorn ; bouton « Ouvrir ici à la connexion ». Les autres plugins ajoutent leurs tuiles avec l'export `dysizz_hub`.
- Affichage de champ **dz_mail** : corps d'e-mail HTML dans un cadre isolé (aucun script, images distantes bloquées jusqu'au clic, liens dans un nouvel onglet), ou texte lisible (retours à la ligne, liens, citations).
- Bandeau « à régler » pour les solutions, graphique plus lisible sur téléphone.

## 3.3.0

- 4 nouvelles vues : **DZ Graphique** (courbe, aire, barres dans le temps, regroupement fait par Postgres, plusieurs séries), **DZ Calendrier** (mois en grille, ajout et modification en fenêtre), **DZ Journal** (fil d'événements filtrable), **DZ Statut** (état des services). Voir docs/VUES.md.
- Elles vont de pair avec dysizz-flow 2.0 : métriques (`dzf_mesures`), journal (`dzf_journal`), surveillance de sites.

## 3.2.0

- 4 vues de données, disponibles dans tous les tenants : **DZ Indicateurs** (chiffres clés), **DZ Tableau** (kanban glisser-déposer), **DZ Répartition** (barres avec objectif), **DZ À venir** (frise des prochains jours). Voir docs/VUES.md.
- Styles « vues de données et coquille d'application » (préfixe `dzv-`) : menu latéral, barre du bas mobile, panneaux, cartes, listes, lecteur de mail, articles, vidéos, formulaires. Utilisés par les solutions construites avec le kit.
- Script : puces de filtre actives, glisser-déposer du kanban, salutation du jour.

## 3.1.0

- Une page de démo par famille (`dz-famille-<famille>`, 17 pages) : tous les blocs de la famille, avec leur nom, modifiables et copiables dans l'éditeur de pages. Navigation entre familles en haut de chaque page.
- Le catalogue (`dz-catalogue`) ouvre ces pages ; la galerie admin reste accessible (`/dysizz-ui/galerie?f=all`).
- Les éléments fixes (barres, tiroirs, boutons flottants) sont montrés dans un cadre pour ne pas recouvrir la page.

## 3.0.1 — 2026-09-24

### Corrigé
- La page `dz-catalogue` liste maintenant les 17 familles et les 390 blocs (elle ne montrait que les blocs de la v2).
- Galerie : option « Tout » (`/dysizz-ui/galerie?f=all`) ; les éléments fixes (menu, bandeau cookies, palette, tiroirs) sont montrés dans un cadre au lieu de disparaître.
- Cartes cliquables : plus de texte souligné.

## 3.0.0 — 2026-09-24

### Ajouté
- **390 blocs en 17 familles** à noms génériques (Site, App, Projet, Support, Mail, Commerce, Finance, Données, Agenda, Social, Contenu, Média, Compte, Équipe, Mobile, Outil, Insolite), installables famille par famille sur `/dysizz-ui`.
- **Blocs modifiables sans code** : chaque bloc est converti à la construction en éléments natifs du builder (conteneurs, textes, liens, images) ; seuls les morceaux techniques (SVG, champs, tableaux) restent en code.
- **Classes « sans code »** pour tous les comportements (`dz-counter`, `dz-typewriter`, `dz-reveal-zoom`, `dz-open-<id>`…), utilisables depuis le champ « classe » du builder.
- **Atelier de blocs visuel** : clic pour sélectionner, texte, lien, image, icône, classes (autocomplétion), couleurs, marges, animation, palette d'éléments, annuler / rétablir, aperçu bureau / mobile / clair / sombre, mode code.
- **Page Classes** : le CSS derrière chaque classe du kit avec aperçu, recherche, et **classes perso** (éditeur visuel ou code) stockées dans une table Saltcorn `dz_classes`, compilées dans la config du plugin.
- **Transitions entre sections** (12), **défilement doux** (Lenis), **sections aimantées**, **fond qui change de couleur**, **bords de sections** (vague, pente, courbe…), réglables par tenant, par page et par section. Page d'essai `/dysizz-ui/transitions`.
- Galerie par famille `/dysizz-ui/galerie`.
- Compose de production : nœuds multiples, cache HTTP nginx, Redis (limites de débit partagées).
- Tests (convertisseur, chargement du plugin, contrôle visuel de tous les blocs) et CI GitHub Actions.

### Modifié
- **Défilement** : parallaxe, texte mot à mot, défilement horizontal et barre de progression animés par le navigateur (`animation-timeline`) ; plus aucune écriture de style pendant le défilement (temps de rendu divisé par ~3).
- CSS du cœur seul chargé partout (17 Ko compressé) ; chaque famille a son fichier, chargé seulement si elle est activée ; le CSS du builder n'est chargé que dans l'éditeur.
- Parité builder générée automatiquement pour toutes les classes de mise en page.
- Code source découpé en modules (`src/`, `styles/`, `client/`), construit par esbuild en un seul `index.js`.
- Onglets `dz-tabs` utilisables sans attributs `data-tab`.

### Sécurité
- Les fichiers du kit ne posent plus de cookie de session (cache partagé possible).

## 2.2.0
- Atelier de blocs (HTML/CSS/JS), export / import. Premier guide de production.

## 2.1.0
- Chargement rapide : apparitions en CSS, suppression de `:has()`, fichiers pré-compressés.

## 2.0.0
- 6 univers, 72 blocs, habillage des vues natives.
