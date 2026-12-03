/**
 * Simulation de Bar-Man : pas fixe de 1/60 s, sans aucune dépendance au DOM.
 *
 * Tout tourne sur le PC master, une seule instance pour les 4 joueurs : pas de
 * réseau, pas de serveur, rien à synchroniser. Le PC slave n'affiche que
 * l'image du master (duplication matérielle de la dalle, cf. README).
 *
 * Modes :
 *   - coop   : 1 à 4 Bar-Men partagent le labyrinthe et vident les verres
 *              ensemble. Niveau vidé -> niveau suivant, plus rapide ; les
 *              joueurs éliminés reviennent avec une vie. Fin quand plus aucun
 *              Bar-Man n'a de vie.
 *   - versus : asymétrique. Des joueurs pilotent des Spiritueux, les autres
 *              sont des Bar-Men. Les Bar-Men gagnent s'ils vident le niveau,
 *              les Spiritueux s'ils leur prennent toutes leurs vies.
 *
 * Les Spiritueux non pilotés gardent leur IA. Ils suivent le VRAI plus court
 * chemin dans le labyrinthe (parcours en largeur depuis leur cible), et non un
 * simple « je me rapproche à vol d'oiseau » qui les faisait tourner en rond
 * autour d'un pâté de murs. Chacun a son caractère :
 *   0 Rhum      fonce droit sur le Bar-Man le plus proche
 *   1 Gin       vise 4 cases devant lui, pour lui couper la route
 *   2 Absinthe  chasse aussi, mais titube : un carrefour sur cinq au hasard
 *   3 Tequila   le prend à revers : vise 4 cases DERRIÈRE lui
 * Ils ne rejoignent leur coin que pendant les 4 premières secondes d'un
 * niveau (le temps de se disperser) : ensuite, c'est la chasse.
 *
 * Pintes : 4 par niveau, posées au hasard (une par quart du labyrinthe). Une
 * pinte bue ne revient PAS toute seule : elle ne réapparaît dans son quart que
 * lorsque tous les verres de ce quart ont été bus, une seule fois par niveau,
 * sur une case vide du quart, loin des Bar-Men. Bue, elle fait apparaître un
 * cercle de verres BONUS autour d'elle (PINT_RING_RADIUS cases, sur les
 * couloirs vides) : 10 pts chacun, pas obligatoires pour finir le niveau.
 * Elle rend les Spiritueux
 * effrayés (bleus, lents, au hasard), qui valent alors 400, 800, 1600 puis
 * 3200 points.
 *
 * Position d'une entité sur la grille : case d'origine (tx, ty), direction
 * et avancement t dans [0, 1[ vers la case suivante. Les décisions (virage,
 * IA) ne se prennent qu'au centre d'une case (t = 0).
 */

import {
  CAVE_CENTER,
  CAVE_EXIT,
  CAVE_SLOTS,
  ITEM_BONUS,
  ITEM_GLASS,
  ITEM_NONE,
  ITEM_PINT,
  MAZE,
  MAZE_H,
  MAZE_W,
  PLAYER_SPAWNS,
  SCATTER_CORNERS,
  TILE_PATH,
  TUNNEL_Y,
  openForGhost,
  openForPlayer,
  wrapX,
} from './maze';

export const FPS = 60;

/** directions : 0 = aucune */
export const D_NONE = 0;
export const D_UP = 1;
export const D_LEFT = 2;
export const D_DOWN = 3;
export const D_RIGHT = 4;
export type Dir = 0 | 1 | 2 | 3 | 4;
export const DX = [0, 0, -1, 0, 1] as const;
export const DY = [0, -1, 0, 1, 0] as const;
export const OPP: readonly Dir[] = [0, 3, 4, 1, 2];
/** ordre de préférence en cas d'égalité (haut, gauche, bas, droite) */
const DIRS: readonly Dir[] = [1, 2, 3, 4];

/** événements d'une frame, pour le son et les effets */
export const EV = {
  GLASS: 1,
  PINT: 2,
  EAT_SPIRIT: 4,
  DEATH: 8,
  CLEAR: 16,
  READY: 32,
  EXTRA_LIFE: 64,
  OVER: 128,
  CATCH: 256,
  /** une pinte revient dans un quart vidé */
  PINT_BACK: 512,
} as const;

export type GameMode = 'coop' | 'versus';
export type Phase = 'ready' | 'play' | 'clear' | 'over';
export type Winner = 'barmen' | 'spirits' | null;

export interface Mover {
  tx: number;
  ty: number;
  dir: Dir;
  t: number;
}

