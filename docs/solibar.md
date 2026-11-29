# Soli Bar : le Solitaire du comptoir

Cinquième jeu maison des tables tactiles, après les échecs, le blackjack,
Flappy Bar et Bar Invaders. C'est le Solitaire classique (Klondike), en pixel
art. Il se joue **seul, sur sa dalle**, au doigt, à la souris, au clavier ou au
joystick.

- Route : `/table/games/solibar` (plein écran, sans lobby)
- Code : `frontend/src/tables/games/solibar/`
- Catalogue : `docs/migration-059-solibar.sql`, jeu en **« staging uniquement »**
- Vignette : `frontend/public/games/solibar/cover.png` (1280x720, 16:9 comme
  les vignettes du lanceur), source `cover.svg`

## Le jeu

Le but est de monter les quatre couleurs de l'As au Roi sur les fondations,
en haut à droite. Dans les colonnes, on descend en alternant rouge et noir, et
seul un Roi peut aller sur une colonne vide.

| Fonction | Détail |
| --- | --- |
| Pioche | Une carte à la fois, sans option. |
| Pas d'annulation | Un coup joué est joué. |
| Ranger | Envoie d'un coup aux fondations tout ce qui peut y aller. **3 utilisations par partie**, le compteur est affiché sur le bouton. Exception : quand plus aucune carte n'est cachée et que la pioche est vide, la fin se range toute seule, gratuitement, parce qu'il n'y a plus rien à jouer. |
| Score | Barème du Solitaire de Windows (standard) : +5 défausse vers colonne, +10 vers fondation, +5 par carte retournée, −15 fondation vers colonne, −100 par recyclage de la pioche. Bonus de temps à la victoire : 700 000 / secondes, au-delà de 30 s. |
| Record | Meilleur total de la dalle, gardé localement (`localStorage`). Il n'y a pas de record du bar : le jeu n'a pas de serveur. |
| Garde-fous | « Quitter » et « Nouvelle donne » demandent un second appui si une partie est entamée. Après 5 min sans aucun geste, retour à la veille. |

## Contrôles

**Tactile / souris** : aucun coup automatique, c'est le joueur qui déplace.

- **Toucher une carte, puis sa destination** : la carte (ou la pile qu'elle
  entraîne) se soulève, encadrée d'ambre. On touche ensuite la colonne ou la
  fondation visée, sur une carte ou sur un emplacement vide. Toucher à nouveau
  la carte soulevée la repose. Toucher une autre carte qui n'est pas une
  destination possible la saisit à la place.
- **Glisser une carte** (ou une pile) jusqu'à sa destination. Un dépôt refusé
  la renvoie à sa place.
- **Toucher le talon** : piocher, ou recycler la défausse quand le talon est vide.

**Clavier / joystick de borne / manette**

Le mapping reprend celui des autres jeux : flèches, ZQSD et WASD comme Bar
Invaders, Espace pour l'action comme Flappy Bar. S'y ajoutent les touches que
MAME attribue par défaut aux boutons d'une borne, puisque c'est ce qu'envoie
un encodeur de borne. Le curseur et la légende des touches s'affichent dès la
première touche, et disparaissent au premier toucher de l'écran.

| Action | Clavier | Borne (MAME) | Manette |
| --- | --- | --- | --- |
| Déplacer le curseur | Flèches, ZQSD, WASD | Joystick | Croix, stick gauche (répétition si maintenu) |
| Prendre / poser | Entrée, Espace | Bouton 1 (Ctrl gauche) | A |
| Lâcher la sélection, puis Quitter (2 appuis) | Échap | Bouton 2 (Alt gauche) | B |
| Piocher | Tab, T | Bouton 4 (Maj gauche) | Y |
| Ranger (3 fois par partie) | F | | Select |
| Nouvelle donne (2 appuis si partie entamée) | N, R | Start J1 (1) | Start |

Au clavier non plus, pas de coup automatique : Entrée sur la carte qu'on tient
la repose.

## Choix techniques

**Style** : pixel art, sans néon. Les cartes sont dessinées par le `CardGlyph`
du blackjack, avec un thème propre (`art/soliTheme.tsx`) dérivé de son thème
« pixel » : faces crème, coins carrés, police Press Start 2P. Le dos porte le
logo du bar, un Invader en pixel art. Le tapis est un damier vert, les ombres
sont dures, sans halo ni flou. Les déplacements avancent par à-coups
(`steps()`), comme sur une console.

Le jeu suit les conventions des autres jeux maison : React + TypeScript sous
`frontend/src/tables/games/<jeu>/`, avec les dossiers `lib/`, `hooks/`,
`components/`, `pages/`, `audio/` et `art/`, une feuille `soli.css`, des textes
i18n `table.soli.*` / `table.webgame.soli.*` surchargeables depuis le
back-office, une page chargée à la demande (`lazy`), la pop-up de présentation
(`webGameGuides.ts`) et le passage en plein écran (`TableLayout.tsx`).

