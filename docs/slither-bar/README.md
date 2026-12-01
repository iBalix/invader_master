# Slither Bar — l'arène de tout le bar

Jeu maison des tables tactiles, à côté des échecs, du blackjack, de Flappy Bar,
de Bar Invaders et de Snake & Shots. C'est un **Slither.io revisité bar** : une
seule **arène partagée** par toutes les tables qui la rejoignent, où chacun
dirige un serpent néon, mange des orbes pour grossir et essaie de faire
percuter les serpents des autres tables.

![Lobby : arènes ouvertes, vitrine, Hall of Fame du bar](../screenshots/slitherbar-lobby.jpg)
![Partie : caméra sur la tête, top 5 en direct, radar, bouton BOOST](../screenshots/slitherbar-partie.jpg)

---

## 1. En bref

| | |
|---|---|
| URL | `/table/games/slitherbar` (lobby), `/table/games/slitherbar/<sessionId>` (arène) |
| Joueurs | 1 à 16 dalles par arène, plus 0 à 10 bots qui s'effacent quand les tables arrivent |
| Commandes | doigt (360°), bouton BOOST ; souris, flèches / ZQSD, stick et croix de manette aussi |
| Serveur | simulation **faisant foi** dans le backend (20 pas/s), WebSocket `/ws/slitherbar` |
| Classement | Top 5 de l'arène en direct + **Hall of Fame du bar** (`game_records`, mode `slitherbar`) |
| Jaquette | `frontend/public/games/slitherbar/cover.jpg` (1280×720) ; source `cover.svg`, rendue par `scripts/render-cover.cjs` |
| Catalogue | `docs/migration-068-slitherbar.sql` (jeu « staging uniquement » au départ) |
| Coût | Canvas 2D, aucune image ni dépendance ajoutée ; ~0,06 ms de CPU serveur par pas pour 10 serpents |

---

## 2. Les salons entre tables

Même principe que Bar Invaders et Flappy Bar : une arène est une session du
moteur de jeux (`game_sessions`, mode `slitherbar`).

| Étape | Ce qui se passe |
|---|---|
| **Ouvrir une arène** | Depuis le lobby : pseudo **ou nom de la table** (bouton « Table 03 »), skin, nombre de tables max (4 / 8 / 12 / 16) et de bots (0 / 3 / 6 / 10). Le créateur entre directement. |
| **Rejoindre** | Le lobby liste les arènes ouvertes (tables présentes, bots, meneur en direct). « Entrer » : pseudo + skin, et on est dans l'arène. Pas de manche ni d'attente : l'arène tourne en continu, on entre et on sort quand on veut. |
| **Inviter le bar** | Bouton « Inviter tout le bar » sur l'écran de départ : bandeau sur toutes les dalles hors partie (une fois toutes les 45 s). |
| **Regarder** | Une arène pleine (ou une dalle sans place) se regarde : la caméra suit le plus gros serpent. |
| **Reprise** | Une dalle qui recharge reprend sa place (jeton en localStorage, et reprise par nom de dalle comme à Bar Invaders). |
| **Quitter** | Bouton « Quitter » (double appui si on est en vie). Le serpent disparaît, la place se libère. |
| **Fermeture** | L'arène se ferme quand le dernier joueur la quitte, après 5 minutes sans aucune dalle connectée, ou par le staff (console `/api/game`, action `terminate`). |

Une dalle restée sur l'écran de départ ou de mort sans être touchée pendant
3 minutes quitte l'arène et retourne au lobby.

---

## 3. Contrôles

| Source | Diriger | Boost |
|---|---|---|
| **Tactile** (dalles) | poser le doigt sur l'arène : le serpent part vers le doigt (la tête est toujours au centre de l'écran) | gros bouton **BOOST** en bas à gauche, ou un **deuxième doigt** n'importe où |
| **Souris** | le serpent suit le pointeur | clic maintenu |
| **Clavier** | flèches / ZQSD / WASD, 8 directions (deux flèches = diagonale) | Espace ou Maj |
| **Manette** (master) | stick gauche (360°) ou croix | A, B, RB ou RT ; A ou START relance après une mort |