export interface BarMan {
  /** emplacement du joueur (0..3), = couleur */
  slot: number;
  m: Mover;
  facing: Dir;
  lives: number;
  score: number;
  state: 'alive' | 'dead' | 'out';
  /** frame de la mort (animation) */
  diedAt: number;
  respawnAt: number;
  invulnUntil: number;
  /** multiplicateur de Spiritueux mangés depuis la dernière pinte */
  combo: number;
  nextLifeAt: number;
  glasses: number;
}

export type SpiritMode = 'house' | 'leaving' | 'active' | 'eyes' | 'entering';

export interface Spirit {
  /** 0 Rhum, 1 Gin, 2 Absinthe, 3 Tequila */
  kind: number;
  /** joueur qui pilote ce Spiritueux, null = IA */
  pilot: number | null;
  mode: SpiritMode;
  m: Mover;
  /** position libre pendant les trajets dans la cave */
  fx: number;
  fy: number;
  releaseAt: number;
  frightened: boolean;
  /** points marqués par le pilote (versus) */
  score: number;
  catches: number;
  /** dernier score affiché au-dessus d'un Spiritueux mangé */
  popup: { x: number; y: number; value: number; until: number } | null;
  /** promenade sans Bar-Man à chasser (lobby) : case visée et échéance */
  wander: { x: number; y: number; until: number } | null;
}

export interface PlayerSetup {
  slot: number;
  role: 'barman' | 'spirit';
}

export interface SimState {
  frame: number;
  mode: GameMode;
  level: number;
  phase: Phase;
  phaseUntil: number;
  items: Uint8Array;
  remaining: number;
  barmen: BarMan[];
  spirits: Spirit[];
  frightUntil: number;
  /** horloge dispersion/poursuite, figée pendant la frayeur */
  modeClock: number;
  winner: Winner;
  /** événements de la dernière frame (masque EV) */
  events: number;
  /** démo du lobby : pas de Bar-Man, les Spiritueux se promènent */
  attract: boolean;
  rng: () => number;
  /** compteur pour l'Absinthe */
  wobble: number;
  /**
   * Pinte de chaque quart (0 haut-gauche, 1 haut-droit, 2 bas-gauche,
   * 3 bas-droit) : bue ce niveau ? déjà réapparue ?
   */
  pintQuarters: Array<{ drunk: boolean; refilled: boolean }>;
}

// ---------------------------------------------------------------- réglages

const LIVES = 3;
const EXTRA_LIFE_EVERY = 10_000;
const READY_FRAMES = Math.round(2.4 * FPS);
const CLEAR_FRAMES = Math.round(2.2 * FPS);
const RESPAWN_FRAMES = Math.round(1.8 * FPS);
const INVULN_FRAMES = Math.round(2 * FPS);
const HIT_DIST = 0.6;
/** vitesses en cases par frame */
const SPEED_PLAYER = 7.6 / FPS;
/**
 * Spiritueux nettement plus lents que les Bar-Men (79 % au niveau 1) : avec le
 * plus court chemin réel, ils restent dangereux mais un joueur attentif peut
 * les semer. Les niveaux suivants les accélèrent (levelSpeedFactor).
 */
const SPEED_SPIRIT = 6.0 / FPS;
const SPEED_PILOT = 6.8 / FPS;
const SPEED_FRIGHT = 4.2 / FPS;
const SPEED_EYES = 15 / FPS;
const SPEED_CAVE = 4 / FPS;
const TUNNEL_FACTOR = 0.55;
/** sorties de cave échelonnées (secondes après le "PRÊTS ?") */
const RELEASE_SEC = [0, 2.5, 5, 7.5];
/**
 * Dispersion puis poursuite, en secondes. Une seule courte dispersion en début
 * de niveau : les longues phases « retour au coin » faisaient tourner les
 * Spiritueux en rond dans les coins, ce qui se voit et ennuie.
 */
const MODE_SCHEDULE = [4, Infinity];
const PREY_LOOKAHEAD = 4;
/** part de carrefours pris au hasard par l'Absinthe */
const ABSINTHE_WOBBLE = 0.2;
/** pintes par niveau : une par quart du labyrinthe */
const PINTS_PER_LEVEL = 4;
/** rayon (en cases) du cercle de verres qui apparaît autour d'une pinte bue */
const PINT_RING_RADIUS = 3;
/** une pinte ne réapparaît pas sous le nez d'un Bar-Man (si le quart le permet) */
const PINT_MIN_DIST = 6;
/** promenade du lobby : changement de cible */
const WANDER_SEC = 5;
const POPUP_FRAMES = Math.round(1.2 * FPS);

/** SPIRIT : premier Spiritueux mangé sur une pinte, doublé pour chacun des suivants */
export const SCORE = { GLASS: 10, PINT: 50, SPIRIT: 400, CATCH: 300, CLEAR_BONUS: 500 } as const;

function levelSpeedFactor(level: number): number {
  return 1 + Math.min(level - 1, 6) * 0.04;
}

