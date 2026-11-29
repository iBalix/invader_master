# Snake & Shots — le serpent du comptoir

Jeu maison des tables tactiles, à côté des échecs, du blackjack, de
Flappy Bar et de Bar Invaders. C'est un **Snake** d'arcade classique habillé
aux couleurs du bar : le serpent boit des **pintes** pour grandir, croque des
**citrons** pour maigrir et attrape des **shots** qui lancent l'**happy hour**
(points doublés).

**Tactile uniquement** : ni clavier ni manette, comme Bar Mined. Une croix
directionnelle façon Bar Invaders, et un **classement du bar** commun à
toutes les tables, au pseudo.

![Choix du mode](screenshots/snakeshots-lobby.jpg)
![Fin de partie classée, colonne de côté et croix directionnelle](screenshots/snakeshots-partie.jpg)

## En bref

| | |
|---|---|
| URL | `/table/games/snakeshots` (choix du mode), `/table/games/snakeshots/<comptoir\|sansfond>` (partie) |
| Joueurs | 1, sur sa dalle ; un **classement du bar** commun à toutes les tables |
| Commandes | tactile uniquement |
| Serveur | le jeu tourne dans le navigateur de la dalle ; le backend signe la graine de chaque partie et rejoue la partie pour la classer (`/public/snakeshots`) |
| Records | classement du bar par mode (`game_records`, modes `snakeshots-comptoir` et `snakeshots-sansfond`), un pseudo = sa meilleure partie |
| Jaquette | `frontend/public/games/snakeshots/cover.jpg` (1280×720, 16:9 comme les cartes du catalogue) ; source vectorielle `cover.svg` à côté, rendue par `scripts/render-cover.cjs` |
| Catalogue | `docs/migration-062-snake-shots.sql` (jeu « staging uniquement » au départ) |

## Règles

Grille fixe de **28 × 16 cases** (pour que les scores restent comparables
d'une dalle à l'autre), serpent de 4 anneaux au départ.

| Consommable | Effet | Apparition |
|---|---|---|
| **Pinte** | +10 pts, +1 anneau, le serpent accélère | toujours une sur le plateau |
| **Citron** | +30 pts, −2 anneaux (jamais sous 3) | tous les 4 verres, reste 7 s |
| **Shot** | +50 pts, **happy hour** : tous les points ×2 pendant 8 s | tous les 7 verres, reste 5 s |

- **Accélération progressive** : 140 ms par case au départ (≈ 7 cases/s),
  3 ms de moins par pinte, plafonné à 65 ms (≈ 15 cases/s) au 25e verre. Le
  niveau de vitesse est affiché à côté du score.
- Citron et shot **clignotent** pendant leur dernière seconde et demie.
- Fin de partie (« Dernière tournée ! ») : le serpent se mord, ou touche un
  bord en mode Comptoir. Suivre sa propre queue au plus près est permis.

| Mode | Bords |
|---|---|
| **Comptoir** | mortels (Snake classique) |
| **Sans fond** | on ressort du côté opposé |

## Gestes

| Geste | Action |
|---|---|
| **Croix directionnelle** (colonne à côté du plateau) | tourner ; on peut faire glisser le doigt d'une flèche à l'autre sans le relever |
| **Glisser** sur le plateau | tourner aussi (en complément) |
| Flèche ou glissé au départ | lancer la partie |
| Bouton **Pause** du bandeau | pause ; toucher le plateau reprend |
| Bouton **Croix à gauche / à droite** | change le côté de la croix (gardé par la dalle) |
| Boutons du bandeau / du panneau de fin | rejouer, modes, son |

La croix reprend le toucher du pavé de Bar Invaders : grosses touches néon,
flèches en pixels, appui pris au contact du doigt. C'est le **quart** sous le
doigt (haut / bas / gauche / droite autour du centre) qui décide, pas la
touche exacte : on joue sans regarder ses mains. Le petit rond central est
une zone morte. La croix est à droite par défaut (`snakeshots:padSide` dans
le localStorage pour la mettre à gauche).