Le serpent ne fait jamais demi-tour sec : il tourne vers le cap demandé avec
une vitesse de rotation qui baisse quand il grossit.

---

## 4. Règles

| | |
|---|---|
| **Arène** | un disque de rayon 2 600 unités (≈ 5 écrans de large). Sortir du **cercle rouge**, c'est perdu. |
| **Orbes** | **bulles** (+1), **glaçons** (+2), **shots** (+6, plus rares, ils clignotent). ~1 100 orbes naturelles en permanence, dont un tiers autour de 4 « comptoirs » qui se déplacent toutes les 1 à 2 minutes : ce sont les **zones riches** visibles sur le radar. |
| **Croissance** | le score est la masse : il fait grossir et allonger le serpent. La caméra **dézoome** progressivement quand on grossit. |
| **Boost** | double la vitesse à partir de 20 points, brûle 9 points par seconde et laisse une **traînée d'orbes** (une partie de la masse brûlée). |
| **Collision** | la **tête** qui touche le **corps d'un autre** serpent : on meurt. Le corps se transforme en **grappe d'orbes** aux couleurs du serpent (75 % de sa masse), que tout le monde peut manger. Se toucher soi-même est permis. |
| **Élimination** | celui dont le corps a été percuté marque une élimination. |
| **Naissance** | 2 secondes d'invulnérabilité (serpent clignotant, ni tué ni tueur), loin des autres têtes. On renaît 1,2 s après une mort. |
| **Bots** | des serpents « cocktails » (Mojito, Spritz, Ti-Punch…) pour animer une arène peu peuplée. Chaque table qui arrive en retire un. Ils ne comptent jamais au classement du bar. |

---

## 5. Les skins

Huit skins, dessinés en Canvas 2D à l'ouverture de la page (aucune image) :

| Skin | Look |
|---|---|
| Néon Cyan | anneaux cyan néon |
| Cocktail Diablo | rouge, orange, jaune façon tequila sunrise, petites cornes |
| Pixel Rétro | blocs carrés vert arcade, yeux en pixels |
| Pinte Dorée | ambre doré, mousse blanche sur la tête |
| Space Invader | blocs magenta et violet, tête d'envahisseur en pixels |
| Radioactif | vert acide rayé noir, trèfle radioactif |
| Glaçon | blocs blanc et bleu glacé |
| Mojito | vert menthe et blanc, feuille sur la tête |

Le skin se choisit avant d'entrer et se change à chaque renaissance. Le
dernier skin utilisé est retenu par la dalle.

---

## 6. Les classements

**Top 5 de l'arène** (haut droit) : les serpents vivants, bots compris, avec
la table de chaque joueur (« T03 »). Si on n'est pas dans le top 5, sa propre
ligne s'affiche dessous.

**Hall of Fame du bar** (colonne de droite du lobby, et ligne « record » de la
pop-up du jeu) :

- table `game_records` existante (migration 051), mode `slitherbar`, unité `pts` ;
- **une ligne par pseudo** avec sa meilleure partie : pseudo, **table**
  (`device`), **skin**, éliminations, durée de survie ;
- écrit par le serveur **à chaque mort d'un joueur humain** (score > 10),
  jamais par la dalle : impossible de tricher en envoyant un score ;
- l'écran de mort annonce le verdict : nouveau record du bar, record perso
  battu, entrée au classement, ou place que vaudrait la partie ;
- remise à zéro : avec le bouton « Vider le classement » de la fiche du jeu,
  quand il sera en production (il est sur `staging`) ; il faudra alors ajouter
  l'entrée `/table/games/slitherbar` dans `backend/src/games/recordBoards.ts`.
  D'ici là : `DELETE FROM game_records WHERE mode = 'slitherbar';`.

---

## 7. Architecture technique

