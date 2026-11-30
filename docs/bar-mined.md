# Bar Mined — le démineur du comptoir

Sixième jeu maison des tables tactiles, après les échecs, le blackjack,
Flappy Bar, Bar Invaders et Soli Bar. C'est un **Démineur** classique habillé aux
couleurs du bar : les mines sont des **shots piégés**, les drapeaux des
**piques à cocktail**, et les niveaux portent des noms de verres.

**Tactile uniquement** (décision du 29/11/2026) : ni clavier ni manette.

![Choix du niveau](screenshots/barmined-lobby.jpg)
![Partie en cours](screenshots/barmined-partie.jpg)

## En bref

| | |
|---|---|
| URL | `/table/games/barmined` (choix du niveau), `/table/games/barmined/<demi\|pinte\|girafe>` (partie) |
| Joueurs | 1, sur sa dalle (pas de réseau entre tables) |
| Commandes | tactile uniquement |
| Serveur | aucun : le jeu tourne entièrement dans le navigateur de la dalle |
| Records | meilleur temps par niveau, **propre à chaque dalle** (localStorage) |
| Jaquette | `frontend/public/games/barmined/cover.jpg` (1280×720, 16:9 comme les cartes du catalogue) ; source vectorielle `cover.svg` à côté |
| Catalogue | `docs/migration-061-bar-mined.sql` (jeu « staging uniquement » au départ) |

## Niveaux

| Verre | Grille | Shots | Équivalent classique |
|---|---|---|---|
| **Demi** | 9 × 9 | 10 | Débutant |
| **Pinte** | 16 × 16 | 40 | Intermédiaire |
| **Girafe** | 30 × 16 | 99 | Expert |

Règles : premier coup **toujours sûr** (ni shot sur la case jouée ni autour,
donc il ouvre toujours une zone), ouverture en cascade des cases vides,
« accord » (toucher un chiffre entouré d'autant de drapeaux que sa valeur
ouvre ses voisines restantes). Gagné quand toutes les cases sûres sont
ouvertes ; perdu au premier shot ouvert (« Cul sec ! »).

## Gestes

