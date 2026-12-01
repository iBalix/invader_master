/**
 * Moteur de jeu — types partagés (modes quiz / battle / chess)
 */

export type GameMode =
  | 'quiz'
  | 'battle'
  | 'chess'
  | 'blackjack'
  | 'flappybar'
  | 'barinvaders'
  | 'slitherbar'
  | 'tournament';

export type QuizStatus =
  | 'lobby'
  | 'rules'
  | 'announce'
  | 'media'
  | 'question'
  | 'locked'
  | 'reveal'
  | 'leaderboard'
  | 'cinematic'
  | 'pause'
  | 'resuming'
  | 'rewards'
  | 'end';

export type BattleStatus =
  | 'lobby'
  | 'rules'
  | 'round_intro'
  | 'announce'
  | 'question'
  | 'locked'
  | 'verdict'
  | 'reveal'
  | 'round_end'
  | 'pause'
  | 'resuming'
  | 'closing'
  | 'end';

/** échecs : pas de phases de questions, 3 états suffisent (le détail vit dans runtime.chess) */
/**
 * L'attente de confirmation avant le premier coup n'est PAS un statut : elle
 * vit dans `ChessState.readyBy`, la partie etant deja en 'playing' avec une
 * pendule non armee.
 *
 * Un 4e statut avait ete essaye, et il a casse le bar : les dalles tournent en
 * kiosk et gardent leur bundle en cache: celles qui n'avaient pas recharge
 * recevaient un statut inconnu, n'affichaient plus aucun ecran et ne
 * pouvaient plus jouer. Le contrat de statuts doit rester stable.
 */
export type ChessSessionStatus = 'lobby' | 'playing' | 'end';

/**
 * Flappy Bar : les mêmes trois statuts que les échecs, pour la même raison
 * (pas de 4e statut : les dalles en kiosque gardent leur bundle en cache et un
 * statut inconnu les rendrait muettes). Le compte à rebours et la manche en
 * cours vivent dans runtime.flappybar.round, le classement dans lastRound.
 */
export type FlapSessionStatus = ChessSessionStatus;

/** Bar Invaders : mêmes trois statuts, pour la même raison (runtime.barinvaders) */
export type InvSessionStatus = ChessSessionStatus;

/** blackjack : phases d'une manche, le détail vit dans runtime.blackjack */
export type BlackjackStatus =
  | 'lobby'
  | 'intro'
  | 'betting'
  | 'dealing'
  | 'acting'
  | 'dealer'
  | 'payout'
  | 'end';

export type GameStatus = QuizStatus | BattleStatus | ChessSessionStatus | BlackjackStatus;

export type QuestionType = 'qcm' | 'estimation' | 'free_text';

export interface EstimationTier {
  maxGap: number;
  points: number;
}

/** Snapshot d'une question figé dans game_sessions.question_order au démarrage */
export interface QuestionSnapshot {
  id: string;
  type: QuestionType;
  question: string;
  answers: string[];
  correctIndex: number;
  difficulty: string; // Facile | Moyen | Difficile | Impossible
  /** points effectifs : points_override ?? barème difficulté */
  points: number;
  theme: string | null;
  helpAnimator: string | null;
  musicUrl: string | null;
  videoYoutube: string | null; // format legacy "ID?time=SS&duration=SS"
  /**
   * Video uploadee en fichier (questions.video_url, migration 064). Jouee plein
   * ecran pendant la phase 'media', prioritaire sur videoYoutube.
   */
  videoUrl?: string | null;
  /** duree du fichier en secondes (questions.video_duration) */
  videoDurationSec?: number | null;
  imageQuestionUrl: string | null;
  imageAnswerUrl: string | null;
  expectedAnswer: string | null;
  expectedNumber: number | null;
  estimationScoring: EstimationTier[] | null;
  /**
   * Question « Vrai ou faux » (questions.type = 'true_false', migration 060).
   *
   * Dans le snapshot elle reste un QCM a deux reponses ['Vrai', 'Faux'], dans
   * cet ordre et sans melange : scoring, jokers, revelation et console GM la
   * traitent comme n'importe quel QCM, et une dalle kiosk qui tourne encore sur
   * un vieux bundle la joue sans rien connaitre de ce drapeau (meme raison que
   * le contrat de statuts, cf. ChessSessionStatus). Le drapeau ne sert qu'a la
   * mise en scene et a refuser le 50/50, qui donnerait la reponse.
   */
  trueFalse?: boolean;
}

