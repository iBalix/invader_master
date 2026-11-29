# Shooter Sweeper — le démineur du comptoir

Cinquième jeu maison des tables tactiles, après les échecs, le blackjack,
Flappy Bar et Bar Invaders. C'est un **Démineur** classique habillé aux
couleurs du bar : les mines sont des **shots piégés**, les drapeaux des
**piques à cocktail**, et les niveaux portent des noms de verres.

![Choix du niveau](screenshots/shootersweeper-lobby.jpg)
![Partie en cours](screenshots/shootersweeper-partie.jpg)

## En bref

| | |
|---|---|
| URL | `/table/games/shootersweeper` (choix du niveau), `/table/games/shootersweeper/<demi\|pinte\|girafe>` (partie) |
| Joueurs | 1, sur sa dalle (pas de réseau entre tables) |
| Serveur | aucun : le jeu tourne entièrement dans le navigateur de la dalle |
| Records | meilleur temps par niveau, **propre à chaque dalle** (localStorage) |
| Jaquette | `frontend/public/games/shootersweeper/cover.jpg` (1280×720, 16:9 comme les cartes du catalogue) ; source vectorielle `cover.svg` à côté |
| Catalogue | `docs/migration-059-shooter-sweeper.sql` (jeu « staging uniquement » au départ) |

## Niveaux

| Verre | Grille | Shots | Équivalent classique |
|---|---|---|---|
| **Demi** | 9 × 9 | 10 | Débutant |
| **Pinte** | 16 × 16 | 40 | Intermédiaire |
| **Girafe** | 30 × 16 | 99 | Expert |

Règles : premier coup **toujours sûr** (ni shot sur la case jouée ni autour,
donc il ouvre toujours une zone), ouverture en cascade des cases vides,
« accord » (rejouer un chiffre entouré d'autant de drapeaux que sa valeur
ouvre ses voisines restantes). Gagné quand toutes les cases sûres sont
ouvertes ; perdu au premier shot ouvert (« Cul sec ! »).

## Commandes

### Tactile (dalles)

| Geste | Action |
|---|---|
| Toucher une case | Creuser |
| Appui long (≈ 0,4 s) | Poser / retirer un drapeau |
| Bouton **Creuser / Drapeau** du bandeau | Inverse les deux gestes (pratique pour marquer vite) |
| Toucher un chiffre complet | Accord |

### Souris

| Bouton | Action |
|---|---|
| Clic gauche | Creuser (accord sur un chiffre) |
| Clic droit | Drapeau |

### Clavier / borne d'arcade

Les touches sont lues **par position physique** (`KeyboardEvent.code`) :
ZQSD sur un clavier AZERTY = WASD sur QWERTY.

| Touche | Action |
|---|---|
| Flèches, ZQSD | Déplacer le curseur (la grille boucle d'un bord à l'autre) |
| Entrée, Espace | Creuser / accord |
| F, Shift, Ctrl, X | Drapeau |
| R, F2, 1 | Recommencer |
| Échap | Retour au choix du niveau |
| M | Couper / remettre le son |

Les encodeurs de borne type I-PAC envoient par défaut Ctrl, Alt, Espace,
Shift pour les boutons du joueur 1 et `1` pour START : le jeu se joue donc
tel quel sur une borne câblée ainsi (Espace creuse, Ctrl / Shift posent le
drapeau, START recommence).

### Manette (mapping standard du navigateur)

| Bouton | Action |
|---|---|
| Croix, stick gauche | Déplacer (répétition automatique si maintenu) |
| A | Creuser |
| B, X, Y | Drapeau |
| START | Recommencer |
| SELECT | Retour au choix du niveau |

Le choix du niveau se pilote de la même façon (gauche / droite, Entrée / A,
Échap / SELECT).

## Choix techniques (ultra-léger)

- **Aucune dépendance ajoutée.** React + Tailwind comme le reste de
  `frontend/src/tables/`, icônes en SVG inline, sons synthétisés en WebAudio
  (aucun fichier audio).
- **Rendu événementiel, pas de boucle.** La grille est en DOM (pas de
  canvas) ; chaque case est un composant mémoïsé qui ne reçoit qu'un code
  d'affichage : un coup ne redessine que les cases qui changent. Seul le
  chrono se met à jour, une fois par seconde, et seulement pendant la partie.
