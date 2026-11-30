# Soli Bar : le Solitaire du comptoir

Cinquième jeu maison des tables tactiles, après les échecs, le blackjack,
Flappy Bar et Bar Invaders. C'est le Solitaire classique (Klondike), aux
couleurs du bar avec une touche pixel. Il se joue **seul, sur sa dalle, au
toucher uniquement** (pas de clavier ni de joystick, comme Bar Invaders). Un
**classement du bar au nombre de coups** pousse les clients à faire mieux que
les autres.

- Route : `/table/games/solibar` (plein écran, sans lobby)
- Code front : `frontend/src/tables/games/solibar/`
- Code back : `backend/src/games/solibar/` et `backend/src/routes/solibarPublic.ts`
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
| Indices | **Illimités, mais chaque indice coûte 5 coups** (règle affichée dans la pop-up de présentation ; le bouton s'appelle simplement « Indices »). La pénalité est inscrite au journal de la partie : le serveur la recompte au rejeu, elle ne peut pas être contournée. Montre un coup utile **sans le jouer** : la carte à jouer pulse en jaune, sa destination en cyan (ou le talon s'il faut piocher). À la toute fin, quand plus aucune carte n'est cachée et que la pioche est vide, les cartes montent seules aux fondations : il n'y a plus rien à jouer. |
| Partie bloquée | Quand plus aucun coup utile n'existe, même en faisant défiler toute la pioche, un écran « Plus aucun coup possible » l'annonce, puis une **nouvelle donne part automatiquement** au bout de 6 s (ou tout de suite avec le bouton). Une partie bloquée n'entre pas au classement. |
| Coups | Chaque pioche, recyclage ou déplacement compte pour un coup (la montée automatique de la fin aussi), et chaque indice en ajoute 5. |
| Classement | À la fin d'une partie gagnée, le joueur entre son pseudo. Il entre au **classement du bar, au nombre de coups : le moins de coups gagne, le temps ne compte pas** (il est affiché en information). Un pseudo n'y figure qu'une fois, avec sa meilleure partie. À égalité de coups, le plus ancien passe devant. |
| Garde-fous | « Quitter » et « Nouvelle partie » demandent un second appui si une partie est entamée (le bouton passe au rouge : « Confirmer ? »). Après 5 min sans aucun geste, retour à la veille. |

La barre du haut affiche **Indice** (violet) et **Nouvelle partie** (magenta) à
gauche, deux boutons de même taille, et **Quitter** à droite. Entre les deux, le
logo, les coups, le temps et le record du bar (nombre de coups et pseudo) sont
répartis à espaces égaux sur toute la largeur.

**Coup « utile »** (indice et détection de blocage, `findHint` / `isStuck`
dans `soliRules.ts`), par ordre de priorité :
1. monter une carte aux fondations ;
2. déplacer une pile qui découvre une carte cachée ;
3. sortir la carte du dessus de la défausse ;
4. dégager une carte qui peut monter ;
5. piocher vers une carte jouable du talon ;
6. déplacer une pile pour libérer une place à une carte en attente.

En dernier recours, on peut redescendre une carte d'une fondation pour
débloquer la suite. Les allers-retours d'une pile entre deux colonnes ne
comptent pas. Testé sur 300 donnes en ne jouant que les indices : jamais de
boucle, 91 victoires.

## Contrôles (tactile uniquement)

Aucun coup automatique : c'est le joueur qui déplace.

- **Toucher une carte, puis sa destination** : la carte (ou la pile qu'elle
  entraîne) se soulève, encadrée de jaune. On touche ensuite la colonne ou la
  fondation visée, sur une carte ou sur un emplacement vide. Toucher à nouveau
  la carte soulevée la repose. Toucher une autre carte qui n'est pas une
  destination possible la saisit à la place.
- **Glisser une carte** (ou une pile) jusqu'à sa destination. Un dépôt refusé
  la renvoie à sa place.
- **Toucher le talon** : piocher, ou recycler la défausse quand le talon est vide.

La souris marche aussi (utile en développement). Le pseudo de fin de partie
se tape avec le clavier tactile du système de la dalle.

## Le classement, et pourquoi on ne peut pas tricher