export interface SessionConfig {
  announceMs: number;
  questionMs: number;
  /** HERITE, plus utilise : l'ancien stock de quitte-ou-double. Conserve pour les sessions en base. */
  qdPerPlayer?: number;
  speedBonus: boolean;
  /**
   * Afficher les scores pendant la partie, et pas seulement les positions.
   *
   * A `true` par defaut depuis le retour terrain : un classement sans points ne
   * dit pas si l'ecart se joue a 1 ou a 20, et la salle decroche. Le suspense se
   * fabrique par la cinematique de fin, pas en cachant les chiffres.
   */
  showScores: boolean;
  musicUrl: string | null;
  /**
   * Volumes du projecteur, pilotes par le mixer de la console GM (0 a 1).
   *
   * Ils DOIVENT rester declares ici et whitelistes dans buildPublicState.
   * Avant, ils n'existaient qu'au frontend : la console les enregistrait bien en
   * base (set-config fait un spread), mais la vue publique les filtrait, donc
   * l'ecran projo lisait un `?? 0.35` eternel. Resultat, le mixer ne faisait
   * rien du tout et la console reaffichait 35/80 a chaque rechargement.
   */
  musicVolume: number;
  sfxVolume: number;
  /**
   * Volume du media DE LA QUESTION : extrait de blindtest et clip YouTube.
   *
   * Canal distinct de musicVolume, qui ne pilote que la musique d'ambiance.
   * L'extrait etait joue par un <audio> nu, donc a 100 % sans reglage possible,
   * alors que c'est precisement le son que la salle ecoute.
   */
  mediaVolume: number;
  wifiSsid: string;
  wifiPassword: string;
  pauseText: string;
  endWinnerText: string;
  endTextFinal: string;
  /** nom du quiz, injecté à la création de session (affichages) */
  quizName?: string;
  // --- champs battle (présents seulement en mode battle) ---
  /** grâce de réponse après la fin de question (retour terrain : 4 s) */
  graceMs?: number;
  /** durée de l'écran "MANCHE N" */
  roundIntroMs?: number;
  /** durée d'une page de classement général (rotation hors top 3) */
  standingsPageMs?: number;
  /** durée du fondu de fin (stop) */
  fadeOutMs?: number;
  /** taille de la finale (top N du général) */
  finalSize?: number;
  /** proportion de bonnes réponses des bots */
  botAccuracy?: number;
  /**
   * Partie de TEST : aucune question n'est consommée en base.
   *
   * En battle, une question posée est definitivement retiree du stock
   * (`battle_questions.used_at`). Une repetition de test brulait donc du stock
   * pour de bon, et le seul recours etait de tout remettre en circulation, ce
   * qui ressuscitait aussi les questions des vraies soirees. Avec ce drapeau,
   * la question n'est exclue que pour la duree de la session.
   */
  testMode?: boolean;
}

export const DEFAULT_CONFIG: SessionConfig = {
  announceMs: 8000,
  // fenetre de reponse d'un QCM ; les types a saisie (estimation, reponse
  // libre) recoivent un rab via NON_QCM_EXTRA_MS (cf. questionWindowMs)
  questionMs: 20000,
  speedBonus: true,
  showScores: true,
  // valeurs de depart du mixer projo : celles que l'ecran appliquait en dur
  musicVolume: 0.35,
  sfxVolume: 0.8,
  mediaVolume: 0.9,
  musicUrl: null,
  wifiSsid: 'INVADER BAR',
  wifiPassword: '',
  pauseText: 'Le Top 3 bénéficie de -10% au bar !',
  endWinnerText: 'Félicitations à #winner# qui remporte un Cocktail signature !',
  endTextFinal: 'Merci à tous et à très vite au Invader !',
};