Il s'en écarte sur un point : **aucun backend**. Les quatre autres jeux sont
multijoueurs (sessions, WebSocket, `game_sessions`). Un Solitaire n'en a pas
besoin, donc rien de tout cela n'est créé : pas de route, pas de mode de
session, pas de table, pas de RLS.

**Légèreté** (mini-PC des tables, émulateurs) :

- Zéro nouvelle dépendance. Les cartes sont le dessin SVG du blackjack
  (`CardGlyph`), réutilisé avec le thème de Soli Bar. Les sons sont
  synthétisés en WebAudio (aucun fichier). Les confettis (carrés, façon
  pixels) viennent de `canvas-confetti`, déjà utilisé par Flappy Bar.
- Rendu **événementiel** : aucune boucle d'animation permanente. Les cartes se
  déplacent par transitions CSS sur `transform`, gérées par le GPU. Les cartes
  sont mémoïsées : un coup ne redessine que celles qui bougent. Le glisser
  déplace directement les nœuds DOM, sans aucun rendu React. La manette n'est
  interrogée que si une manette est branchée. Le chrono écrit son texte dans
  le DOM une fois par seconde.
- Plein écran adaptatif : la taille des cartes se calcule à partir de la place
  disponible (`soliLayout.ts`), en 16:9 comme en 4:3. Une colonne trop longue
  se resserre. Sous 1280 px de large, la barre du haut passe en icônes seules.
  Aucune barre de défilement.
- Mode réduit (`?perf=lite`, mini-PC faibles, `prefers-reduced-motion`) :
  pas de trajets animés, pas de retournement, pas de confettis.

## Tests effectués

1. **Règles** : `scripts/check-solibar.ts`, ajouté à `npm run lint`.
   - Donne : 52 cartes distinctes, bonne répartition, même graine = même donne.
   - Règles unitaires : fondations, colonnes, Roi sur colonne vide,
     retournement, barème, plancher à 0, pioche et recyclage, victoire, fin
     automatique.
   - Bot glouton sur 300 donnes : aucune carte perdue ni dupliquée, score
     jamais négatif, 24 victoires (le moteur va bien jusqu'au bout).
   - Curseur et cartes toujours dans l'écran en 1920x990, 1024x698 et 1280x920.
2. **Navigateur** (Chromium headless, Playwright), en 1920x1080 et 1024x768 :
   - une partie entière gagnée **par de vrais taps, carte puis destination**
     (graine 4, sans Ranger), puis fin automatique gratuite, écran de
     victoire, record enregistré, Rejouer ;
   - un toucher seul ne joue aucun coup : la carte se soulève, et un second
     toucher dessus la repose ;
   - Ranger : 3 utilisations, puis bouton désactivé (touche F comprise) ;
   - plus de bouton Pioche 3 ni Annuler, et la touche U ne fait rien ;
   - glisser refusé : la carte revient à sa place ;
   - clavier : prendre, Entrée à nouveau pour lâcher, piocher, Quitter à double
     appui ;
   - manette simulée (API Gamepad) : A, B, Y, répétition du stick ;
   - aucune erreur JavaScript, aucun défilement (`scrollWidth` = largeur de
     l'écran).
3. **Coût au repos**, partie en cours, 10 s sans toucher (CDP
   `Performance.getMetrics`) : **≈ 0,2 % de CPU**, soit un recalcul de style
   par seconde, celui du chrono.
4. **Poids** : environ 10 Ko de JS gzip et 2 Ko de CSS gzip, chargés
   seulement à l'ouverture du jeu ; vignette PNG de 8,5 Ko.
5. `npm run lint` (tsc back et front + contrôles des jeux) et `vite build` passent.

**Pas encore testé :** sur une vraie dalle, avec un vrai joystick de borne, et
la pop-up de présentation dans le lanceur. Elle demande le catalogue, donc la
migration 059 appliquée. À vérifier sur staging.

## Mise en service

1. Appliquer `docs/migration-059-solibar.sql` dans le SQL Editor Supabase. La
   migration 058 doit être appliquée avant.
2. Pousser `staging`. Le jeu apparaît alors **uniquement sur les tables de
   staging**, catégorie « Jeux entre tables ».
3. Une fois validé : pousser sur `main`, puis dans le back-office (fiche du
   jeu), décocher « staging uniquement » et cocher « actif ».

Pour la recette, quelques paramètres d'URL : `?seed=4` rejoue une donne
précise (elle se gagne sans Ranger) et `?perf=lite` force le mode réduit.