export function frightFrames(level: number): number {
  return Math.round(Math.max(2.5, 8 - (level - 1) * 1.1) * FPS);
}

// ---------------------------------------------------------------- utilitaires

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** position réelle (en cases) d'une entité sur la grille */
export function moverX(m: Mover): number {
  return m.tx + DX[m.dir] * m.t;
}
export function moverY(m: Mover): number {
  return m.ty + DY[m.dir] * m.t;
}

function wrapDelta(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, MAZE_W - d);
}

function inTunnel(m: Mover): boolean {
  return m.ty === TUNNEL_Y && (m.tx <= 5 || m.tx >= MAZE_W - 6);
}

/**
 * Avance une entité de `speed` cases. `decide` est appelé à chaque centre de
 * case et renvoie la direction à prendre (0 = s'arrêter). `arrive` est appelé
 * à l'arrivée sur une case.
 */
function stepMover(
  m: Mover,
  speed: number,
  decide: (m: Mover) => Dir,
  arrive?: (m: Mover) => void,
): void {
  let remain = speed;
  let guard = 8;
  while (remain > 1e-9 && guard > 0) {
    guard -= 1;
    if (m.t === 0) {
      const nd = decide(m);
      m.dir = nd;
      if (nd === D_NONE) return;
    }
    const need = 1 - m.t;
    if (remain < need) {
      m.t += remain;
      return;
    }
    remain -= need;
    m.tx = wrapX(m.tx + DX[m.dir]);
    m.ty += DY[m.dir];
    m.t = 0;
    arrive?.(m);
  }
}

/**
 * Demi-tour immédiat en cours de case : on repart vers la case d'origine.
 * Indispensable pour la sensation de contrôle, comme sur toutes les bornes du genre.
 */
function reverseIfAsked(m: Mover, want: Dir): void {
  if (m.t > 0 && want !== D_NONE && m.dir !== D_NONE && want === OPP[m.dir]) {
    m.tx = wrapX(m.tx + DX[m.dir]);
    m.ty += DY[m.dir];
    m.t = 1 - m.t;
    m.dir = want;
    if (m.t >= 1) m.t = 0;
  }
}

/**
 * Virage anticipé : si le joueur demande un couloir perpendiculaire juste après
 * avoir quitté un carrefour, on le recale sur le carrefour. Évite de rater un
 * virage pour quelques pixels.
 */
function preTurn(m: Mover, want: Dir, open: (x: number, y: number) => boolean): void {
  if (m.t > 0 && m.t < 0.22 && want !== D_NONE && m.dir !== D_NONE && want !== m.dir && want !== OPP[m.dir]) {
    if (open(m.tx + DX[want], m.ty + DY[want])) {
      m.t = 0;
    }
  }
}

function controlDecide(want: Dir, open: (x: number, y: number) => boolean) {
  return (m: Mover): Dir => {
    if (want !== D_NONE && open(m.tx + DX[want], m.ty + DY[want])) return want;
    if (m.dir !== D_NONE && open(m.tx + DX[m.dir], m.ty + DY[m.dir])) return m.dir;
    return D_NONE;
  };
}

// ---------------------------------------------------------------- création

function newBarMan(slot: number, spawnIndex: number): BarMan {
  const sp = PLAYER_SPAWNS[spawnIndex % PLAYER_SPAWNS.length];
  return {
    slot,
    m: { tx: sp.x, ty: sp.y, dir: D_NONE, t: 0 },
    facing: spawnIndex % 2 === 0 ? D_LEFT : D_RIGHT,
    lives: LIVES,
    score: 0,
    state: 'alive',
    diedAt: 0,
    respawnAt: 0,
    invulnUntil: 0,
    combo: 0,
    nextLifeAt: EXTRA_LIFE_EVERY,
    glasses: 0,
  };
}

function newSpirit(kind: number, pilot: number | null): Spirit {
  const slot = CAVE_SLOTS[kind];
  return {
    kind,
    pilot,
    mode: 'house',
    m: { tx: CAVE_EXIT.x, ty: CAVE_EXIT.y, dir: D_LEFT, t: 0 },
    fx: slot.x,
    fy: slot.y,
    releaseAt: 0,
    frightened: false,
    score: 0,
    catches: 0,
    popup: null,
    wander: null,
  };
}

