# Bar-Man

Jeu de labyrinthe néon des tables tactiles : de 1 à 4 joueurs à la **manette**,
qui vident les verres du bar en échappant aux Spiritueux. Il tourne sur le **PC
master** de la table, et la dalle du **slave affiche exactement la même image**
pendant toute la partie.

C'est le premier jeu maison qui se joue à la manette et sur les deux écrans à la
fois. Les autres jeux web (échecs, blackjack, Flappy Bar, Bar Invaders) se jouent
au tactile, une partie par dalle. Bar-Man reprend donc le chemin des émulateurs :
**ordre de lancement** côté serveur, **bascule de la dalle partagée** côté
Windows.

---

## 1. En bref

| Sujet | Ce qu'il faut retenir |
|---|---|
| Où ça tourne | Dans Edge, sur le master `TABLExx-1`, route `/table/games/barman` |
| Qui le lance | N'importe laquelle des deux dalles (vignette Bar-Man, puis JOUER) |
| Écran du slave | Deux chemins : la bascule matérielle de la dalle sur l'entrée HDMI du master (scripts Windows), ET un miroir logiciel (le master envoie l'image au slave par WebSocket). Le slave affiche la partie même si les scripts ne sont pas posés |
| Manettes | 1 à 4, branchées sur le master (là où RetroArch les attend déjà) |
| Clavier, souris, tactile | Bloqués pendant toute la session |
| Quitter | **START maintenu 3 secondes** sur n'importe quelle manette. Sans manette : bouton tactile « Quitter » sur le lobby uniquement, jamais pendant la partie |
| Fin de partie | La dalle revient au slave, les deux écrans retournent à l'accueil |
| Coût | Canvas 2D, aucune dépendance ajoutée, aucun appel réseau pendant la partie |

---

## 2. La duplication master / slave

### Le matériel, déjà en place

La dalle du slave est câblée aux **deux** PC : DisplayPort vers le slave
(entrée DDC `15`), HDMI vers le master (entrée `17`). La sortie du master est en
**clone** (`DisplaySwitch /clone` au démarrage), donc son entrée HDMI montre
exactement ce qu'affiche sa propre dalle. Pendant une partie RetroArch, la dalle
partagée passe sur l'entrée HDMI ; à la fin, elle revient sur le DisplayPort.

Bar-Man réutilise **ce même mécanisme** : on ne diffuse aucun flux vidéo et on
n'ouvre aucun client miroir. Les deux écrans affichent donc la même image, sans
latence, et le slave n'a plus rien de visible à toucher : aucun autre jeu ne
peut y être lancé.

### Le déroulé

```
  Un client tape JOUER sur Bar-Man (dalle master OU slave)
                       |
          POST /public/tables/launch      (ordre adressé au master)
                       |
   Le master réclame l'ordre (ack) et reçoit deux liens du backend :
     - invader:\\run?...&cmd=webmirror&game=barman     -> tiré tout de suite
     - invader:\\run?...&cmd=webunmirror               -> MÉMORISÉ (localStorage)
                       |
   WebCall.ps1 (master) : crée C:\INVADER\webmirror.lock, lance la tâche
   SlaveToMaster sur le slave (dalle -> HDMI), puis TIENT la dalle tant que
   le verrou existe
                       |
   Master : Edge ouvre /table/games/barman          Slave : /table/in-game
   (lobby manettes, partie)                         recouvert par l'image du
                                                    master, aucun bouton
                       |
   START maintenu 3 s : fin de l'ordre (POST /launch/:id/end), lien
   webunmirror tiré, rechargement du master sur l'accueil
                       |
   WebCall.ps1 : verrou retiré -> le processus qui tient la dalle appelle
   SetSharedPanel.ps1 -TargetInput 15 (dalle -> DisplayPort, vérifié) et
   MasterToSlaveDDC sur le slave
                       |
   Le slave voit l'ordre terminé à son prochain sondage (1,5 s) et rentre à l'accueil
```