Les boutons de la partie (Pause, Rejouer, Modes, son) réagissent à
l'**appui** du doigt, pas au « clic » : juste après un glissé, Chrome avale
le clic d'un toucher rapide, et le joueur qui glisse puis appuie aussitôt
sur Pause serait ignoré (constaté en test). En pause, toucher n'importe où
hors des boutons du panneau reprend la partie.

Aucun écouteur clavier ni sondage de manette. Sur un poste de
développement, la souris fait les mêmes gestes.

**File des directions** : 2 virages au plus sont mis en attente entre deux
pas. Un virage qui ferait faire demi-tour (ou qui répète le précédent) est
refusé : deux appuis rapides « haut puis gauche » en allant à droite
enchaînent les deux virages au lieu de faire mordre le serpent.

La pause se déclenche seule si l'onglet est masqué ou si la fenêtre perd le
focus. Le panneau de fin ignore les touchers pendant 0,6 s (pas de « Rejouer »
involontaire).

## Écran de partie

Bandeau en haut : retour aux modes, mode, pseudo, puis côté de la croix,
pause, rejouer, son. Le nom du jeu est au-dessus du plateau. La colonne de
côté est **alignée sur le plateau** (même haut, même bas) : score et
vitesse, record du bar et record du joueur (avec son rang), légende des
consommables (remplacée par la jauge pendant l'happy hour), et la croix en
bas.

## Pseudo et classement du bar

- **Pseudo** : demandé au début de **chaque partie** (fenêtre « Ton
  pseudo » sur la page de partie, clavier tactile système, 2 à 16
  caractères), y compris après « Rejouer ». Il est prérempli avec le dernier
  pseudo de la dalle : un seul toucher sur « C'est parti » pour enchaîner,
  ou on le change quand le joueur change. La croix X ramène aux modes. Même
  mémoire que les échecs, le blackjack et Flappy Bar (`invaderChessPseudo`).
  La fenêtre disparaît d'un coup à la validation (pas de fondu), pour que le
  premier toucher sur la croix soit bien pris. Un pseudo n'est pas un compte : c'est assumé, comme pour les
  autres jeux.
- **Lobby** : à droite, les records du bar (8 premiers : rang, pseudo,
  score, date), un onglet par mode ; la ligne du dernier pseudo de la dalle
  est entourée de cyan. Chaque carte de mode affiche le record du bar. Mise à jour en direct
  (topic temps réel `snakeshots/<mode>:records`, sondage de secours 15 s).
- **Fin de partie** : « Nouveau record du bar ! », « Nouveau record perso ·
  3e du bar » ou « Ton record : … · 5e du bar ». Sans réseau,
  la partie se joue quand même, hors classement, et le panneau le dit.

**Anti-triche** (même principe que Soli Bar) :

1. Au chargement de la partie, la dalle demande une graine au serveur
   (`POST /public/snakeshots/deal { mode }`). La graine fixe tout le hasard
   de la partie (placement des pintes, citrons, shots) ; le serveur la signe
   (HMAC avec le mode, clé dérivée de `SUPABASE_SERVICE_ROLE_KEY`), valable
   6 h. La graine de la partie suivante est demandée d'avance.
2. Pendant la partie, la dalle note chaque virage accepté (`pas × 4 +
   direction`).
3. À la fin, elle envoie graine, signature, journal et pseudo
   (`POST /public/snakeshots/records`). Le serveur **rejoue la partie** avec
   la même copie du moteur et recompte le score lui-même : le score annoncé
   par la dalle n'est jamais cru. Un journal incohérent (virage refusé par
   les règles, virage après la fin…) est rejeté, et une signature ne sert
   qu'une fois.

Le moteur existe donc en **deux copies identiques**
(`frontend/src/tables/games/snakeshots/lib/snakeEngine.ts` et
`backend/src/games/snakeshots/snakeEngine.ts`), vérifiées par
`scripts/check-flap-sim.js` dans `npm run lint` : modifier l'une, c'est
recopier l'autre.

Limite connue : un joueur très motivé pourrait calculer hors ligne une
partie parfaite sur sa graine et l'envoyer ; c'est le même compromis que
Soli Bar et Flappy Bar.