- **Manettes sondées seulement si une manette est branchée** (20 Hz, même
  choix que `useGamepadActivity`), avec relevé de la position de repos au
  branchement (cf. le piège documenté dans ce hook).
- **Plein écran adaptatif** : la taille des cases est recalculée par un
  `ResizeObserver` pour remplir l'écran en 16:9 comme en 4:3, sans barre de
  défilement. Sous 1500 px de large le logo du bandeau disparaît, sous
  1300 px le rappel des touches aussi.
- **Mode réduit** (`usePerfMode` : mini-PC faible, `prefers-reduced-motion`,
  `?perf=lite`) : plus de secousse ni de lueurs.
- **Veille** : la page de partie est en « plein écran » dans `TableLayout`
  (pas de bascule en veille au milieu d'une réflexion), mais revient seule au
  choix du niveau après 5 min sans aucune entrée ; le lobby repasse ensuite en
  veille normalement.

## Fichiers

```
frontend/src/tables/games/shootersweeper/
├── lib/sweeperEngine.ts     moteur pur (pose des shots, cascade, accord, victoire)
├── lib/levels.ts            Demi / Pinte / Girafe
├── lib/bestTimes.ts         records de la dalle (localStorage)
├── hooks/useSweeperInput.ts clavier + manette -> actions
├── audio/sweeperSfx.ts      sons WebAudio
├── components/              grille, chrono, icônes SVG
├── pages/                   SweeperLobbyPage (choix du niveau), SweeperGamePage
└── sweeper.css              tuiles, chiffres néon, curseur
frontend/public/games/shootersweeper/cover.{svg,jpg}
docs/migration-059-shooter-sweeper.sql
scripts/check-sweeper.ts     vérification du moteur (branchée dans npm run lint)
```

Branchements dans l'existant : routes dans `frontend/src/tables/TablesApp.tsx`,
mode plein écran dans `components/layout/TableLayout.tsx`, pop-up de
présentation dans `lib/webGameGuides.ts`, textes FR / EN dans
`i18n/defaultTranslations.ts` (clés `table.sweeper.*` et
`table.webgame.sweeper.*`, surchargeables depuis le back-office).

## Mise en service

1. Appliquer `docs/migration-059-shooter-sweeper.sql` dans le SQL Editor
   Supabase. Le jeu apparaît alors dans « Jeux entre tables » **sur staging
   uniquement** (`active = false`, `staging_only = true`).
2. Valider sur une table de staging.
3. Pour le bar : back-office › Jeux › Shooter Sweeper › décocher « staging
   uniquement » et activer le jeu.

## Tests effectués

- `npm run lint` : vérification TypeScript back + front, et
  `scripts/check-sweeper.ts`, qui joue 6 000 parties tirées au hasard
  (graine fixe) : nombre de shots, compteurs de voisinage, premier coup
  toujours sûr et toujours en cascade, cascade qui n'ouvre jamais de shot,
  victoire d'un joueur « parfait », défaite, drapeaux, accord correct et
  accord avec un drapeau faux (≈ 2 millions de vérifications, < 1 s).
- Navigateur (Chromium headless, serveur Vite local) :
  - 1920×1080 : choix du niveau au clavier (→ → Entrée → Girafe), 480 cases
    rendues, premier coup au clavier, drapeau au clic droit, partie jouée à
    la souris jusqu'à la défaite, panneau « Cul sec ! », Entrée relance une
    partie vierge ;
  - tactile émulé : toucher = creuser, appui long de 550 ms = drapeau
    (compteur de shots 040 → 039) ;
  - 4:3 en 1440×1080 et 1024×768 : aucune barre de défilement, bandeau et
    grille tiennent dans l'écran ;
  - niveau inconnu dans l'URL : retour au choix du niveau ;
  - aucune erreur JavaScript dans la console.
- **Non testé** : manette physique et encodeur de borne (pas de matériel dans
  l'environnement de développement) ; à valider sur une table de staging
  avec les manettes du bar.

## Pistes pour plus tard

- Records du bar partagés (table `game_records`, comme Flappy Bar) : il
  faudrait un endpoint qui valide un minimum la partie côté serveur, sinon un
  temps se falsifie en une requête.