### Pourquoi la dalle ne peut pas rester bloquée en miroir

| Ce qui peut mal tourner | Ce qui rattrape |
|---|---|
| Le rechargement du master coupe l'appel `webunmirror` | Le lien reste mémorisé : la page neuve le tire une seconde fois (sans effet si la dalle est déjà rendue) |
| La partie est terminée ailleurs (filet serveur des 4 h) | À chaque relecture de l'ordre, le master libère une duplication que plus aucun ordre vivant ne justifie (`reconcileMirror`) |
| Edge plante pendant la partie | Il est relancé par `edge.ps1` ; l'ordre est toujours vivant, le master revient sur Bar-Man. Sinon, voir la ligne au-dessus |
| Le processus qui tient la dalle a disparu | `webunmirror` le détecte (pid dans le verrou) et rend la dalle lui-même |
| Le PC redémarre en pleine partie | `edge.ps1` efface le verrou au démarrage |
| Verrou oublié pour une raison inconnue | Il est ignoré après 4 h par les chiens de garde, et le processus de tenue s'arrête de lui-même |
| Le staff veut forcer la fin | Gestion du bar > « Fermer le jeu » retire aussi le verrou ; la dalle revient en 2 s |

Les deux chiens de garde existants (`MasterToSlaveIfNoRetroarch.ps1` sur le
master, `EnsureSlaveInput.ps1` sur le slave) traitent un verrou récent comme une
partie RetroArch en cours : ils ne reprennent pas la dalle pendant une partie de
Bar-Man.

### Le miroir logiciel (second chemin, sans script Windows)

La bascule matérielle dépend de scripts copiés à la main sur chaque PC. Pour que
le slave affiche la partie **même sans eux**, le master envoie aussi ce qu'il
dessine au slave, par le backend :

- **Pont :** `/ws/barman` (`backend/src/websocket/barman-bridge.ts`). Une salle
  par table, un master et des slaves, rien en base.
- **Contrôle d'accès :** la connexion n'est acceptée que si l'ordre de lancement
  vivant de la table est une partie de Bar-Man. Hors partie, personne ne peut
  pousser d'image sur un slave.
- **Cadence :** le master envoie une image toutes les 50 ms, environ 2 Ko :
  positions, verres, scores, manettes branchées (`net/frame.ts`). Il envoie aussi
  les calques du lobby et des résultats à chaque changement.
- **Rendu sur le slave :** `/table/in-game` charge `pages/BarManMirror.tsx`, qui
  redessine avec le même moteur et les mêmes calques. Les positions sont
  interpolées entre les deux dernières images, donc l'affichage tourne à
  60 i/s, avec environ 50 ms de retard. Aucun son, aucune manette lue.
- **Bouton « Quitter » :** sur le slave, il est relayé au master, qui applique
  la même règle (lobby seulement, option de la fiche du jeu). C'est aussi ce qui
  rend le bouton utilisable quand la bascule matérielle est active : les
  touchers sur la dalle arrivent au PC du slave.
- **Coupure :** reconnexion automatique. Si le master se tait plus de 3 s, le
  slave affiche « Connexion à l'écran principal… ».

Si la bascule matérielle fonctionne, elle prend le dessus : la dalle montre
l'entrée HDMI du master et l'écran logiciel du slave reste caché derrière.

---

## 3. Les manettes

Toutes les manettes sont branchées en USB sur le **master**. Le jeu les lit par
la Gamepad API du navigateur, à chaque image. Chaque emplacement 1 à 4 de la
Gamepad API correspond à un joueur et à une couleur.

| Joueur | Emplacement | Couleur |
|---|---|---|
| J1 | manette 1 | magenta |
| J2 | manette 2 | cyan |
| J3 | manette 3 | jaune |
| J4 | manette 4 | vert |