| Geste | Action |
|---|---|
| Toucher une case | Creuser |
| Appui long (≈ 0,4 s) | Poser / retirer un drapeau (petite vibration si l'écran le permet) |
| Bouton **Creuser / Drapeau** du bandeau | Inverse les deux gestes (un simple toucher pose le drapeau) |
| Toucher un chiffre complet | Accord : ouvre le reste autour |
| Boutons du bandeau | Niveaux, rejouer, son |

Un toucher qui tombe dans l'interstice entre deux cases est rattaché à la
case la plus proche. Le menu contextuel de l'appui long est coupé sur la
grille. Sur un poste de développement, la souris fait les mêmes gestes avec
le bouton gauche (clic = creuser, clic maintenu = drapeau) ; le clic droit
ne fait rien.

## Choix techniques (ultra-léger)

- **Aucune dépendance ajoutée.** React + Tailwind comme le reste de
  `frontend/src/tables/`, icônes en SVG inline, sons synthétisés en WebAudio
  (aucun fichier audio).
- **Rendu événementiel, pas de boucle.** La grille est en DOM (pas de
  canvas) ; chaque case est un composant mémoïsé qui ne reçoit qu'un code
  d'affichage : un coup ne redessine que les cases qui changent. Seul le
  chrono se met à jour, une fois par seconde, et seulement pendant la partie.
  Aucun écouteur clavier ni sondage de manette.
- **Plein écran adaptatif** : la taille des cases est recalculée par un
  `ResizeObserver` pour remplir l'écran en 16:9 comme en 4:3, sans barre de
  défilement. Sous 1500 px de large le logo du bandeau disparaît.
- **Ouverture progressive** : une zone découverte s'ouvre en vague à partir
  de la case touchée, dans l'ordre de la cascade (éclat cyan par case). La
  vague dure au plus 0,7 s, quelle que soit la taille de la zone ; en défaite,
  les shots se dévoilent de la même façon autour du shot avalé. C'est une
  animation CSS ponctuelle décalée case par case (`animation-delay`), sans
  boucle JS.
- **Mode réduit** (`usePerfMode` : mini-PC faible, `prefers-reduced-motion`,
  `?perf=lite`) : plus de secousse, de lueurs ni de vague d'ouverture.
- **Veille** : la page de partie est en « plein écran » dans `TableLayout`
  (pas de bascule en veille au milieu d'une réflexion), mais revient seule au
  choix du niveau après 5 min sans aucun toucher ; le lobby repasse ensuite
  en veille normalement.

## Fichiers

```
frontend/src/tables/games/barmined/
├── lib/minedEngine.ts       moteur pur (pose des shots, cascade, accord, victoire)
├── lib/levels.ts            Demi / Pinte / Girafe
├── lib/bestTimes.ts         records de la dalle (localStorage)
├── audio/minedSfx.ts        sons WebAudio
├── components/              grille (gestes tactiles), chrono, icônes SVG
├── pages/                   MinedLobbyPage (choix du niveau), MinedGamePage
└── mined.css                tuiles, chiffres néon
frontend/public/games/barmined/cover.{svg,jpg}
docs/migration-061-bar-mined.sql
scripts/check-mined.ts       vérification du moteur (branchée dans npm run lint)
```

Branchements dans l'existant : routes dans `frontend/src/tables/TablesApp.tsx`,
mode plein écran dans `components/layout/TableLayout.tsx`, pop-up de
présentation dans `lib/webGameGuides.ts`, textes FR / EN dans
`i18n/defaultTranslations.ts` (clés `table.mined.*` et
`table.webgame.mined.*`, surchargeables depuis le back-office).

## Mise en service

1. Appliquer `docs/migration-061-bar-mined.sql` dans le SQL Editor
   Supabase. Le jeu apparaît alors dans « Jeux entre tables » **sur staging
   uniquement** (`active = false`, `staging_only = true`).
2. Valider sur une table de staging.
3. Pour le bar : back-office › Jeux › Bar Mined › décocher « staging
   uniquement » et activer le jeu.

## Tests effectués

- `npm run lint` : vérification TypeScript back + front, et
  `scripts/check-mined.ts`, qui joue 6 000 parties tirées au hasard
  (graine fixe) : nombre de shots, compteurs de voisinage, premier coup
  toujours sûr et toujours en cascade, cascade qui n'ouvre jamais de shot,
  victoire d'un joueur « parfait », défaite, drapeaux, accord correct et
  accord avec un drapeau faux (≈ 2 millions de vérifications, < 1 s).
- Navigateur (Chromium headless, écran tactile émulé, serveur Vite local) :
  - toucher = creuser, appui long = drapeau (compteur de shots qui baisse),
    bouton « Drapeau » qui inverse les gestes ;
  - toucher dans l'interstice entre deux cases : la case voisine s'ouvre ;
  - partie jouée au toucher jusqu'à la défaite, panneau « Cul sec ! »,
    « Rejouer » relance une partie vierge ;
  - le clavier n'a plus aucun effet (Entrée, flèches, F) ;
  - 16:9 en 1920×1080, 4:3 en 1440×1080 et 1024×768 : aucune barre de
    défilement ;
  - niveau inconnu dans l'URL : retour au choix du niveau ;
  - aucune erreur JavaScript dans la console.
- **À valider sur une vraie dalle** : la durée de l'appui long (380 ms) et
  la tolérance de glissement du doigt (14 px).

## Pistes pour plus tard

- Records du bar partagés (table `game_records`, comme Flappy Bar) : il
  faudrait un endpoint qui valide un minimum la partie côté serveur, sinon un
  temps se falsifie en une requête.