export const DEFAULT_BATTLE_CONFIG: SessionConfig = {
  ...DEFAULT_CONFIG,
  // l'ecran de categorie du legacy : trois secondes, le decompte 3-2-1 des
  // la premiere et son son avec lui (first_3_sec.mp3, 3,0 s)
  announceMs: 3000,
  questionMs: 15000,
  speedBonus: false,
  quizName: 'Battle Royale',
  graceMs: 4000,
  // 12 s, la duree du legacy : l'intro de manche raconte trois temps (le
  // titre, les categories, les combattants). A 5 s, l'ecran en etait encore au
  // deuxieme quand le moteur enchainait sur l'annonce : les deux se
  // chevauchaient.
  roundIntroMs: 12_000,
  standingsPageMs: 10000,
  fadeOutMs: 5000,
  finalSize: 10,
  botAccuracy: 0.3,
};

export type SpecialQuestion = 'double' | 'quitte_double' | 'shot' | 'goodies';

// ---------------------------------------------------------------------------
// Jokers
//
// Trois jokers, gagnes en jouant (tirage a la revelation, pondere par la
// position au classement : les derniers gagnent plus souvent) ou donnes par le
// GM. Remplacent l'ancien "quitte ou double" unique, qui ne faisait rien perdre
// sur une mauvaise reponse et n'etait donc pas une decision.
//
// Les constantes ci-dessous sont LES reglages d'equilibrage, valides par
// simulation Monte-Carlo (40 joueurs, 30 questions, ~115 jokers par partie avec
// le profil retenu). A ajuster ici apres les premieres soirees, rien d'autre a
// toucher.
// ---------------------------------------------------------------------------

export type JokerType = 'all_in' | 'audience' | 'fifty';

export const JOKER_TYPES: JokerType[] = ['all_in', 'audience', 'fifty'];

/** jokers en main au maximum ; au-dela, plus de tirage */
export const JOKER_HAND_MAX = 2;
/** chance de tirage par bonne reponse = BASE + SLOPE x percentile (0 = leader, 1 = dernier) */
export const JOKER_DRAW_BASE = 0.05;
export const JOKER_DRAW_SLOPE = 0.25;
/** ponderation des types au tirage : le plus doux est le plus frequent */
export const JOKER_WEIGHTS: Record<JokerType, number> = { fifty: 40, audience: 30, all_in: 30 };
/**
 * All-In : multiplicateur des points en cas de bonne reponse (la mauvaise
 * reponse coute toujours la valeur de la question). Passe de 3 a 2 en
 * octobre 2026, a la demande de Romain.
 * Miroir cote ecrans : ALL_IN_MULTIPLICATEUR dans gameClient.ts.
 */
export const ALL_IN_MULTIPLICATEUR = 2;

/**
 * Serie de bonnes reponses : a partir de la STREAK_BONUS_FROM-ieme consecutive,
 * chaque bonne reponse rapporte +1. Pas un joker : toujours actif.
 */
export const STREAK_BONUS_FROM = 5;

/**
 * Bonus de rapidite, par place : le 1er prend 2 points, les 2e et 3e 1 point.
 * Recompenser les trois fait vivre le podium a 40 joueurs, mais etre LE plus
 * rapide doit rester au-dessus du lot, sinon la course perd son enjeu.
 * Le nombre de places recompensees est la longueur de ce tableau.
 */
export const SPEED_BONUS = [2, 1, 1];

/**
 * Ejection automatique : un joueur sans reponse a AFK_MISS_LIMIT questions
 * CONSECUTIVES est passe en 'afk'. Il sort du classement, du percentile des
 * jokers et du comptage ; son pseudo est libere. S'il revient, son ecran lui
 * redemande un pseudo comme a un nouveau venu.
 */