Les noms des boutons suivent les **manettes du bar**, en disposition Nintendo : le bouton du bas est marqué B, celui de droite A. Sur une manette Xbox, c'est l'inverse : il faut appuyer sur A pour être prêt.

| Bouton | Lobby | Partie | Résultats |
|---|---|---|---|
| Croix / stick gauche | ◀ ▶ : choisir Bar-Man ou Fantôme | se déplacer | – |
| **B** : bouton du bas (index 0, ou 2) | rejoindre, puis prêt / plus prêt | – | rejouer |
| **A** : bouton de droite (index 1, ou 3) | quitter sa place | – | – |
| START (appui) | rejoindre | – | – |
| **START maintenu 3 s** | **quitter Bar-Man** | **quitter Bar-Man** | **quitter Bar-Man** |

Ce qui est géré :

- **Relevé du repos.** Les axes sont relevés au branchement : une gâchette qui
  repose à -1 ou un stick qui dérive ne fait pas courir un Bar-Man tout seul. Un
  bouton déjà enfoncé au branchement est ignoré jusqu'à son relâchement : un
  START coincé ne ferme pas le jeu. C'est la même leçon que le badge de test des
  manettes (`hooks/useGamepadActivity.ts`).
- **Encodeurs arcade.** Sans mapping standard, la croix est souvent sur un axe
  « hat » (axe 9) : il est décodé aussi.
- **Manette débranchée en pleine partie.** Le joueur s'arrête et sa carte affiche
  `MANETTE ?`. Il reprend dès qu'elle revient sur le même emplacement.
- **Focus.** Chromium ne livre les manettes qu'à une page qui a le focus. Si la
  page l'a perdu, par exemple au lancement de WebCall, elle essaie de le
  reprendre toutes les 2 s.

---

## 4. Les règles

### Commun

- Le labyrinthe est original : 37 x 23 cases de 40 px, symétrique, avec un
  tunnel sur la ligne du milieu. Il n'a **aucun cul-de-sac**, au sens strict :
  aucune case n'a une seule sortie, et surtout aucun recoin n'a une seule
  entrée (aucun couloir « pont » dont la coupure isolerait une zone). Il n'y a
  pas non plus de pilier isolé.
- **Les personnages.** Bar-Man est une tête ronde de barman : couleur du joueur,
  liseré blanc, toque, moustache, nœud papillon, et une bouche qui s'ouvre et se
  ferme quand il avance. Une étiquette J1 à J4 flotte au-dessus de lui. Les
  Spiritueux sont des bouteilles hantées.
- **Mini-verre** (pac-gomme) : 10 pts. Il faut tous les vider pour finir le niveau.
- **Pinte** (super pac-gomme) : 50 pts. Il y en a 4 par niveau, **posées au
  hasard**, une par quart du labyrinthe, jamais dans la zone de départ. Une pinte
  bue **ne revient pas toute seule** : elle ne réapparaît dans son quart que
  lorsque **tous les verres de ce quart ont été bus**. Elle ne revient qu'une
  fois par quart et par niveau, jamais si le niveau est fini. Elle se pose sur
  une case vide du quart, à distance des Bar-Men quand c'est possible, avec un
  petit jingle, et il faut la boire aussi pour finir le niveau.
- **Cercle de shots** : quand une pinte est bue, des verres réapparaissent en
  cercle autour d'elle, sur les cases de couloir déjà vidées situées à 3 cases.
  Un mur coupe le cercle. Ce sont des **verres bonus** : même apparence et
  même valeur (10 pts), mais pas obligatoires pour finir le niveau, et ils
  n'empêchent pas une pinte de revenir dans son quart. Sinon, chaque pinte
  remettait des verres à boire dans des zones déjà nettoyées et rallongeait la
  fin de niveau.
