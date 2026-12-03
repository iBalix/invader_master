/**
 * Tournoi (gestionnaire d'événements) : types du module.
 *
 * Un tournoi est une session du moteur commun (mode 'tournament'). Comme aux
 * échecs, les statuts de session restent lobby / playing / end : la
 * sous-phase (inscriptions, ronde en cours, fin de ronde, final) vit dans
 * runtime.tournament.phase. Un statut inconnu rendrait muet tout bundle
 * resté en cache (leçon des échecs).
 *
 * L'état est AUTONOME : l'advancer du moteur est synchrone et ne peut pas
 * lire game_players. Le roster porte donc tout ce qu'il faut pour apparier.
 * game_players ne sert qu'au jeton du téléphone et à l'unicité du pseudo.
 */

import { DEFAULT_CONFIG, type SessionRow } from '../types.js';

// ---------------------------------------------------------------------------
// Configuration (figée à la création depuis le modèle)
// ---------------------------------------------------------------------------

export type TournamentFormat = 'swiss' | 'waves';
export type TournamentGameId = 'chess' | 'mariokart' | 'smash';
/** salves : voisins au classement, ou tirage au sort */
export type WaveGrouping = 'swiss' | 'random';
/** premier tour de la phase finale */
export type BracketSeeding = 'seeded' | 'random';
/** best_of : le match s'arrête dès qu'un joueur a la majorité ; all : toutes les parties */
export type MatchDecide = 'best_of' | 'all';
/** barème appliqué au résultat du match, ou à chaque partie */
export type MatchScoring = 'match' | 'game';
/** floater : l'exempt attend un joueur libéré ; points : il est crédité d'office */
export type ByePolicy = 'floater' | 'points';

export interface TournamentPoints {
  win: number;
  draw: number;
  loss: number;
  /** victoire par forfait (adversaire parti avant de jouer) */
  forfeit: number;
  /** exempt crédité d'office (politique 'points' ou exempt accordé par le GM) */
  bye: number;
}

export interface TournamentConfig {
  title: string;
  templateId: string | null;
  templateName: string | null;
  format: TournamentFormat;
  game: TournamentGameId;
  /** compte à rebours avant la ronde 1, en minutes */
  registrationMin: number;
  /** inscription possible pendant le tournoi (entrée à la ronde suivante) */
  lateJoin: boolean;
  /** affichage « Ronde 2/5 », n'arrête rien */
  plannedRounds: number | null;
  match: { games: number; decide: MatchDecide; scoring: MatchScoring };
  points: TournamentPoints;
  byePolicy: ByePolicy;
  /**
   * Salves (Mario Kart, Smash) : ignoré par les échecs.
   * groupSize est imposé par le jeu (4 ou 2), pas choisi à la main.
   * poolMaxPoints : en poules, chaque joueur saisit ses points de la salve,
   * de 0 à ce maximum (30 en Mario Kart, 3 en Smash). Le classement est la
   * somme de ces points. Absent des tournois créés avant : cf. poolMaxOf.
   * placementPoints / poolWinPoints : ANCIEN barème par places (4/3/2/1,
   * 1 point la victoire). Ne sert plus qu'aux groupes saisis avant le
   * passage aux points, pour qu'un tournoi en cours garde son classement.
   * parallelSlots : matchs joués en même temps. Le reste attend dans la file.
   */
  groupSize: number;
  poolMaxPoints: number;
  placementPoints: number[];
  poolWinPoints: number;
  grouping: WaveGrouping;
  parallelSlots: number;
  /** rotation du projecteur : classement, matchs de la ronde, match en direct */
  display: { standingsMs: number; roundMs: number; liveMs: number };
  wifiSsid: string;
  wifiPassword: string;
  texts: { winner: string };
  /**
   * Tournoi de TEST : ni bascule des écrans, ni /current, ni blocage du quiz,
   * et invisible pour les tables de production (cf. TOURNAMENT_SCOPE).
   */
  testMode: boolean;
}