Le jeu tourne entièrement sur la dalle ; le serveur n'intervient que deux fois,
sans session ni état en base (`backend/src/games/solibar/soliFlow.ts`) :

1. **Donne signée** (`POST /public/solibar/deal`) : le serveur tire la graine
   du mélange et la signe (HMAC). Une dalle ne peut donc pas choisir une donne
   facile. Le ticket vaut 6 h. La clé est dérivée de
   `SUPABASE_SERVICE_ROLE_KEY` : aucune variable d'environnement à ajouter, et
   une partie en cours survit à un redéploiement.
2. **Record** (`POST /public/solibar/records`) : la dalle envoie la graine, le
   ticket, son pseudo et le **journal de la partie** (un code court par coup).
   Le serveur **rejoue la partie** avec la même copie des règles, exige une
   victoire et **compte lui-même les coups** : le nombre annoncé par la dalle
   n'est jamais cru. Un ticket n'enregistre qu'une partie.
3. Lecture du classement : `GET /public/solibar/records?limit=10`.

Les règles (`soliRules.ts`) existent en deux copies identiques, front et back,
comme les simulations de Flappy Bar et Bar Invaders : `scripts/check-flap-sim.js`
(lancé par `npm run lint`) vérifie qu'elles ne divergent pas.

Le classement réutilise la table commune `game_records` (migration 051, mode
`solibar`, unité `coups`). `backend/src/games/records.ts` gagne une option
`better: 'low'` (le plus petit score gagne). Les autres jeux gardent le
comportement par défaut, inchangé. Le tableau affiché est le `BarRecordsPanel`
des autres jeux, et la dalle se met à jour en direct (canal `solibar:records`).

Si le serveur est injoignable au moment de la donne, la dalle donne elle-même
et la partie se joue normalement, mais **hors classement** (c'est indiqué à la
fin).

## Direction artistique et animations

- **DA du bar** : palette des tables (violets profonds, magenta, cyan,
  lavande), boutons `ArcadeButton` comme les lobbys, sans halo néon.
- **Touche pixel** : logo, compteurs et index des cartes en Press Start 2P,
  grille de pixels sur le tapis, dos des cartes avec l'Invader du bar en pixel
  art, et figures « du comptoir » en pixel art : **Valet = pinte, Dame =
  cocktail, Roi = couronne** (index V, D, R).
- Cartes dessinées en SVG (`art/SoliCardFace.tsx`). Le « 10 » est compressé
  pour tenir dans le coin.
- Animations, toutes ponctuelles :
  - les cartes glissent sur une courbe douce et se soulèvent pendant le trajet ;
  - le retournement est un vrai pivot 3D, joué pendant le trajet : une carte
    piochée **se retourne en glissant du talon vers la défausse, de gauche à
    droite** ;
  - la distribution part du talon en cascade ;
  - une carte qui arrive sur une fondation fait un rebond avec un éclat cyan ;
  - la carte saisie se soulève, la carte glissée s'incline sous le doigt, un
    coup refusé fait trembler la carte ;
  - l'écran de fin entre en rebond, avec des confettis.

## Légèreté (mini-PC des tables, émulateurs)

- Zéro nouvelle dépendance. Les sons sont synthétisés en WebAudio (aucun
  fichier). Les confettis viennent de `canvas-confetti`, déjà utilisé par
  Flappy Bar.
- Le dos des cartes est **une seule image de fond** partagée par les 52 cartes.
  La face d'une carte n'est dessinée qu'à partir du moment où elle a été
  retournée une fois.