- **Spiritueux effrayés** (règles classiques du genre) : après une pinte, tous
  les Spiritueux sortis deviennent bleus, ralentissent, font demi-tour et errent
  au hasard. Ils clignotent en blanc les 2 dernières secondes. Un bandeau
  « PINTE ! LES SPIRITUEUX ONT PEUR » affiche le décompte en haut. La frayeur
  dure 8 s au niveau 1, puis de moins en moins, jusqu'à 2,5 s minimum.
- **Manger un Spiritueux effrayé** rapporte **400, puis 800, 1 600 et 3 200 pts**
  pour la même pinte, affichés au-dessus de lui. Il n'en reste que les yeux,
  qui rentrent à la cave, et il ressort normal.
- **Vies** : 3 par Bar-Man, plus une vie tous les 10 000 pts. Un Bar-Man touché
  réapparaît 2 s plus tard au départ, intouchable pendant 2 s. **La partie
  continue pour les autres** : on ne remet pas tout le monde au départ.
- **Vitesse** : les Spiritueux vont à 6 cases/s au niveau 1, contre 7,6 pour
  un Bar-Man (79 %). Un Spiritueux piloté par un joueur va à 6,8 cases/s. Tout
  le monde accélère un peu à chaque niveau.
- Les Spiritueux sortent de la cave l'un après l'autre. Ils suivent le **vrai
  plus court chemin** dans le labyrinthe (parcours en largeur depuis leur cible),
  et non plus un « je me rapproche à vol d'oiseau » qui les faisait tourner en
  rond autour des murs. Ils ne rejoignent leur coin que pendant les 4 premières
  secondes d'un niveau, puis ils chassent. Chacun a son caractère :
  **Rhum** fonce droit sur le Bar-Man le plus proche, **Gin** vise 4 cases devant
  lui pour lui couper la route, **Absinthe** chasse mais titube (un carrefour sur
  cinq au hasard), **Tequila** le prend à revers en visant 4 cases derrière lui.
  Au lobby, sans Bar-Man à chasser, ils se promènent d'un point au hasard à un
  autre.

### Coopératif (tous les joueurs sont Bar-Man)

- Les 1 à 4 Bar-Men partagent le labyrinthe et vident les verres ensemble.
- Niveau vidé : +500 pts par Bar-Man en vie, niveau suivant plus rapide, et les
  joueurs éliminés **reviennent avec une vie**.
- La partie s'arrête quand plus aucun Bar-Man n'a de vie. Classement aux points.

### Versus asymétrique (au moins un joueur Fantôme)

- Les joueurs Fantôme pilotent un Spiritueux chacun, dans l'ordre Rhum, Gin,
  Absinthe puis Tequila. Les Spiritueux restants gardent leur IA.
- Un Spiritueux piloté porte le nom et la couleur de son joueur. Il sort de la
  cave tout de suite et marque **300 pts par Bar-Man attrapé**.
- **Les Bar-Men gagnent** s'ils vident le niveau. **Les Fantômes gagnent** s'ils
  leur prennent toutes leurs vies.
- Exemples : 1 contre 1 (+3 IA), 2 contre 2 (+2 IA), 3 Bar-Men contre 1 Fantôme.
  Il faut au moins un Bar-Man.

### Déroulé d'une session

Lobby, puis compte à rebours de 3 s quand tous les joueurs présents sont prêts,
puis la partie, puis les résultats (15 s, ou A pour revenir au lobby). On peut
enchaîner les parties sans jamais quitter le jeu.

---

## 5. Sortie par START maintenu (3 s)

- **Pendant la partie et sur les résultats**, il n'y a aucun bouton « Quitter »
  ni « Retour menu ». Clavier, souris et tactile sont bloqués (écouteurs en
  capture, curseur masqué).
- **Sur le lobby seulement**, un bouton tactile « Quitter » en haut à droite
  permet de sortir sans manette. C'est le seul élément qui échappe au blocage
  du tactile (attribut `data-barman-allow`). Il fait exactement la même sortie
  que START maintenu. Il se touche sur la dalle du **master** : sur celle du
  slave, l'image est celle du master, mais le tactile va au PC du slave.