export function createSim(players: PlayerSetup[], seed = Date.now()): SimState {
  const barmenSetup = players.filter((p) => p.role === 'barman');
  const pilots = players.filter((p) => p.role === 'spirit');
  const attract = players.length === 0;
  const mode: GameMode = pilots.length > 0 && barmenSetup.length > 0 ? 'versus' : 'coop';

  const barmen = (mode === 'coop' ? players : barmenSetup).map((p, i) => newBarMan(p.slot, i));
  // les pilotes prennent les Spiritueux dans l'ordre : Rhum, Gin, Absinthe, Tequila
  const spirits = [0, 1, 2, 3].map((k) => newSpirit(k, mode === 'versus' ? (pilots[k]?.slot ?? null) : null));

  const s: SimState = {
    frame: 0,
    mode,
    level: 1,
    phase: attract ? 'play' : 'ready',
    phaseUntil: attract ? 0 : READY_FRAMES,
    items: MAZE.items.slice(),
    remaining: MAZE.itemCount,
    barmen,
    spirits,
    frightUntil: 0,
    modeClock: 0,
    winner: null,
    events: attract ? 0 : EV.READY,
    attract,
    rng: mulberry32(seed),
    wobble: 0,
    pintQuarters: [],
  };
  placePints(s);
  scheduleReleases(s, attract ? 0 : READY_FRAMES);
  return s;
}

/** zone de départ des Bar-Men et abords de la cave : jamais de pinte */
function nearStart(x: number, y: number): boolean {
  return y >= CAVE_EXIT.y - 1 && y <= PLAYER_SPAWNS[0].y + 1 && x >= CAVE_CENTER.x - 6 && x <= CAVE_CENTER.x + 6;
}

/** verres encore pleins, hors zone de départ */
function glassCells(s: SimState): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.items.length; i += 1) {
    if (s.items[i] !== ITEM_GLASS) continue;
    if (nearStart(i % MAZE_W, Math.floor(i / MAZE_W))) continue;
    out.push(i);
  }
  return out;
}

/**
 * Pintes d'un nouveau niveau : une au hasard dans chaque quart du labyrinthe,
 * à la place d'un verre (le nombre d'objets à boire ne change donc pas).
 */
/** quart du labyrinthe d'une case : 0 haut-gauche, 1 haut-droit, 2 bas-gauche, 3 bas-droit */
export function quarterOf(i: number): number {
  const x = i % MAZE_W;
  const y = Math.floor(i / MAZE_W);
  return (x < MAZE_W / 2 ? 0 : 1) + (y < MAZE_H / 2 ? 0 : 2);
}

function placePints(s: SimState): void {
  for (let i = 0; i < s.items.length; i += 1) if (s.items[i] === ITEM_PINT) s.items[i] = ITEM_GLASS;
  s.pintQuarters = Array.from({ length: PINTS_PER_LEVEL }, () => ({ drunk: false, refilled: false }));
  const cells = glassCells(s);
  for (let q = 0; q < PINTS_PER_LEVEL; q += 1) {
    const inQuarter = cells.filter((i) => quarterOf(i) === q);
    const pool = inQuarter.length ? inQuarter : cells;
    if (!pool.length) return;
    s.items[pool[Math.floor(s.rng() * pool.length)]] = ITEM_PINT;
  }
}

/**
 * Règle de réapparition : la pinte d'un quart revient quand elle a été bue ET
 * que tous les verres de ce quart ont été bus. Une seule fois par niveau et
 * par quart, et jamais si le niveau est fini. Elle se pose sur une case vide du
 * quart, de préférence à distance des Bar-Men, et compte parmi les objets à
 * boire pour finir le niveau.
 */
/**
 * Pinte bue : des verres réapparaissent en cercle autour d'elle, sur les cases
 * de couloir vides situées à PINT_RING_RADIUS cases (à une demi-case près).
 * Seuls les couloirs comptent : un mur coupe le cercle.
 *
 * Ce sont des verres BONUS : ils ne comptent pas dans les objets à boire pour
 * finir le niveau et n'empêchent pas une pinte de revenir dans son quart.
 * Mesuré avec des verres ordinaires à la place : chaque pinte remettait des
 * verres dans des zones déjà nettoyées, et les bots de scripts/barman-sim-check
 * ne vidaient plus que 0 à 2 niveaux en 10 min au lieu de 2 à 13.
 */
function spawnGlassRing(s: SimState, center: number): void {
  const cx = center % MAZE_W;
  const cy = Math.floor(center / MAZE_W);
  const r = PINT_RING_RADIUS;
  for (let y = cy - r - 1; y <= cy + r + 1; y += 1) {
    if (y < 0 || y >= MAZE_H) continue;
    for (let x = cx - r - 1; x <= cx + r + 1; x += 1) {
      if (x < 0 || x >= MAZE_W) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d < r - 0.5 || d > r + 0.5) continue;
      const i = y * MAZE_W + x;
      if (MAZE.tiles[i] !== TILE_PATH || s.items[i] !== ITEM_NONE) continue;
      s.items[i] = ITEM_BONUS;
    }
  }
}

