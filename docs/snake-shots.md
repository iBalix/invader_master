# Snake & Shots — le serpent du comptoir

Jeu maison des tables tactiles, à côté des échecs, du blackjack, de
Flappy Bar et de Bar Invaders. C'est un **Snake** d'arcade classique habillé
aux couleurs du bar : le serpent boit des **pintes** pour grandir, croque des
**citrons** pour maigrir et attrape des **shots** qui lancent l'**happy hour**
(points doublés).

Il se joue **au doigt, à la souris, au joystick / clavier de borne et à la
manette USB**.

![Choix du mode](screenshots/snakeshots-lobby.jpg)
![Partie en cours (happy hour)](screenshots/snakeshots-partie.jpg)

## En bref

| | |
|---|---|
| URL | `/table/games/snakeshots` (choix du mode), `/table/games/snakeshots/<comptoir\|sansfond>` (partie) |
| Joueurs | 1, sur sa dalle (pas de réseau entre tables) |
| Commandes | tactile, souris, clavier / joystick de borne, manette USB |
| Serveur | aucun : le jeu tourne entièrement dans le navigateur de la dalle |
| Records | meilleur score par mode, **propre à chaque dalle** (localStorage `snakeshots:best:v1`) |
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
  niveau de vitesse est affiché dans le bandeau.
- Citron et shot **clignotent** pendant leur dernière seconde et demie.
- Fin de partie (« Dernière tournée ! ») : le serpent se mord, ou touche un
  bord en mode Comptoir. Suivre sa propre queue au plus près est permis.

| Mode | Bords |
|---|---|
| **Comptoir** | mortels (Snake classique) |
| **Sans fond** | on ressort du côté opposé |

## Commandes

| Action | Clavier / joystick de borne | Manette USB | Tactile / souris |
|---|---|---|---|
| Tourner | flèches, **ZQSD** (AZERTY) ou WASD | croix ou stick gauche | **glisser** sur le plateau (on enchaîne les virages sans lever le doigt), ou **toucher / cliquer** à gauche, à droite, au-dessus ou au-dessous de la tête |
| Départ | une direction, Entrée ou Espace | une direction ou A | glisser ou toucher |
| Pause / reprise | Entrée, Espace, P ou Échap | Start (A reprend) | bouton Pause du bandeau ; toucher le plateau reprend |
| Recommencer | R | — | bouton du bandeau |
| Rejouer après la fin | Entrée / Espace | A | bouton « Rejouer » |
| Retour au choix du mode | Retour arrière | Select / Back | bouton « Modes » |

Dans le lobby : gauche / droite pour choisir le mode, Entrée / Espace (ou A)
pour lancer, Retour arrière pour revenir aux jeux.

**File des directions** : 2 coups au plus sont mis en attente entre deux pas.
Un coup qui ferait faire demi-tour (ou qui répète le précédent) est refusé :
un double appui rapide « haut puis gauche » en allant à droite enchaîne les
deux virages au lieu de faire mordre le serpent.

La pause se déclenche seule si l'onglet est masqué ou si la fenêtre perd le
focus. Le panneau de fin ignore les entrées pendant 0,6 s (pas de « Rejouer »
involontaire en martelant le bouton).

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
  boucle est arrêtée (0 frame/s mesuré). La manette n'est sondée que si une
  manette est branchée (`gamepadconnected`).
- **React ne se redessine que sur un événement de jeu** (pinte bue, bonus,
  fin), jamais à chaque frame.
- **Plein écran adaptatif** : la taille des cases est recalculée par un
  `ResizeObserver` pour remplir l'écran en 16:9 comme en 4:3, sans barre de
  défilement. Sous 1500 px de large le logo du bandeau disparaît.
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
├── lib/bestScores.ts        records de la dalle (localStorage)
├── lib/keys.ts              clavier / joystick de borne
├── lib/padInput.ts          manettes USB (Gamepad API, détection de front)
├── engine/snakeRunner.ts    boucle à pas fixe + rendu Canvas 2D
├── art/sprites.ts           icônes SVG pinte / citron / shot
├── audio/snakeSfx.ts        sons WebAudio
├── pages/                   SnakeLobbyPage (choix du mode), SnakeGamePage
└── snake.css                cadre néon, effets de fin de partie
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
  (zéro allocation). ≈ 13 millions de vérifications, ~1,5 s.
- Navigateur (Chromium headless, serveur Vite local) :
  - lobby au clavier (droite + Entrée → Sans fond), au toucher, à la manette ;
  - départ par flèche, ZQSD, glissé, toucher et clic souris ;
  - pause / reprise à l'Espace et à l'Entrée, recommencer à R ;
  - fin au mur en mode Comptoir, panneau « Dernière tournée ! », Entrée
    relance une partie vierge ; traversée des bords en mode Sans fond ;
  - manette simulée (Gamepad API) : croix = départ, Start = pause,
    A = reprise / rejouer, stick = virage ;
  - mesure des frames : **0 frame/s** en attente et en pause, 60 en partie ;
  - 16:9 en 1920×1080, 4:3 en 1440×1080 et 1024×768 : aucune barre de
    défilement, plateau entier à l'écran ;
  - mode inconnu dans l'URL : retour au choix du mode ;
  - aucune erreur JavaScript dans la console.
- **À valider sur une vraie dalle / borne** : le seuil de glissé (28 px), la
  vitesse maximale (65 ms par case) et le mapping du joystick de la borne
  (s'il est câblé en manette plutôt qu'en clavier, vérifier les numéros de
  boutons).

## Pistes pour plus tard

- Records du bar partagés (table `game_records`, comme Flappy Bar) : il
  faudrait rejouer la partie côté serveur (le moteur est déterministe à
  graine fixe) pour qu'un score ne se falsifie pas en une requête.