## Choix techniques (ultra-léger)

- **Aucune dépendance ajoutée.** React + Tailwind comme le reste de
  `frontend/src/tables/`, rendu en **Canvas 2D**, icônes en SVG inline
  (rastérisées une fois par taille de case), sons synthétisés en WebAudio
  (aucun fichier audio). Même patron que Bar Mined.
- **Boucle à pas fixe** : `requestAnimationFrame` sert d'horloge, le moteur
  n'avance que d'un pas tous les `stepInterval` ms (accumulateur, 3 pas
  rattrapés au plus après un gel). La logique tourne donc à la vitesse du
  serpent (7 à 15 pas/s), pas à celle de l'écran.
- **Zéro allocation pendant la partie** : l'état du moteur (corps en tampon
  circulaire `Int16Array`, occupation `Uint8Array`, file `Int8Array`,
  consommables) est créé une fois ; `step` et `queueDir` ne font que muter
  ces tableaux. La fonction de frame, les couleurs et les images sont créées
  une fois. Rejouer remet les mêmes tableaux à zéro.
- **Rien ne tourne hors partie** : en attente, en pause ou après la fin, la
  boucle est arrêtée (0 frame/s mesuré).
- **React ne se redessine que sur un événement de jeu** (pinte bue, bonus,
  fin), jamais à chaque frame.
- **Plein écran adaptatif** : la taille des cases est recalculée par un
  `ResizeObserver` (place laissée par le titre et la colonne de côté), sans
  barre de défilement.
- **Mode réduit** (`usePerfMode` : mini-PC faible, `prefers-reduced-motion`,
  `?perf=lite`) : plus de glissé interpolé (redessin au pas seulement), plus
  de secousse, d'éclair ni de lueurs.
- **Veille** : la page de partie est en « plein écran » dans `TableLayout`
  (pas de bascule en veille en pleine partie), mais revient seule au choix du
  mode après 5 min sans aucune entrée ; le lobby repasse ensuite en veille
  normalement.
- Option : `?mute=1` (sans son).

## Fichiers

```
frontend/src/tables/games/snakeshots/
├── lib/snakeEngine.ts       moteur pur (pas de jeu, file des directions, consommables)
├── lib/modes.ts             Comptoir / Sans fond
├── lib/snakeApi.ts          graine signée, envoi au classement du bar
├── lib/pseudo.ts            pseudo du joueur (même mémoire que les autres jeux)
├── lib/format.ts            affichage des scores
├── components/DirPad.tsx    croix directionnelle tactile (façon Bar Invaders)
├── components/PseudoModal.tsx  saisie du pseudo
├── engine/snakeRunner.ts    boucle à pas fixe + rendu Canvas 2D
├── art/sprites.ts           icônes SVG pinte / citron / shot
├── audio/snakeSfx.ts        sons WebAudio
├── pages/                   SnakeLobbyPage (choix du mode), SnakeGamePage
└── snake.css                cadre néon, effets de fin de partie
backend/src/games/snakeshots/
├── snakeEngine.ts           copie IDENTIQUE du moteur (rejeu serveur)
└── snakeFlow.ts             graines signées, rejeu, game_records, rang
backend/src/routes/snakeshotsPublic.ts   /public/snakeshots (deal, records)
frontend/public/games/snakeshots/cover.{svg,jpg}
docs/migration-062-snake-shots.sql
scripts/check-snake.ts       vérification du moteur (branchée dans npm run lint)
scripts/render-cover.cjs     rendu SVG -> JPEG des jaquettes
```

Branchements dans l'existant : routes dans `frontend/src/tables/TablesApp.tsx`,
mode plein écran dans `components/layout/TableLayout.tsx`, pop-up de
présentation dans `lib/webGameGuides.ts`, textes FR / EN dans
`i18n/defaultTranslations.ts` (clés `table.snake.*` et
`table.webgame.snake.*`, surchargeables depuis le back-office).

## Mise en service

Le classement utilise la table `game_records` existante (migration 051) :
**aucune migration** à passer pour lui. Il faut seulement que le backend
de cette branche soit déployé avec le front.