- **Ce bouton est une option** de la fiche du jeu dans le back-office
  (Contenus > Jeux > Bar-Man) : « Bouton « Quitter » sur le lobby du jeu ».
  Activée, le bouton est là ; désactivée, il disparaît et seul START maintenu
  fait sortir. Elle est activée par défaut (`games.lobby_quit_button`,
  migration 067). Les tables la lisent à l'ouverture du jeu.
- Dès que START est tenu plus de 0,25 s, une jauge discrète apparaît en haut :
  « Maintenir START pour quitter… 3s », avec le décompte et une barre qui se
  remplit. En dessous de 0,25 s, c'est un appui normal (rejoindre), sans jauge.
- Relâcher avant 3 s annule tout. Si plusieurs manettes tiennent START, c'est
  l'appui le plus ancien qui compte.
- À 3 s : « À LA PROCHAINE ! », fin de l'ordre de lancement, dalle rendue au
  slave, retour des deux écrans à l'accueil.

---

## 6. Performances

- Rendu **Canvas 2D** dans un seul canvas 1920x1080. Aucune nouvelle dépendance,
  la page est chargée à la demande (bundle des autres écrans inchangé).
- Le décor néon (halos `shadowBlur`, coûteux) est dessiné **une fois par niveau**
  hors écran. Les verres sont sur un calque où l'on efface une case quand un
  verre est bu. Le panneau des scores n'est redessiné que s'il change. Les
  sprites sont pré-rendus au chargement. À chaque image : quelques `drawImage`.
- La simulation avance par pas fixes de 1/60 s. Mesuré : environ 560 pas par
  milliseconde, soit environ 0,1 ms de calcul par seconde de jeu.
- Aucun son téléchargé : quelques bips synthétisés (WebAudio).
- Mesuré dans Chromium sur un poste de développement : 60 images/s stables. À
  confirmer sur un mini-PC de table.

---

## 7. Fichiers

| Rôle | Fichier |
|---|---|
| Page (lobby, résultats, jauge, blocage des entrées) | `frontend/src/tables/games/barman/pages/BarManPage.tsx` |
| Déroulé (lobby, prêt, compte à rebours, sortie START) | `frontend/src/tables/games/barman/engine/game.ts` |
| Lecture des manettes | `frontend/src/tables/games/barman/engine/pads.ts` |
| Rendu canvas | `frontend/src/tables/games/barman/engine/render.ts` |
| Simulation (règles, IA) | `frontend/src/tables/games/barman/sim/barmanSim.ts` |
| Labyrinthe | `frontend/src/tables/games/barman/sim/maze.ts` |
| Sprites, palette, sons | `frontend/src/tables/games/barman/art/`, `audio/sfx.ts` |
| Mémoire et libération de la duplication | `frontend/src/tables/lib/mirror.ts` |
| Navigation master / slave | `frontend/src/tables/hooks/useLaunchOrder.ts` |
| Écran du slave pendant la partie | `frontend/src/tables/pages/InGamePage.tsx` → `frontend/src/tables/games/barman/pages/BarManMirror.tsx` |
| Miroir logiciel (pont, format des images, connexion) | `backend/src/websocket/barman-bridge.ts`, `frontend/src/tables/games/barman/net/` |
| Calques partagés master / slave | `frontend/src/tables/games/barman/components/Overlays.tsx` |
| Ordre de lancement du jeu web dupliqué | `backend/src/services/tableLaunch.ts` (`MIRROR_WEB_GAMES`) |
| Bascule de la dalle (Windows) | `agent/tables/WebCall.ps1` (`webmirror` / `webunmirror`) |
| Chiens de garde de la dalle | `agent/tables/screen/MasterToSlaveIfNoRetroarch.ps1`, `EnsureSlaveInput.ps1` |
| Nettoyage du verrou au démarrage | `agent/tables/edge-master.ps1` |
| « Fermer le jeu » du back-office | `agent/scripts/close_game.ps1` |
| Catalogue (jeu, jaquette, catégorie) | `docs/migration-066-barman.sql` |
| Option du bouton « Quitter » du lobby | `docs/migration-067-games-lobby-quit-button.sql`, `frontend/src/pages/GameFormPage.tsx`, `backend/src/routes/gameRoutes.ts` |
| Jaquette 1280x720 (WebP) | `frontend/public/covers/bar-man.webp`, générée par `scripts/barman-cover.mjs` |
| Contrôles de la simulation | `scripts/barman-sim-check.ts` (dans `npm run lint`) |