function maybeRefillPint(s: SimState, q: number): void {
  const state = s.pintQuarters[q];
  if (!state || !state.drunk || state.refilled || s.remaining === 0) return;
  for (let i = 0; i < s.items.length; i += 1) {
    // il reste à boire dans ce quart (les verres bonus ne comptent pas)
    if (quarterOf(i) === q && s.items[i] !== ITEM_NONE && s.items[i] !== ITEM_BONUS) return;
  }
  const empty: number[] = [];
  for (let i = 0; i < s.items.length; i += 1) {
    if (quarterOf(i) !== q || MAZE.tiles[i] !== TILE_PATH) continue;
    if (nearStart(i % MAZE_W, Math.floor(i / MAZE_W))) continue;
    empty.push(i);
  }
  const far = empty.filter((i) => {
    const x = i % MAZE_W;
    const y = Math.floor(i / MAZE_W);
    return s.barmen.every((b) => b.state !== 'alive' || Math.abs(moverX(b.m) - x) + Math.abs(moverY(b.m) - y) >= PINT_MIN_DIST);
  });
  const pool = far.length ? far : empty;
  if (!pool.length) return;
  s.items[pool[Math.floor(s.rng() * pool.length)]] = ITEM_PINT;
  s.remaining += 1;
  state.refilled = true;
  s.events |= EV.PINT_BACK;
}

function scheduleReleases(s: SimState, from: number): void {
  for (const sp of s.spirits) {
    const slot = CAVE_SLOTS[sp.kind];
    sp.mode = 'house';
    sp.fx = slot.x;
    sp.fy = slot.y;
    sp.frightened = false;
    sp.popup = null;
    // un Spiritueux piloté sort vite : son joueur n'est pas là pour attendre
    const sec = sp.pilot !== null ? 0.5 + sp.kind * 0.3 : RELEASE_SEC[sp.kind];
    sp.releaseAt = from + Math.round(sec * FPS);
  }
}

function resetLevel(s: SimState): void {
  s.items = MAZE.items.slice();
  s.remaining = MAZE.itemCount;
  placePints(s);
  s.frightUntil = 0;
  s.modeClock = 0;
  s.barmen.forEach((b, i) => {
    const sp = PLAYER_SPAWNS[i % PLAYER_SPAWNS.length];
    b.m = { tx: sp.x, ty: sp.y, dir: D_NONE, t: 0 };
    b.combo = 0;
    if (b.state === 'out') {
      // la coop récompense l'équipe : un niveau vidé ramène les éliminés
      b.lives = 1;
    }
    b.state = 'alive';
    b.invulnUntil = 0;
  });
  s.phase = 'ready';
  s.phaseUntil = s.frame + READY_FRAMES;
  s.events |= EV.READY;
  scheduleReleases(s, s.frame + READY_FRAMES);
}

// ---------------------------------------------------------------- IA