export const DEFAULT_TOURNAMENT_CONFIG: TournamentConfig = {
  title: 'Tournoi',
  templateId: null,
  templateName: null,
  format: 'swiss',
  game: 'chess',
  registrationMin: 10,
  lateJoin: true,
  plannedRounds: null,
  match: { games: 1, decide: 'best_of', scoring: 'match' },
  points: { win: 2, draw: 1, loss: 0, forfeit: 2, bye: 2 },
  byePolicy: 'floater',
  groupSize: 2,
  poolMaxPoints: 30,
  placementPoints: [4, 3, 2, 1],
  poolWinPoints: 1,
  grouping: 'swiss',
  parallelSlots: 1,
  display: { standingsMs: 8_000, roundMs: 8_000, liveMs: 45_000 },
  wifiSsid: DEFAULT_CONFIG.wifiSsid,
  wifiPassword: DEFAULT_CONFIG.wifiPassword,
  texts: { winner: 'Bravo #winner# !' },
  testMode: false,
};

// ---------------------------------------------------------------------------
// État (runtime.tournament)
// ---------------------------------------------------------------------------

export type TournamentPhase =
  | 'registration'
  | 'round'
  | 'round_done'
  | 'wave'
  | 'wave_done'
  | 'barrage'
  | 'bracket'
  | 'final';
export type RosterStatus = 'active' | 'left' | 'excluded';
/** Smash : manette choisie à l'inscription */
export type ControllerKind = 'wired' | 'wireless';
/**
 * Smash : les deux consoles du bar, chacune avec sa file de matchs.
 * A = Projo (manettes sans fil seulement), B = Salon (filaires et sans fil).
 * Un joueur en manette filaire ne joue donc que sur B.
 */
export type SmashStation = 'A' | 'B';
export const SMASH_STATION_NAMES: Record<SmashStation, string> = { A: 'Projo', B: 'Salon' };
export type Side = 'a' | 'b';
export type ChessSide = 'w' | 'b';

export interface RosterEntry {
  pseudo: string;
  /** pseudo sans accents, casse ni espaces multiples : c'est lui qu'on compare */
  key: string;
  status: RosterStatus;
  joinedAt: string;
  /** ordre d'inscription, dernier critère de départage */
  seq: number;
  device: string;
  /** inscrit par le GM, sans téléphone : un téléphone peut le reprendre */
  gmAdded?: boolean;
  /** Smash seulement. Absent = sans fil (inscrits d'avant le choix). */
  controller?: ControllerKind;
}

export type MatchKind = 'normal' | 'bye' | 'floater';
export type MatchStatus = 'pending' | 'playing' | 'done' | 'cancelled';
export type MatchResult = 'a' | 'b' | 'draw' | 'forfeit_a' | 'forfeit_b' | 'bye' | 'cancelled';

export interface MatchGame {
  /** null = partie nulle */
  winner: Side | null;
  source: 'auto' | 'gm';
  /** id de la partie d'échecs (null pour une saisie GM) */
  ref: string | null;
  /** raison de fin côté jeu (checkmate, resign...) */
  reason: string | null;
  /** couleur réellement jouée par a (équilibre des couleurs des rondes suivantes) */
  colorA: ChessSide | null;
  at: string;
}

export interface TournamentMatch {
  /** r2m3 (normal), r2f1 (bonus de l'exempt), r2b (exempt crédité) */
  id: string;
  round: number;
  /** numéro affiché (« Match 3 ») */
  board: number;
  a: string;
  b: string | null;
  kind: MatchKind;
  /** couleur conseillée de a (le joueur blanc crée la partie) */
  colorA: ChessSide | null;
  games: MatchGame[];
  /** partie en cours (alimente le projecteur) */
  live: { ref: string; since: string } | null;
  status: MatchStatus;
  result: MatchResult | null;
  points: { a: number; b: number };
  /** résultat posé par le GM : les remontées automatiques sont ignorées */
  gmLocked: boolean;
  /** revanche imposée faute d'autre solution (signalée au GM) */
  rematch: boolean;
  decidedAt: string | null;
}

export interface TournamentRound {
  number: number;
  startedAt: string;
  finishedAt: string | null;
  /** exempt qui attend encore son adversaire (politique floater) */
  waiting: string | null;
  /** exempt de la ronde, même après attribution (rotation des exemptions) */
  byePlayer: string | null;
  matches: TournamentMatch[];
}

export interface ScoreAdjustment {
  delta: number;
  reason: string;
  at: string;
}

export interface StandingRow {
  playerId: string;
  pseudo: string;
  rank: number;
  /** ex æquo complet avec la ligne précédente (même rang affiché « = ») */
  tied: boolean;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  played: number;
  buchholz: number;
  adjustment: number;
  byes: number;
  status: RosterStatus;
}