1. Appliquer `docs/migration-062-snake-shots.sql` dans le SQL Editor
   Supabase. Le jeu apparaît alors dans « Jeux entre tables » **sur staging
   uniquement** (`active = false`, `staging_only = true`).
2. Valider sur une table de staging.
3. Pour le bar : back-office › Jeux › Snake & Shots › décocher « staging
   uniquement » et activer le jeu.

## Tests effectués

- `npm run lint` : vérification TypeScript du front, et
  `scripts/check-snake.ts`, qui contrôle la file des directions (2 coups,
  demi-tour et doublon refusés, double appui rapide sans morsure), les murs
  et la traversée des bords, la queue qu'on suit et la morsure, chaque
  consommable (points, croissance, raccourcissement et son plancher,
  expiration, happy hour ×2 puis fin), puis joue 2 000 parties au hasard
  (graine fixe) en vérifiant à chaque pas la cohérence du corps et de
  l'occupation, les consommables jamais sous le serpent ni superposés, la
  cadence bornée, et que les tableaux du moteur restent les mêmes objets
  (zéro allocation). Chacune des 2 000 parties est ensuite **rejouée comme
  sur le serveur** à partir de sa graine et de son journal : score, pas,
  longueur et pintes identiques à chaque fois ; journaux trafiqués (virage
  après la fin, dans le désordre, mal formé) refusés. ≈ 13 millions de
  vérifications, ~1,5 s. `check-flap-sim.js` vérifie que les deux copies du
  moteur sont identiques.
- Navigateur (Chromium headless, écran tactile émulé, serveur Vite local) :
  - pseudo : demandé en arrivant sur la partie (prérempli avec le dernier),
    redemandé après « Rejouer » (prérempli avec le nouveau), croix X =
    retour aux modes ; un toucher sur la croix 80 ms après « C'est parti »
    lance bien la partie ;
  - classement du lobby : contour cyan de la ligne du joueur entier (le haut
    était rogné par la liste défilante, corrigé dans `BarRecordsPanel`,
    commun aux autres jeux), plus de nombre de pintes ;
  - classement (API simulée dans le navigateur, mais qui rejoue avec le
    VRAI moteur serveur) : deux parties jouées à la croix, graines signées
    reçues (dont une demandée d'avance pour la partie suivante), journal
    envoyé en fin de partie, score rejoué = score de la dalle (40 et 60
    points), panneau « Nouveau record perso · 2e du bar », colonne et
    lobby à jour ;
  - colonne de côté alignée haut et bas sur le plateau, titre au-dessus ;
  - croix : départ à l'appui d'une flèche, doigt glissé de « haut » à
    « droite » sans le relever (la touche suivie s'allume), croix passée à
    gauche et choix mémorisé ;
  - départ et virages au glissé sur le plateau ;
  - pause par le bouton du bandeau juste après un glissé, reprise en
    touchant le plateau ou par « Reprendre » ;
  - fin au mur en mode Comptoir, panneau « Dernière tournée ! », « Rejouer »
    relance une partie vierge ; traversée des bords en mode Sans fond ;
  - le clavier n'a plus aucun effet (flèches, Entrée, Espace) ;
  - mesure des frames : **0 frame/s** en attente et en pause, 60 en partie ;
  - 16:9 en 1920×1080, 4:3 en 1440×1080 et 1024×768 : aucune barre de
    défilement, plateau entier à l'écran ;
  - mode inconnu dans l'URL : retour au choix du mode ;
  - aucune erreur JavaScript dans la console.
- **Non testé ici** : l'écriture réelle dans Supabase (pas d'accès à la base
  depuis cet environnement). À valider sur staging : une partie classée doit
  apparaître dans `game_records` (mode `snakeshots-comptoir`).
- **À valider sur une vraie dalle** : le seuil de glissé (28 px) et la
  vitesse maximale (65 ms par case).

## Pistes pour plus tard

- Afficher le classement de Snake & Shots dans le panneau « Records du bar »
  des écrans du bar, comme Flappy Bar.