export const AFK_MISS_LIMIT = 5;

/**
 * Battle : chronologie de la revelation, miroir EXACT de gameClient.ts (les
 * deux fichiers doivent bouger ensemble).
 *
 * Calee sur le legacy (showQuestionResult puis showEliminationScreen) : la
 * bonne reponse reste seule SIX secondes avant l'ecran des survivants, puis
 * deux secondes de compteur avant le premier nom. Le portage enchainait tout
 * en quatre secondes et l'animateur trouvait que « les elimines apparaissent
 * de maniere tres brutale ».
 */
/** instant ou l'ecran des survivants prend le cadre (compteur + noms) */
export const BR_REVEAL_SURVIVANTS_MS = 10_600;
export const BR_REVEAL_PREMIER_NOM_MS = 12_600;
export const BR_REVEAL_PAS_MS = 600;
/**
 * Apres le dernier nom, le legacy laissait le compteur UNE seconde et demie,
 * puis le faisait disparaitre en fondu avant que le vainqueur n'apparaisse
 * (fadeOut 600 ms, fadeIn 800 ms).
 */
export const BR_VAINQUEUR_APRES_MS = 1_600;
/** instant ou le compteur cede la place au vainqueur de manche */
export function brVainqueurMs(nbElimines: number): number {
  return (
    BR_REVEAL_PREMIER_NOM_MS +
    Math.max(0, nbElimines - 1) * BR_REVEAL_PAS_MS +
    BR_VAINQUEUR_APRES_MS
  );
}
/**
 * Temps de l'ecran vainqueur avant la fin de manche automatique : les neuf
 * secondes du legacy, ou le bouton « Afficher fin manche » restait grise tout
 * ce temps. La fanfare (5,6 s) se joue en entier.
 */
export const BR_VAINQUEUR_DUREE_MS = 9_000;

/**
 * Verrou de la revelation : l'animateur ne peut pas passer a la suite tant
 * que le dernier nom n'est pas tombe. Fonction du nombre d'elimines, et plus
 * une constante : a dix elimines la sequence dure cinq secondes de plus qu'a
 * un seul, et un verrou fixe laissait couper les derniers noms.
 */
export function brRevealVerrouMs(nbElimines: number): number {
  return BR_REVEAL_PREMIER_NOM_MS + Math.max(0, nbElimines - 1) * BR_REVEAL_PAS_MS + 1_000;
}

/**
 * Ecran TOP 20 / 10 / 5 / 3 : il se joue au LANCEMENT de la question suivante,
 * avant la categorie, comme dans le legacy (showTopScreen : 4 s, fondu d'une
 * seconde, 200 ms de marge). Le portage le plaquait au milieu de la
 * revelation, juste apres les elimines, puis revenait aux elimines.
 */
export const BR_TOP_MS = 5_200;

/**
 * Question audio : l'extrait joue seul ce temps avant que la question ne
 * s'affiche (mise en scene cote ecrans). La fenetre de reponse est allongee
 * d'autant pour ne pas manger le temps de jeu. Miroir de AUDIO_PREROLL_MS
 * cote frontend (gameClient.ts).
 */
export const AUDIO_PREROLL_MS = 10_000;

/**
 * Duree minimale de la phase reveal. Cote joueur, une sequence personnelle
 * (verdict -> serie -> jokers) se joue apres la revelation ; le GM ne peut pas
 * lancer la suite avant la fin, sinon la question suivante court-circuite la
 * sequence. La console affiche un compte a rebours sur le bouton.
 */
export const REVEAL_MIN_MS = 16_000;

/** un joker joue sur une question */
export interface JokerPlay {
  playerId: string;
  pseudo: string;
  type: JokerType;
  /**
   * donnees propres au joker, restituees au joueur apres un refresh :
   * fifty -> { removed: number[] } ; audience -> { counts: number[]; total: number }
   */
  data?: Record<string, unknown>;
}