export type FeedKind = 'result' | 'join' | 'floater' | 'round' | 'leave' | 'final';

export interface FeedEntry {
  seq: number;
  kind: FeedKind;
  text: string;
  at: string;
  matchId?: string;
}

export type GroupStatus = 'queued' | 'playing' | 'done';
export type WaveKind = 'pool' | 'barrage';
export type BracketRound = 'qf' | 'sf' | 'semi' | 'final';

/**
 * Proposition d'un joueur, pas un résultat. Le classement et le tableau
 * n'en tiennent compte que lorsque le GM valide (score-group / score-bracket).
 * Une personne = une proposition : la suivante remplace la précédente.
 */
export interface ScoreClaim {
  playerId: string;
  /** index 0 = premier, ou vainqueur en Smash. En poule : déduit des points. */
  places: string[];
  /** poule seulement : points de chaque joueur du groupe. null ailleurs. */
  scores: Record<string, number> | null;
  /** Smash en élimination seulement. null en poule et en Mario Kart. */
  loserGames: 0 | 1 | 2 | null;
  at: string;
}

/** un groupe de salve, un match de barrage, ou un carton du tableau */
export interface WaveGroup {
  id: string;
  wave: number;
  board: number;
  playerIds: string[];
  status: GroupStatus;
  /**
   * index 0 = premier. null tant que le GM n'a pas validé. En poule, déduit
   * des points saisis (égalités dans l'ordre du groupe) : il sert à
   * l'affichage et marque le groupe comme terminé.
   */
  places: string[] | null;
  /**
   * poule : points saisis pour la salve, de 0 à poolMaxPoints. null tant que
   * rien n'est validé, pour un barrage, et pour un groupe saisi en places
   * avant le passage aux points.
   */
  scores: Record<string, number> | null;
  /** points de poule. Vide quand counts est faux (barrage, tableau) */
  points: Record<string, number>;
  /** false : le résultat ordonne, il n'entre pas dans le classement */
  counts: boolean;
  scoredAt: string | null;
  /** propositions des joueurs du groupe. Vide pour un tournoi d'échecs. */
  claims: ScoreClaim[];
  /**
   * Smash : console du match (A Projo, B Salon) et rang dans la file de cette
   * console (« Match B2 »). Absents en Mario Kart et dans les salves d'avant
   * les consoles : le match s'appelle alors par la lettre de `board`.
   */
  station?: SmashStation | null;
  slot?: number | null;
}

export interface WaveRound {
  number: number;
  kind: WaveKind;
  startedAt: string;
  finishedAt: string | null;
  grouping: WaveGrouping;
  parallel: number;
  /** Smash en nombre impair : un joueur ne joue pas cette salve */
  sitOuts: string[];
  /**
   * Points de poule donnés à la main par le GM à un joueur sans match (0 à
   * poolMaxPoints). Comptent au classement, sans victoire ni match joué.
   * Absent = rien donné.
   */
  sitOutPoints?: Record<string, number>;
  groups: WaveGroup[];
}

export interface BracketMatch {
  id: string;
  round: BracketRound;
  board: number;
  label: string;
  playerIds: string[];
  status: 'waiting' | 'pending' | 'done';
  places: string[] | null;
  /** Smash en élimination : manches du perdant, 0, 1 ou 2. Le vainqueur en a 3. */
  loserGames: 0 | 1 | 2 | null;
  scoredAt: string | null;
  /** propositions des joueurs de ce match */
  claims: ScoreClaim[];
}

export interface BracketState {
  seeding: BracketSeeding;
  startedAt: string;
  /** têtes de série au tirage, le meilleur d'abord */
  seeds: string[];
  matches: BracketMatch[];
}

export type CloseReason = 'close' | 'abort' | 'final_ttl' | 'preempted' | 'idle';

export interface IgnoredGame {
  ref: string;
  reason: string;
  at: string;
}