```
backend/src/games/slitherbar/
  slitherShared.ts   constantes et formules (MIROIR de la copie front, vérifié par check-slither)
  arena.ts           simulation d'une arène (serpents, orbes, collisions, bots, instantanés)
  slitherFlow.ts     salle : création, join, départ, invitation, fermeture (game_sessions)
  slitherViews.ts    vues publiques (lobby, état de salle)
  slitherEvents.ts   bus d'événements flow <-> pont, registre des arènes vivantes
  types.ts           réglages et types
backend/src/websocket/slitherbar-bridge.ts   WebSocket /ws/slitherbar, boucle 20 Hz, records
backend/src/routes/slitherbarPublic.ts       REST /public/slitherbar (sessions, state, join, action, records)

frontend/src/tables/games/slitherbar/
  sim/slitherShared.ts   miroir des constantes
  engine/net.ts          client WebSocket, orbes, tampon d'instantanés, horloge
  engine/renderer.ts     rendu Canvas 2D (interpolation, caméra, parallaxe, radar)
  engine/input.ts        tactile, souris, clavier, manette
  art/skins.ts           skins et sprites d'orbes (pré-rendus une fois)
  pages/                 lobby et partie
  components/            modale d'entrée, sélecteur de skins, top 5, BOOST, panneaux
```

**Pourquoi une simulation serveur** (et pas le lockstep de Bar Invaders) :
ici tous les joueurs partagent la même carte et se tuent entre eux. Il faut une
seule vérité. La dalle n'envoie que son **cap quantifié** (0..1023) et son
**boost**, uniquement quand ils changent (20 par seconde au plus) ; le serveur
lui renvoie 10 instantanés par seconde.

**Léger par construction :**

- *frustum culling côté serveur* : chaque dalle ne reçoit que les serpents
  dans le champ de SA caméra (corps sous-échantillonnés, codés en deltas
  entiers) ;
- *orbes par deltas* : la liste complète une seule fois à l'arrivée, puis
  seulement les ajouts / retraits ;
- *frustum culling côté dalle* : orbes et segments hors écran jamais dessinés ;
- sprites (halos compris) pré-rendus une fois, recopiés par `drawImage` :
  aucun `shadowBlur` par image ;
- collisions par grille spatiale (tri par comptage dans des tableaux
  réutilisés, zéro allocation par pas) ;
- interpolation entre deux instantanés (~130 ms de retard) : mouvement fluide
  à 60 images/s ; le HUD React ne se met à jour que ~4 fois par seconde ;
- `?perf=lite` (ou mini-PC détecté faible) : 30 images/s.

**Sécurité** : messages WebSocket bornés en taille (256 octets) et en débit
(seau à jetons), fermeture au-delà de 60 fautes, jeton joueur jamais journalisé.

**Ce qui n'est pas en base** : la partie elle-même. Railway tourne en instance
unique ; un redémarrage du backend repart d'une arène neuve, les joueurs
gardent leur place et renaissent.

---

## 8. Mise en service

1. Appliquer `docs/migration-068-slitherbar.sql` dans le SQL Editor Supabase
   **avant** de déployer (sans le mode `slitherbar` dans la contrainte, la
   création d'une arène est refusée).
2. Pousser sur `staging` : le jeu apparaît sur les tables passées en staging
   (`staging_only = true`), invisible au bar.
3. Valider sur deux ou trois tables en staging (création, jonction, boost,
   mort, classement).
4. Pour la production : fiche du jeu dans le back-office, décocher « staging
   uniquement » et activer.

Attention : staging et production partagent la base, mais **chaque backend a
ses propres arènes en mémoire**. Une arène ouverte depuis une table en staging
apparaît dans le lobby d'une table en production (même base) ; si une table de
production y entre, elle joue dans une copie séparée de l'arène. Pour un test,
garder toutes les tables du test sur le même environnement.

## 9. Vérifications

```bash
npx tsx scripts/check-slither.ts   # simulation : invariants, boost, morts, JSON, coût CPU, miroir
npm run lint                       # inclut check-slither + tsc back et front
```

Sur une dalle : `?debug=1` affiche les images par seconde et l'état de la connexion.