/** un joker gagne (tirage a la revelation, ou don du GM) */
export interface JokerAward {
  playerId: string;
  pseudo: string;
  type: JokerType;
  source: 'draw' | 'gm';
}

export interface FreeTextVerdict {
  accepted: boolean;
  source: 'exact' | 'fuzzy' | 'ai' | 'gm' | 'none';
}

export interface PlayerResult {
  answered: boolean;
  correct: boolean;
  points: number;
  /** joker all-in arme sur cette question */
  allIn: boolean;
  /** serie de bonnes reponses APRES cette question (0 si cassee) */
  streak: number;
  /** serie AVANT cette question : permet d'afficher "serie de N brisee" */
  streakBefore: number;
  /** true si la serie a rapporte le +1 (>= STREAK_BONUS_FROM) */
  streakBonus: boolean;
  /** valeur donnée (estimation / texte) pour affichage */
  value?: string | number;
  gap?: number;
}

export interface RevealData {
  cancelled?: boolean;
  correctIndex?: number;
  correctAnswer?: string;
  expectedNumber?: number;
  expectedAnswer?: string;
  /** répartition des réponses QCM en % (index -> %) */
  percents?: number[];
  answeredCount: number;
  results: Record<string, PlayerResult>; // clé = pseudo
  /**
   * Podium de rapidite : les 3 QCM corrects les plus rapides, +1 chacun.
   * `fastest` reste servi (= fastestTop[0]) pour les consommateurs annexes.
   */
  fastestTop?: Array<{ pseudo: string; elapsedMs: number; bonus: number }>;
  fastest?: string | null;
  /** jokers gagnes a cette revelation (tirages + dons GM), pour le projecteur */
  jokerAwards?: Array<{ pseudo: string; type: JokerType }>;
  /** top estimations [{pseudo, value, gap, points}] */
  bestEstimations?: Array<{ pseudo: string; value: number; gap: number; points: number }>;
  special?: SpecialQuestion | null;
}

export interface StandingEntry {
  pseudo: string;
  score: number;
  position: number;
  positionChange: number; // >0 = monte
  device: string;
}

export interface RewardsData {
  fastest: { pseudo: string; avgMs: number } | null;
  bestRatio: { pseudo: string; correct: number; answered: number } | null;
  bestStrike: { pseudo: string; strike: number } | null;
  bonnetDane: { pseudo: string; correct: number; answered: number } | null;
  revealed: number; // nombre de mentions déjà dévoilées (auto-avance)
}

// ---------------------------------------------------------------------------
// Runtime battle royale
// ---------------------------------------------------------------------------

/** élément de la file de tirage (snapshot propre, réponses non mélangées) */
export interface BattleQueueItem {
  id: string; // battle_questions.id
  question: string;
  answers: string[];
  correctIndex: number;
  difficulty: string;
  theme: string;
  helpStory: string;
}

export interface BattleEliminatedEntry {
  playerId: string;
  pseudo: string;
  /** temps de réponse sur la question fatale (tiebreak finale), null = timeout */
  elapsedMs: number | null;
  /** place de manche partagée du groupe (survivants après + 1) */
  rank: number;
}

export interface BattleVerdictPending {
  playerId: string;
  pseudo: string;
  reason: 'wrong' | 'timeout';
  choice: number | null;
  elapsedMs: number | null;
  /** décision GM : 'correct' = bonne réponse (survit + point), 'revived' = repêché (survit sans point) */
  overturned?: 'correct' | 'revived' | null;
}