- Rendu **événementiel** : aucune boucle d'animation permanente. Les cartes
  sont mémoïsées : un coup ne redessine que celles qui bougent. Le glisser
  déplace directement les nœuds DOM, sans aucun rendu React. Les 52 cartes
  gardent un ordre fixe dans la page (l'empilement passe par `z-index`) : une
  carte qui change de pile ne « téléporte » jamais. Le chrono écrit son texte
  dans le DOM une fois par seconde.
- Plein écran adaptatif : la taille des cartes se calcule à partir de la place
  disponible, en 16:9 comme en 4:3. Une colonne trop longue se resserre. Sous
  1280 px de large, la barre du haut passe en icônes seules.
- Mode réduit (`?perf=lite`, mini-PC faibles, `prefers-reduced-motion`) :
  aucune animation, les cartes se posent net.

## Tests effectués

1. **Règles** (`scripts/check-solibar.ts`, dans `npm run lint`) :
   - Donne : 52 cartes distinctes, même graine = même donne.
   - Règles unitaires : fondations, colonnes, Roi sur colonne vide,
     retournement, pioche et recyclage, victoire, fin automatique.
   - Bot glouton sur 300 donnes : aucune carte perdue ni dupliquée.
   - Cartes toujours dans l'écran en 16:9 et en 4:3.
   - **Indice et blocage** :
     - une position bloquée est reconnue, une carte jouable dans la pioche la
       débloque ;
     - un bot qui ne joue que les indices finit toujours (victoire ou blocage
       détecté), sans jamais tourner en rond.
   - **Journal** : 5 parties gagnées, encodées puis rejouées, retombent sur le
     même état et le même nombre de coups. Un journal trafiqué, tronqué, ou
     rejoué sur une autre graine est refusé.
2. **Copies identiques** des règles front et back (`check-flap-sim.js`).
3. **API du classement** (Express réel, base simulée injoignable) :
   - ticket falsifié et graine changée : 400 ;
   - partie non terminée et coup illégal injecté : 422 ;
   - pseudo invalide : 400 ;
   - partie valide : elle passe toutes les vérifications et atteint l'écriture
     en base ;
   - une base injoignable laisse le joueur **réessayer** avec le même ticket.
4. **Navigateur** (Chromium, Playwright), serveur simulé, en 1920x1080 et
   1024x768 :
   - partie entière gagnée **au toucher, carte puis destination** (graine 4,
     112 coups) ;
   - pseudo saisi, puis envoi au serveur vérifié : graine, ticket, pseudo et
     journal de 112 coups ;
   - classement affiché avec la ligne du joueur et son rang ;
   - ordre des boutons Indice | Nouvelle partie | Quitter, les deux premiers de
     même taille ;
   - barre du haut sans grand vide : blocs répartis à espaces égaux, contenu
     des boutons centré, en 16:9 et en 4:3 ;
   - Indice : la carte et sa destination s'allument, aucune carte ne bouge,
     et le compteur de coups prend +5 à chaque indice (5, puis 10) ;
   - rejeu serveur : deux indices dans le journal = +10 coups recomptés ;
   - partie bloquée rejouée au toucher (44 coups) : écran « Plus aucun coup
     possible », puis nouvelle donne automatique ;
   - retournement de la pioche vérifié image par image, sur des pioches
     successives (de gauche à droite à chaque carte) ;
   - aucune erreur JavaScript.
5. **Coût au repos**, partie en cours, 10 s sans toucher : **≈ 0,2 % de CPU**
   (un recalcul de style par seconde, celui du chrono).
6. `npm run lint` (contrôles des jeux + tsc back et front) et `vite build`
   passent.

**Pas encore testé :**
- sur une vraie dalle (toucher réel, clavier tactile du système pour le pseudo) ;
- l'écriture réelle dans `game_records` : je n'ai pas eu accès à la base
  depuis mon environnement. À vérifier sur staging : gagner une partie,
  entrer un pseudo, voir la ligne apparaître.

## Mise en service

1. Appliquer `docs/migration-059-solibar.sql` dans le SQL Editor Supabase. La
   migration 058 doit être appliquée avant. Le classement n'a besoin d'aucune
   migration : il utilise `game_records`, qui existe déjà.
2. Pousser `staging` : backend et frontend se redéploient. Le jeu apparaît
   alors **uniquement sur les tables de staging**, catégorie « Jeux entre
   tables ».
   - Attention : staging partage la base de production. Un record enregistré
     pendant les essais est un vrai record. Il se supprime dans Supabase :
     table `game_records`, mode `solibar`.
3. Une fois validé : pousser sur `main`, puis dans le back-office (fiche du
   jeu), décocher « staging uniquement » et cocher « actif ».

Pour la recette : `?seed=4` rejoue une donne précise (elle se gagne, mais reste **hors classement**, puisqu'elle n'est pas signée par le
serveur), et `?perf=lite` force le mode réduit.