export interface TournamentState {
  phase: TournamentPhase;
  roster: Record<string, RosterEntry>;
  rosterSeq: number;
  rounds: TournamentRound[];
  adjustments: Record<string, ScoreAdjustment[]>;
  standings: StandingRow[];
  /** parties déjà comptées (idempotence des remontées) */
  countedRefs: string[];
  /** parties annulées ou réécrites par le GM : jamais recomptées */
  voidRefs: string[];
  /** remontées écartées (match déjà décidé, verrou GM...), pour l'historique */
  ignored: IgnoredGame[];
  feed: FeedEntry[];
  feedSeq: number;
  /** salves et barrage. Vide pour un tournoi d'échecs. */
  waves: WaveRound[];
  /** phase finale. null tant qu'elle n'est pas lancée. */
  bracket: BracketState | null;
  /** vainqueur du tableau, affiché sur l'écran trophée */
  bracketWinnerId: string | null;
  /** vue imposée au projecteur par le GM */
  pin: { view: 'standings' | 'round' | 'match'; matchId: string | null; until: string } | null;
  /** compte à rebours écoulé avec moins de 2 joueurs : on attend le GM */
  waitingForPlayers: boolean;
  /** salves : fin du compte à rebours écoulé, affiché à 0 jusqu'au lancement par le GM */
  countdownEndedAt?: string | null;
  lastMutationAt: string;
  finishedAt: string | null;
  closeReason: CloseReason | null;
}

export function tournamentStateOf(session: SessionRow): TournamentState {
  const state = (session.runtime as { tournament?: TournamentState }).tournament;
  if (!state) {
    throw Object.assign(new Error('Session sans état tournoi'), { httpStatus: 500 });
  }
  // sessions d'échecs créées avant les salves : ces champs n'existaient pas
  if (!state.waves) state.waves = [];
  if (state.bracket === undefined) state.bracket = null;
  if (state.bracketWinnerId === undefined) state.bracketWinnerId = null;
  // groupes et propositions d'avant les points saisis : ni scores, ni claims
  for (const wave of state.waves) {
    for (const group of wave.groups) {
      if (!group.claims) group.claims = [];
      if (group.scores === undefined) group.scores = null;
      for (const claim of group.claims) {
        if (claim.scores === undefined) claim.scores = null;
      }
    }
  }
  for (const match of state.bracket?.matches ?? []) {
    if (!match.claims) match.claims = [];
    for (const claim of match.claims) {
      if (claim.scores === undefined) claim.scores = null;
    }
  }
  return state;
}

/** maximum de points d'un joueur sur une salve de poule : 30 en MK, 3 en Smash */
export function defaultPoolMax(game: TournamentGameId): number {
  return game === 'smash' ? 3 : 30;
}

/** les tournois créés avant les points saisis n'ont pas poolMaxPoints */
export function poolMaxOf(cfg: Pick<TournamentConfig, 'game' | 'poolMaxPoints'>): number {
  const max = Number(cfg.poolMaxPoints);
  return Number.isInteger(max) && max > 0 ? max : defaultPoolMax(cfg.game);
}

export function controllerOf(entry: Pick<RosterEntry, 'controller'> | undefined): ControllerKind {
  return entry?.controller === 'wired' ? 'wired' : 'wireless';
}

/** valeur reçue (téléphone, console) : tout ce qui n'est pas « wired » vaut sans fil */
export function parseController(v: unknown): ControllerKind {
  return v === 'wired' ? 'wired' : 'wireless';
}

/** « B2 » (Smash, par console) ou la lettre du groupe (Mario Kart, anciennes salves) */
export function groupLabel(group: Pick<WaveGroup, 'board' | 'station' | 'slot'>): string {
  if (group.station) return `${group.station}${group.slot ?? ''}`;
  return String.fromCharCode(64 + group.board);
}

export function tournamentConfigOf(session: SessionRow): TournamentConfig {
  return session.config as unknown as TournamentConfig;
}

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------

export const TOURNAMENT_MAX_PLAYERS = 64;
/** le podium reste à l'écran, puis les écrans reviennent seuls à leur défaut */
export const TOURNAMENT_FINAL_TTL_MS = 30 * 60_000;
/** tournoi oublié : clos par le réconciliateur après cette durée sans mutation */
export const TOURNAMENT_IDLE_TTL_MS = 12 * 60 * 60_000;
/** borne de calcul du retour arrière des appariements */
export const PAIRING_STEP_LIMIT = 50_000;
export const FEED_MAX = 12;
export const IGNORED_MAX = 40;
/** rattrapage des résultats d'échecs manqués (redéploiement, conflit) */
export const RECONCILE_INTERVAL_MS = 20_000;

export function httpErr(message: string, httpStatus: number): Error {
  return Object.assign(new Error(message), { httpStatus });
}