export interface BattleRevealData {
  cancelled?: boolean;
  correctIndex?: number;
  correctAnswer?: string;
  answeredCount: number;
  eliminated: Array<{ pseudo: string; reason: 'wrong' | 'timeout' }>;
  repechage: boolean;
  endRoundTie?: boolean;
  survivorsBefore: number;
  survivorsAfter: number;
  /** palier franchi à cette question (20/10/5/3), pour le bandeau "PLUS QUE X !" */
  milestone: number | null;
  correctPseudos: string[];
  /**
   * FINALE : les finalistes déjà éliminés AVANT cette question. L'écran de la
   * manche finale du legacy affichait la grille des dix, cartes grisées pour
   * les sortis des questions précédentes, et passait au rouge une par une
   * celles de la question en cours.
   */
  outBefore?: string[];
  /**
   * Manche remportée : le dernier debout, quelle que soit la manche. Le legacy
   * remplaçait le compteur par « MANCHE REMPORTÉE PAR X » dès qu'il ne restait
   * qu'un survivant, pas seulement en finale.
   */
  roundWinner?: string;
  /** finale gagnée : l'advancer enchaîne automatiquement sur end */
  victory?: boolean;
}

export interface BattleStandingEntry {
  playerId: string;
  pseudo: string;
  score: number;
  position: number;
  positionChange: number;
  qualifiedForFinal: boolean;
  isSpectator: boolean;
  device: string;
}

export interface BattleRoundResult {
  roundNumber: number;
  entries: Array<{ pseudo: string; rank: number; bonus: number; survived: boolean }>;
}

export interface BattleRuntime {
  roundNumber: number; // 0 avant la première manche
  roundQuestionCount: number;
  isFinal: boolean;
  /** file de tirage par difficulté (aperçu + réordonnancement GM) */
  queue: Record<string, BattleQueueItem[]>;
  /** ids retirés de la file par le GM : ne pas re-piocher cette session */
  excludedIds: string[];
  /** un groupe par question résolue de la manche courante (append-only) */
  eliminationGroups: BattleEliminatedEntry[][];
  verdict?: {
    computing: boolean;
    questionIndex: number;
    pending: BattleVerdictPending[];
    correctPlayerIds: string[];
    correctPseudos: string[];
    answeredCount: number;
    survivorsBefore: number;
    repechage: boolean;
  };
  reveal?: BattleRevealData;
  /** dernier palier déjà annoncé (évite de rejouer un bandeau) */
  lastMilestone?: number | null;
  roundResult?: BattleRoundResult;
  generalStandings?: BattleStandingEntry[];
  lastGeneralPositions?: Record<string, number>; // pseudo -> position (flèches)
  /** classement final précalculé quand la finale se termine */
  finalStandings?: BattleStandingEntry[];
  winner?: { playerId: string; pseudo: string } | null;
  /** posé par show-results quand la finale est jouée : reveal → end automatique */
  victoryPending?: boolean;
  /**
   * Posé par show-results quand un joueur remporte la manche : le reveal
   * expire vers la fin de manche tout seul. Le legacy n'offrait plus que
   * « Afficher fin manche » dans ce cas, il n'y a rien d'autre à faire.
   */
  roundWonPending?: boolean;
  /**
   * FINALE : les finalistes dans l'ordre de qualification (le
   * `finalRoundStartOrder` du legacy). Sert la grille des dix de l'écran
   * d'élimination de la manche finale.
   */
  finalRoster?: string[];
  /**
   * Palier (TOP 20/10/5/3) franchi à la dernière révélation, EN ATTENTE : il
   * s'affichera au lancement de la question suivante, comme le legacy.
   */
  pendingMilestone?: number | null;
  /** palier affiché pendant l'annonce EN COURS (avant la catégorie) */
  announceMilestone?: number | null;
  /**
   * Repli de difficulté de la question en cours : la difficulté voulue était
   * épuisée, une autre a été servie plutôt que de bloquer la partie. Affiché
   * à l'animateur.
   */
  fallback?: { voulu: string; servi: string } | null;
}