/** Bar-Man vivant le plus proche d'un point, ou null */
function nearestPrey(s: SimState, x: number, y: number): BarMan | null {
  let best: BarMan | null = null;
  let bestD = Infinity;
  for (const b of s.barmen) {
    if (b.state !== 'alive') continue;
    const d = wrapDelta(moverX(b.m), x) + Math.abs(moverY(b.m) - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function isScatter(s: SimState): boolean {
  let t = s.modeClock / FPS;
  for (let i = 0; i < MODE_SCHEDULE.length; i += 1) {
    if (t < MODE_SCHEDULE[i]) return i % 2 === 0;
    t -= MODE_SCHEDULE[i];
  }
  return false;
}

/** case praticable la plus proche d'une cible (une cible peut tomber dans un mur) */
function nearestOpen(x: number, y: number, allowCave: boolean): { x: number; y: number } {
  const cx = Math.max(0, Math.min(MAZE_W - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(MAZE_H - 1, Math.round(y)));
  if (openForGhost(cx, cy, allowCave)) return { x: cx, y: cy };
  let best: { x: number; y: number } = { x: CAVE_EXIT.x, y: CAVE_EXIT.y };
  let bestD = Infinity;
  for (let yy = 0; yy < MAZE_H; yy += 1) {
    for (let xx = 0; xx < MAZE_W; xx += 1) {
      if (!openForGhost(xx, yy, allowCave)) continue;
      const d = (xx - cx) * (xx - cx) + (yy - cy) * (yy - cy);
      if (d < bestD) {
        bestD = d;
        best = { x: xx, y: yy };
      }
    }
  }
  return best;
}

/**
 * Distance en cases, par les couloirs, de chaque case à une cible (parcours en
 * largeur). Le labyrinthe ne change jamais : chaque carte est calculée une
 * fois et gardée (au plus 2 x 851 petites cartes).
 */
const fields = new Map<number, Int16Array>();
function distanceField(tx: number, ty: number, allowCave: boolean): Int16Array {
  const key = (ty * MAZE_W + tx) * 2 + (allowCave ? 1 : 0);
  const cached = fields.get(key);
  if (cached) return cached;
  const dist = new Int16Array(MAZE_W * MAZE_H).fill(-1);
  const queue = new Int16Array(MAZE_W * MAZE_H);
  let head = 0;
  let tail = 0;
  const start = ty * MAZE_W + tx;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const i = queue[head++];
    const x = i % MAZE_W;
    const y = (i - x) / MAZE_W;
    for (let d = 1; d <= 4; d += 1) {
      const nx = wrapX(x + DX[d]);
      const ny = y + DY[d];
      if (!openForGhost(nx, ny, allowCave)) continue;
      const j = ny * MAZE_W + nx;
      if (dist[j] >= 0) continue;
      dist[j] = dist[i] + 1;
      queue[tail++] = j;
    }
  }
  fields.set(key, dist);
  return dist;
}

function spiritTarget(s: SimState, sp: Spirit): { x: number; y: number } {
  const prey = nearestPrey(s, sp.m.tx, sp.m.ty);
  if (!prey) {
    // personne à chasser (lobby, tous éliminés) : promenade d'un point au hasard à un autre
    if (!sp.wander || s.frame >= sp.wander.until) {
      const i = Math.floor(s.rng() * MAZE_W * MAZE_H);
      const p = nearestOpen(i % MAZE_W, Math.floor(i / MAZE_W), false);
      sp.wander = { x: p.x, y: p.y, until: s.frame + WANDER_SEC * FPS };
    }
    return sp.wander;
  }
  if (isScatter(s)) return SCATTER_CORNERS[sp.kind];
  const px = prey.m.tx;
  const py = prey.m.ty;
  const d = prey.m.dir !== D_NONE ? prey.m.dir : prey.facing;
  switch (sp.kind) {
    case 1:
      return { x: px + DX[d] * PREY_LOOKAHEAD, y: py + DY[d] * PREY_LOOKAHEAD };
    case 3:
      return { x: px - DX[d] * PREY_LOOKAHEAD, y: py - DY[d] * PREY_LOOKAHEAD };
    default:
      return { x: px, y: py };
  }
}

function aiDecide(s: SimState, sp: Spirit, target: { x: number; y: number } | null) {
  return (m: Mover): Dir => {
    const allowCave = sp.mode === 'eyes';
    const options: Dir[] = [];
    for (const d of DIRS) {
      if (d === OPP[m.dir] && m.dir !== D_NONE) continue;
      if (openForGhost(m.tx + DX[d], m.ty + DY[d], allowCave)) options.push(d);
    }
    if (options.length === 0) return m.dir !== D_NONE ? OPP[m.dir] : D_NONE;
    if (options.length === 1) return options[0];
    // effrayé : couloir au hasard (règle classique du genre)
    let random = sp.frightened && sp.mode === 'active';
    if (!random && sp.kind === 2 && sp.mode === 'active' && target) {
      s.wobble += 1;
      random = s.rng() < ABSINTHE_WOBBLE;
    }
    if (random || !target) return options[Math.floor(s.rng() * options.length)];
    // plus court chemin réel vers la cible, départage à vol d'oiseau
    const goal = nearestOpen(target.x, target.y, allowCave);
    const field = distanceField(goal.x, goal.y, allowCave);
    let best = options[0];
    let bestD = Infinity;
    for (const d of options) {
      const nx = wrapX(m.tx + DX[d]);
      const ny = m.ty + DY[d];
      const steps = field[ny * MAZE_W + nx];
      const dx = wrapDelta(nx, goal.x);
      const score = (steps < 0 ? 10_000 : steps) * 1000 + dx * dx + (ny - goal.y) * (ny - goal.y);
      if (score < bestD) {
        bestD = score;
        best = d;
      }
    }
    return best;
  };
}

// ---------------------------------------------------------------- pas de sim

/**
 * Avance la sim d'une frame. `wants[slot]` = direction demandée par chaque
 * manette (Bar-Man ou Spiritueux piloté).
 */
export function stepSim(s: SimState, wants: readonly Dir[]): void {
  s.events = 0;
  s.frame += 1;

  if (s.phase === 'over') {
    tickSpiritsIdle(s);
    return;
  }
  if (s.phase === 'ready') {
    if (s.frame >= s.phaseUntil) s.phase = 'play';
    return;
  }
  if (s.phase === 'clear') {
    if (s.frame >= s.phaseUntil) {
      if (s.mode === 'versus') endGame(s, 'barmen');
      else {
        s.level += 1;
        resetLevel(s);
      }
    }
    return;
  }

  const frightened = s.frame < s.frightUntil;
  if (!frightened) s.modeClock += 1;
  const speedK = levelSpeedFactor(s.level);

  // --- Bar-Men
  for (const b of s.barmen) {
    if (b.state === 'dead') {
      if (s.frame >= b.respawnAt) respawn(s, b);
      continue;
    }
    if (b.state !== 'alive') continue;
    const want = wants[b.slot] ?? D_NONE;
    reverseIfAsked(b.m, want);
    preTurn(b.m, want, openForPlayer);
    stepMover(b.m, SPEED_PLAYER * speedK, controlDecide(want, openForPlayer), (m) => eat(s, b, m));
    if (b.m.dir !== D_NONE) b.facing = b.m.dir;
    else if (want !== D_NONE) b.facing = want;
  }
  if (s.remaining === 0 && !s.attract) {
    s.phase = 'clear';
    s.phaseUntil = s.frame + CLEAR_FRAMES;
    s.events |= EV.CLEAR;
    for (const b of s.barmen) if (b.state === 'alive') addScore(s, b, SCORE.CLEAR_BONUS);
    return;
  }

  // --- Spiritueux
  for (const sp of s.spirits) {
    // relu ICI et non en début de pas : une pinte bue par un Bar-Man juste
    // au-dessus vient d'allonger la frayeur. L'ancienne valeur, lue avant,
    // annulait aussitôt l'effet de la pinte (bug : la pinte ne faisait rien).
    if (sp.frightened && s.frame >= s.frightUntil) sp.frightened = false;
    if (sp.popup && s.frame >= sp.popup.until) sp.popup = null;
    tickSpirit(s, sp, wants, speedK);
  }

  // --- contacts
  for (const b of s.barmen) {
    if (b.state !== 'alive') continue;
    const bx = moverX(b.m);
    const by = moverY(b.m);
    for (const sp of s.spirits) {
      if (sp.mode !== 'active') continue;
      const d = Math.hypot(wrapDelta(bx, moverX(sp.m)), by - moverY(sp.m));
      if (d > HIT_DIST) continue;
      if (sp.frightened) {
        b.combo += 1;
        const value = SCORE.SPIRIT * 2 ** Math.min(b.combo - 1, 3);
        addScore(s, b, value);
        sp.mode = 'eyes';
        sp.frightened = false;
        sp.popup = { x: moverX(sp.m), y: moverY(sp.m), value, until: s.frame + POPUP_FRAMES };
        s.events |= EV.EAT_SPIRIT;
      } else if (s.frame >= b.invulnUntil) {
        kill(s, b, sp);
        break;
      }
    }
  }
}

function tickSpiritsIdle(s: SimState): void {
  // écran de fin : les Spiritueux flottent sur place, rien ne bouge vraiment
  for (const sp of s.spirits) if (sp.popup && s.frame >= sp.popup.until) sp.popup = null;
}

function tickSpirit(s: SimState, sp: Spirit, wants: readonly Dir[], speedK: number): void {
  switch (sp.mode) {
    case 'house': {
      const slot = CAVE_SLOTS[sp.kind];
      sp.fx = slot.x;
      sp.fy = slot.y + Math.sin((s.frame + sp.kind * 13) / 9) * 0.18;
      if (s.frame >= sp.releaseAt) sp.mode = 'leaving';
      return;
    }
    case 'leaving': {
      // d'abord au centre de la cave, puis tout droit vers le comptoir
      const step = SPEED_CAVE;
      if (Math.abs(sp.fx - CAVE_CENTER.x) > 0.01) {
        sp.fx += Math.sign(CAVE_CENTER.x - sp.fx) * Math.min(step, Math.abs(CAVE_CENTER.x - sp.fx));
        sp.fy += (CAVE_CENTER.y - sp.fy) * 0.2;
        return;
      }
      sp.fx = CAVE_CENTER.x;
      sp.fy -= step;
      if (sp.fy <= CAVE_EXIT.y) {
        sp.mode = 'active';
        sp.m = { tx: CAVE_EXIT.x, ty: CAVE_EXIT.y, dir: D_NONE, t: 0 };
        // sorti après la pinte : il n'a pas bu, il n'a pas peur
        sp.frightened = false;
      }
      return;
    }
    case 'entering': {
      sp.fx = CAVE_CENTER.x;
      sp.fy += SPEED_CAVE * 2;
      if (sp.fy >= CAVE_CENTER.y) {
        sp.fy = CAVE_CENTER.y;
        sp.mode = 'house';
        sp.releaseAt = s.frame + Math.round(0.6 * FPS);
      }
      return;
    }
    case 'eyes': {
      stepMover(sp.m, SPEED_EYES, aiDecide(s, sp, CAVE_EXIT), (m) => {
        if (m.tx === CAVE_EXIT.x && m.ty === CAVE_EXIT.y) {
          sp.mode = 'entering';
          sp.fx = CAVE_EXIT.x;
          sp.fy = CAVE_EXIT.y;
        }
      });
      // arrivé pile sur la sortie sans repasser par un centre
      if (sp.mode === 'eyes' && sp.m.t === 0 && sp.m.tx === CAVE_EXIT.x && sp.m.ty === CAVE_EXIT.y) {
        sp.mode = 'entering';
        sp.fx = CAVE_EXIT.x;
        sp.fy = CAVE_EXIT.y;
      }
      return;
    }
    case 'active': {
      let speed: number;
      if (sp.frightened) speed = SPEED_FRIGHT;
      else speed = (sp.pilot !== null ? SPEED_PILOT : SPEED_SPIRIT) * speedK;
      if (inTunnel(sp.m)) speed *= TUNNEL_FACTOR;
      if (sp.pilot !== null) {
        const want = wants[sp.pilot] ?? D_NONE;
        const open = (x: number, y: number) => openForGhost(x, y, false);
        reverseIfAsked(sp.m, want);
        preTurn(sp.m, want, open);
        stepMover(sp.m, speed, controlDecide(want, open));
      } else {
        const target = spiritTarget(s, sp);
        stepMover(sp.m, speed, aiDecide(s, sp, target));
      }
      return;
    }
  }
}

function eat(s: SimState, b: BarMan, m: Mover): void {
  if (m.ty < 0 || m.ty >= MAZE_H) return;
  const i = m.ty * MAZE_W + m.tx;
  const item = s.items[i];
  if (item === ITEM_NONE) return;
  s.items[i] = ITEM_NONE;
  if (item === ITEM_BONUS) {
    // verre bonus du cercle d'une pinte : des points, rien d'autre
    b.glasses += 1;
    addScore(s, b, SCORE.GLASS);
    s.events |= EV.GLASS;
    return;
  }
  s.remaining -= 1;
  const q = quarterOf(i);
  if (item === ITEM_GLASS) {
    b.glasses += 1;
    addScore(s, b, SCORE.GLASS);
    s.events |= EV.GLASS;
    maybeRefillPint(s, q);
  } else if (item === ITEM_PINT) {
    addScore(s, b, SCORE.PINT);
    s.events |= EV.PINT;
    if (s.pintQuarters[q]) s.pintQuarters[q].drunk = true;
    spawnGlassRing(s, i);
    maybeRefillPint(s, q);
    s.frightUntil = s.frame + frightFrames(s.level);
    for (const other of s.barmen) other.combo = 0;
    for (const sp of s.spirits) {
      if (sp.mode !== 'active') continue;
      sp.frightened = true;
      // demi-tour de surprise, sauf pour un Spiritueux piloté : son joueur décide
      if (sp.pilot === null && sp.m.dir !== D_NONE && sp.m.t > 0) reverseIfAsked(sp.m, OPP[sp.m.dir]);
    }
  }
}

function addScore(s: SimState, b: BarMan, value: number): void {
  b.score += value;
  if (b.score >= b.nextLifeAt) {
    b.nextLifeAt += EXTRA_LIFE_EVERY;
    b.lives += 1;
    s.events |= EV.EXTRA_LIFE;
  }
}

function kill(s: SimState, b: BarMan, by: Spirit): void {
  b.lives -= 1;
  b.diedAt = s.frame;
  b.combo = 0;
  s.events |= EV.DEATH;
  if (by.pilot !== null) {
    by.score += SCORE.CATCH;
    by.catches += 1;
    s.events |= EV.CATCH;
  }
  if (b.lives > 0) {
    b.state = 'dead';
    b.respawnAt = s.frame + RESPAWN_FRAMES;
  } else {
    b.state = 'out';
    if (s.barmen.every((x) => x.state === 'out')) endGame(s, s.mode === 'versus' ? 'spirits' : null);
  }
}

function respawn(s: SimState, b: BarMan): void {
  const i = s.barmen.indexOf(b);
  const sp = PLAYER_SPAWNS[i % PLAYER_SPAWNS.length];
  b.m = { tx: sp.x, ty: sp.y, dir: D_NONE, t: 0 };
  b.state = 'alive';
  b.invulnUntil = s.frame + INVULN_FRAMES;
}

function endGame(s: SimState, winner: Winner): void {
  s.phase = 'over';
  s.winner = winner;
  s.events |= EV.OVER;
}

/** position affichable d'un Spiritueux (cave comprise) */
export function spiritPos(sp: Spirit): { x: number; y: number } {
  if (sp.mode === 'active' || sp.mode === 'eyes') return { x: moverX(sp.m), y: moverY(sp.m) };
  return { x: sp.fx, y: sp.fy };
}

/** direction du regard d'un Spiritueux */
export function spiritLook(sp: Spirit): Dir {
  if (sp.mode === 'active' || sp.mode === 'eyes') return sp.m.dir;
  if (sp.mode === 'leaving') return D_UP;
  if (sp.mode === 'entering') return D_DOWN;
  return D_NONE;
}