---

## 8. Mise en service

1. **Base** : exécuter `docs/migration-066-barman.sql` puis
   `docs/migration-067-games-lobby-quit-button.sql` dans le SQL Editor
   Supabase. Le jeu est créé en « staging uniquement » : invisible au bar.
2. **PC des tables** : `C:\INVADER\SCRIPTS` n'est **pas** synchronisé par la GPO.
   Il faut copier à la main, à l'emplacement actuel de chaque script :
   - sur chaque **master** : `WebCall.ps1`, `edge-master.ps1` (sous le nom
     `edge.ps1`) et `screen/MasterToSlaveIfNoRetroarch.ps1` ;
   - sur chaque **slave** : `screen/EnsureSlaveInput.ps1` ;
   - sur le serveur de l'agent du bar : `agent/scripts/close_game.ps1`.

   Les tâches planifiées `SlaveToMaster` et `MasterToSlaveDDC` déjà présentes sur
   les slaves sont réutilisées telles quelles.
3. **Essai en staging** : faire pointer **les deux dalles** de la table d'essai sur
   le frontend staging (Gestion du bar > basculer l'URL). Si une seule dalle est
   en staging, l'autre tourne une version qui ne connaît pas Bar-Man. Rappel :
   staging partage la base de la production.
4. **Ouverture au bar** : une fois le code sur `main`, fiche du jeu dans le
   back-office, cocher « Actif ».

### À vérifier sur une vraie table avant l'ouverture

- La bascule HDMI prend quelques secondes d'écran noir sur la dalle du slave,
  comme pour RetroArch.
- Les manettes du parc (pads standard, encodeurs arcade) : chaque emplacement
  doit répondre dans le lobby.
- Edge garde bien le focus après le lancement de WebCall : sinon les manettes ne
  répondent pas. La clé `ForegroundLockTimeout=0` est déjà décrite dans
  `docs/agent-windows-tables-setup.md`.

---

## 9. Tester sans table

- **Démo locale, sans ordre ni bascule** : `http://localhost:5173/table/games/barman?demo=1`
  (`&mute=1` pour couper le son). Le clavier y simule deux manettes. Le clavier
  ne fonctionne qu'en démo et en développement.
  - J1 : flèches, Entrée = A, Retour arrière = B, Échap = START
  - J2 : WASD (ZQSD sur un clavier AZERTY), F = A, G = B, 1 = START
- **Simulation** : `npx tsx scripts/barman-sim-check.ts`. Il vérifie que le
  labyrinthe est connexe, symétrique, sans impasse, sans recoin à une seule
  entrée et sans pilier isolé. Il fait aussi jouer des bots en coop
  et en versus, contrôle les collisions avec les murs et mesure le coût. Il
  vérifie enfin les règles : un Bar-Man immobile est attrapé (les Spiritueux ne
  tournent pas en rond), les 4 pintes sont posées au hasard (une par quart), une
  pinte bue rend les Spiritueux effrayés, et le premier mangé vaut 400 pts. Une
  pinte bue ne revient pas toute seule, mais réapparaît une fois quand son quart
  est vidé de ses verres.