/** runtime jsonb de game_sessions */
export interface SessionRuntime {
  /** jokers joues, par index de question */
  jokerPlays?: Record<string, JokerPlay[]>;
  /** jokers gagnes, par index de question (tirage du reveal + dons GM) */
  jokerAwards?: Record<string, JokerAward[]>;
  /** question spéciale GM pour la question en cours */
  special?: SpecialQuestion | null;
  reveal?: RevealData;
  standings?: StandingEntry[];
  lastStandings?: Record<string, number>; // pseudo -> position (pour flèches)
  cinematic?: { step: number; ranks: StandingEntry[] };
  judge?: {
    running: boolean;
    verdicts: Record<string, FreeTextVerdict>; // clé = playerId
  };
  rewards?: RewardsData;
  endTexts?: { winnerText: string; endText: string };
  /** état du mode battle (absent en mode quiz) */
  battle?: BattleRuntime;
}

export interface SessionRow {
  id: string;
  mode: GameMode;
  status: GameStatus;
  previous_status: string | null;
  join_code: string;
  quiz_id: string | null;
  config: SessionConfig;
  question_order: QuestionSnapshot[];
  current_question_index: number;
  phase_started_at: string | null;
  phase_ends_at: string | null;
  runtime: SessionRuntime;
  state_version: number;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
}

export interface PlayerStats {
  strike: number;
  bestStrike: number;
  correctCount: number;
  answerCount: number;
  totalTimeMs: number; // cumul elapsed_ms des bonnes réponses (tiebreak)
  /** points donnés à la main par le GM (préservés par les rebuilds) */
  manualPoints?: number;
  /** battle : cumul des bonus de fin de manche (préservés par les rollbacks) */
  roundBonusPoints?: number;
  /**
   * Questions consécutives sans réponse (quiz). NON reconstructible depuis
   * game_answers : une non-réponse ne laisse aucune trace. Préservé par le
   * spread des rebuilds, décrémenté explicitement au rollback via lastMissQi.
   */
  missStreak?: number;
  /**
   * Dernier index de question ayant compté un miss : marqueur d'idempotence.
   * Un reveal rejoué après un crash partiel réécrirait les stats des
   * non-répondants (jamais dans alreadyJudged) et compterait deux fois la
   * même question sans lui.
   */
  lastMissQi?: number | null;
  /**
   * Derniere serie cassee (quiz) : longueur avant la casse et question qui l'a
   * cassee. Permet au GM de la rendre (action 'restore-streak') quand la casse
   * vient d'un bug de telephone ou de table. Effacee une fois rendue.
   */
  strikePerdue?: { qi: number; valeur: number } | null;
  /**
   * Questions dont la casse de serie a ete annulee par le GM. Le rebuild
   * (rollback) ne remet pas le strike a 0 sur ces questions-la, sinon la serie
   * rendue serait reperdue a la premiere question annulee.
   */
  strikeRendus?: number[];
}

export interface PlayerRow {
  id: string;
  session_id: string;
  pseudo: string;
  pseudo_norm: string;
  device: string;
  player_token: string;
  score: number;
  /**
   * spectator : battle uniquement, non qualifié pour la finale (définitif).
   * afk : quiz uniquement, éjecté pour non-réponse (AFK_MISS_LIMIT) ; reste
   * visible du GM et signalable au joueur, contrairement à removed.
   */
  status: 'active' | 'eliminated' | 'waiting' | 'removed' | 'spectator' | 'afk';
  /** main de jokers (JOKER_HAND_MAX au plus). Les vieux jsonb {qdLeft} sont ignores. */
  bonuses: { jokers?: JokerType[] };
  stats: PlayerStats;
  joined_at: string;
  last_seen_at: string;
}

export interface AnswerRow {
  id: string;
  session_id: string;
  player_id: string;
  question_index: number;
  answer: { choice?: number; number?: number; text?: string };
  elapsed_ms: number | null;
  bonus: string | null;
  is_correct: boolean | null;
  points_awarded: number | null;
  ai_verdict: FreeTextVerdict | null;
  created_at: string;
}

export const DIFFICULTY_POINTS: Record<string, number> = {
  Facile: 1,
  Moyen: 2,
  Difficile: 3,
  Impossible: 4,
};

/** tolérance réseau sur la deadline de réponse (ms) */
export const ANSWER_GRACE_MS = 2500;
