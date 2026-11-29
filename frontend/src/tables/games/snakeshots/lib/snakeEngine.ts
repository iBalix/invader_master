/**
 * Moteur pur de Snake & Shots (aucune dépendance au DOM, testé par
 * scripts/check-snake.ts).
 *
 * DEUX COPIES IDENTIQUES : frontend/src/tables/games/snakeshots/lib/ (la
 * partie) et backend/src/games/snakeshots/ (le serveur REJOUE la partie pour
 * recompter le score avant de l'inscrire au classement du bar). Railway
 * construit les deux depuis des racines séparées : le fichier est dupliqué,
 * et scripts/check-flap-sim.js vérifie que les copies ne divergent pas.
 * Modifier l'une = recopier l'autre.
 *
 * Déterministe : le hasard (placement des consommables) vient d'un
 * générateur à graine (mulberry32) logé dans l'état. Même graine + mêmes
 * virages aux mêmes pas = même partie, au point près.
 *
 * Conçu pour ne RIEN allouer pendant la partie : l'état est créé une fois
 * (createGame), puis `step` et `queueDir` ne font que muter des tableaux typés
 * pré-alloués. Pas d'objet, de tableau ni de closure créés à chaque pas : le
 * ramasse-miettes n'a rien à faire pendant qu'on joue.
 *
 *   - corps du serpent : tampon circulaire `body` (indices de cases), de la
 *     queue (`tail`) vers la tête (`head`), `length` segments ;
 *   - occupation : `occ[case] = 1` si le serpent y est (collision en O(1)) ;
 *   - consommables : une case par type (`itemCell`), -1 si absent, avec une
 *     durée de vie en ms (`itemTtl`) pour le citron et le shot ;
 *   - file des directions : 2 coups au plus (`queue`), un coup qui
 *     reviendrait sur soi-même ou répéterait le précédent est refusé.
 *
 * Le moteur avance d'UN pas par appel de `step`. La cadence (ms par pas) est
 * donnée par `stepInterval`, qui raccourcit avec le nombre de verres bus :
 * c'est l'accélération progressive. Les durées (citron, shot, happy hour)
 * sont décomptées en ms de jeu, de pas en pas.
 */

// ---------------------------------------------------------------- constantes

/** grille fixe (≈ 16:9) : les scores restent comparables d'une dalle à l'autre */
export const COLS = 28;
export const ROWS = 16;

export const UP = 0;
export const RIGHT = 1;
export const DOWN = 2;
export const LEFT = 3;
export type Dir = 0 | 1 | 2 | 3;
export const DX: readonly number[] = [0, 1, 0, -1];
export const DY: readonly number[] = [-1, 0, 1, 0];

/** types de consommables (index dans itemCell / itemTtl) */
export const GLASS = 0; // verre de bière : toujours présent, fait grandir
export const LEMON = 1; // citron : de passage, raccourcit le serpent
export const SHOT = 2; // shot : de passage, déclenche l'happy hour (points ×2)
export const ITEM_KINDS = 3;

export const READY = 0;
export const PLAYING = 1;
export const DEAD = 2;

/** événements du dernier pas (masque de bits lu par le rendu et les sons) */
export const EV_GLASS = 1;
export const EV_LEMON = 2;
export const EV_SHOT = 4;
export const EV_DIE = 8;
export const EV_EXPIRE = 16; // un citron ou un shot a disparu sans être pris
export const EV_SPAWN_BONUS = 32; // un citron ou un shot vient d'apparaître
export const EV_HAPPY_END = 64;

export const RULES = {
  startLength: 4,
  minLength: 3,
  /** cadence : 140 ms par pas au départ (≈ 7 cases/s)… */
  baseStepMs: 140,
  /** …moins 3 ms par verre bu… */
  accelPerGlass: 3,
  /** …jusqu'à 65 ms (≈ 15 cases/s), atteint au 25e verre */
  minStepMs: 65,
  glassPoints: 10,
  glassGrow: 1,
  lemonPoints: 30,
  lemonShrink: 2,
  lemonTtlMs: 7000,
  /** un citron apparaît tous les N verres */
  lemonEvery: 4,
  shotPoints: 50,
  shotTtlMs: 5000,
  /** un shot apparaît tous les N verres */
  shotEvery: 7,
  happyMs: 8000,
  happyMultiplier: 2,
  queueMax: 2,
} as const;

// ---------------------------------------------------------------- état

export interface SnakeGame {
  readonly cols: number;
  readonly rows: number;
  readonly size: number;
  /** true : on traverse les bords (mode « Sans fond ») ; false : les bords tuent */
  readonly wrap: boolean;
  /** graine de la partie en cours (fournie par le serveur pour le classement) */
  seed: number;
  /** état du générateur pseudo-aléatoire */
  rngState: number;

  readonly body: Int16Array;
  readonly occ: Uint8Array;
  tail: number;
  head: number;
  length: number;
  /** segments à ajouter aux prochains pas (la queue ne bouge pas) */
  grow: number;

  dir: Dir;
  readonly queue: Int8Array;
  qLen: number;

  readonly itemCell: Int16Array;
  readonly itemTtl: Float64Array;

  status: number;
  score: number;
  glasses: number;
  happyMs: number;
  steps: number;
  /** événements du dernier pas (EV_*) */
  events: number;
  /** case de la queue AVANT le dernier pas (pour le glissé fluide du rendu) */
  prevTail: number;
  /** case de la tête AVANT le dernier pas */
  prevHead: number;
  /** case où le serpent s'est écrasé (mur : -1) */
  crashCell: number;
}

/** graine tirée au hasard (partie locale, hors classement) */
export function randomSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

export function createGame(wrap: boolean, seed: number = randomSeed(), cols = COLS, rows = ROWS): SnakeGame {
  const size = cols * rows;
  const g: SnakeGame = {
    cols,
    rows,
    size,
    wrap,
    seed: seed >>> 0,
    rngState: seed >>> 0,
    body: new Int16Array(size),
    occ: new Uint8Array(size),
    tail: 0,
    head: 0,
    length: 0,
    grow: 0,
    dir: RIGHT,
    queue: new Int8Array(RULES.queueMax),
    qLen: 0,
    itemCell: new Int16Array(ITEM_KINDS),
    itemTtl: new Float64Array(ITEM_KINDS),
    status: READY,
    score: 0,
    glasses: 0,
    happyMs: 0,
    steps: 0,
    events: 0,
    prevTail: 0,
    prevHead: 0,
    crashCell: -1,
  };
  resetGame(g);
  return g;
}

/** remet la partie à zéro SANS rien allouer (même tableaux), avec une nouvelle graine si fournie */
export function resetGame(g: SnakeGame, seed?: number): void {
  if (seed !== undefined) g.seed = seed >>> 0;
  g.rngState = g.seed;
  g.occ.fill(0);
  g.itemCell.fill(-1);
  g.itemTtl.fill(0);
  const y = g.rows >> 1;
  const x0 = (g.cols >> 2) - 1;
  for (let k = 0; k < RULES.startLength; k += 1) {
    const cell = y * g.cols + x0 + k;
    g.body[k] = cell;
    g.occ[cell] = 1;
  }
  g.tail = 0;
  g.head = RULES.startLength - 1;
  g.length = RULES.startLength;
  g.grow = 0;
  g.dir = RIGHT;
  g.qLen = 0;
  g.status = READY;
  g.score = 0;
  g.glasses = 0;
  g.happyMs = 0;
  g.steps = 0;
  g.events = 0;
  g.prevTail = g.body[g.tail];
  g.prevHead = g.body[g.head];
  g.crashCell = -1;
  spawn(g, GLASS);
}

// ---------------------------------------------------------------- lecture

export function headCell(g: SnakeGame): number {
  return g.body[g.head];
}

export function tailCell(g: SnakeGame): number {
  return g.body[g.tail];
}

/** k-ième segment en partant de la queue (0 = queue, length-1 = tête) */
export function segment(g: SnakeGame, k: number): number {
  let i = g.tail + k;
  if (i >= g.size) i -= g.size;
  return g.body[i];
}

/** ms par pas, selon le nombre de verres bus (accélération progressive) */
export function stepInterval(g: SnakeGame): number {
  const ms = RULES.baseStepMs - g.glasses * RULES.accelPerGlass;
  return ms < RULES.minStepMs ? RULES.minStepMs : ms;
}

/** niveau de vitesse affiché (1 au départ, 26 = vitesse maximale) */
export function speedLevel(g: SnakeGame): number {
  return Math.round((RULES.baseStepMs - stepInterval(g)) / RULES.accelPerGlass) + 1;
}

export function multiplier(g: SnakeGame): number {
  return g.happyMs > 0 ? RULES.happyMultiplier : 1;
}

// ---------------------------------------------------------------- commandes

/**
 * Ajoute une direction à la file (2 coups au plus). Refusée si elle répète la
 * dernière direction prévue ou la prend à contre-sens (on ne se retourne pas
 * sur soi-même, même sur un double appui rapide entre deux pas).
 * Depuis l'état READY, une direction acceptée lance la partie.
 */
export function queueDir(g: SnakeGame, d: Dir): boolean {
  if (g.status === DEAD) return false;
  if (g.qLen >= RULES.queueMax) return false;
  const last = g.qLen > 0 ? g.queue[g.qLen - 1] : g.dir;
  if (d === last || d === ((last + 2) & 3)) {
    // au départ, un appui dans le sens de la marche lance quand même la partie
    if (g.status === READY && d === last) g.status = PLAYING;
    return false;
  }
  g.queue[g.qLen] = d;
  g.qLen += 1;
  if (g.status === READY) g.status = PLAYING;
  return true;
}

export function start(g: SnakeGame): void {
  if (g.status === READY) g.status = PLAYING;
}

// ---------------------------------------------------------------- pas de jeu

/** avance d'un pas ; renvoie le masque d'événements (aussi dans g.events) */
export function step(g: SnakeGame): number {
  g.events = 0;
  if (g.status !== PLAYING) return 0;
  const dt = stepInterval(g);
  g.steps += 1;

  if (g.qLen > 0) {
    g.dir = g.queue[0] as Dir;
    g.queue[0] = g.queue[1];
    g.qLen -= 1;
  }

  const from = g.body[g.head];
  g.prevHead = from;
  g.prevTail = g.body[g.tail];
  let x = (from % g.cols) + DX[g.dir];
  let y = ((from / g.cols) | 0) + DY[g.dir];
  if (x < 0 || x >= g.cols || y < 0 || y >= g.rows) {
    if (!g.wrap) return die(g, -1);
    if (x < 0) x = g.cols - 1;
    else if (x >= g.cols) x = 0;
    if (y < 0) y = g.rows - 1;
    else if (y >= g.rows) y = 0;
  }
  const next = y * g.cols + x;

  // la queue avance avant le test : on peut suivre sa propre queue de près
  if (g.grow > 0) {
    g.grow -= 1;
  } else {
    g.occ[g.body[g.tail]] = 0;
    g.tail += 1;
    if (g.tail >= g.size) g.tail = 0;
    g.length -= 1;
  }
  if (g.occ[next]) return die(g, next);

  g.head += 1;
  if (g.head >= g.size) g.head = 0;
  g.body[g.head] = next;
  g.occ[next] = 1;
  g.length += 1;

  // consommables
  const mult = multiplier(g);
  if (next === g.itemCell[GLASS]) {
    g.events |= EV_GLASS;
    g.glasses += 1;
    g.score += RULES.glassPoints * mult;
    g.grow += RULES.glassGrow;
    g.itemCell[GLASS] = -1;
    spawn(g, GLASS);
    if (g.glasses % RULES.lemonEvery === 0 && g.itemCell[LEMON] < 0 && spawn(g, LEMON)) {
      g.itemTtl[LEMON] = RULES.lemonTtlMs;
      g.events |= EV_SPAWN_BONUS;
    }
    if (g.glasses % RULES.shotEvery === 0 && g.itemCell[SHOT] < 0 && spawn(g, SHOT)) {
      g.itemTtl[SHOT] = RULES.shotTtlMs;
      g.events |= EV_SPAWN_BONUS;
    }
  } else if (next === g.itemCell[LEMON]) {
    g.events |= EV_LEMON;
    g.score += RULES.lemonPoints * mult;
    g.itemCell[LEMON] = -1;
    shrink(g, RULES.lemonShrink);
  } else if (next === g.itemCell[SHOT]) {
    g.events |= EV_SHOT;
    g.score += RULES.shotPoints * mult;
    g.itemCell[SHOT] = -1;
    g.happyMs = RULES.happyMs;
  }

  // durées de vie
  for (let k = LEMON; k < ITEM_KINDS; k += 1) {
    if (g.itemCell[k] < 0) continue;
    g.itemTtl[k] -= dt;
    if (g.itemTtl[k] <= 0) {
      g.itemCell[k] = -1;
      g.events |= EV_EXPIRE;
    }
  }
  if (g.happyMs > 0 && !(g.events & EV_SHOT)) {
    g.happyMs -= dt;
    if (g.happyMs <= 0) {
      g.happyMs = 0;
      g.events |= EV_HAPPY_END;
    }
  }
  return g.events;
}

function die(g: SnakeGame, cell: number): number {
  g.status = DEAD;
  g.crashCell = cell;
  g.qLen = 0;
  g.events |= EV_DIE;
  return g.events;
}

/** retire n segments côté queue, sans descendre sous minLength */
function shrink(g: SnakeGame, n: number): void {
  // une croissance encore due est annulée en premier
  const fromGrow = Math.min(g.grow, n);
  g.grow -= fromGrow;
  let left = n - fromGrow;
  while (left > 0 && g.length > RULES.minLength) {
    g.occ[g.body[g.tail]] = 0;
    g.tail += 1;
    if (g.tail >= g.size) g.tail = 0;
    g.length -= 1;
    left -= 1;
  }
}

/**
 * Pose un consommable sur une case libre tirée au hasard (ni serpent ni autre
 * consommable). Tirage uniforme sans allocation : on tire un rang parmi les
 * cases libres puis on parcourt la grille. Renvoie false si la grille est
 * pleine.
 */
function spawn(g: SnakeGame, kind: number): boolean {
  let used = g.length;
  for (let k = 0; k < ITEM_KINDS; k += 1) if (g.itemCell[k] >= 0) used += 1;
  const free = g.size - used;
  if (free <= 0) return false;
  let rank = Math.floor(random(g) * free);
  if (rank >= free) rank = free - 1;
  for (let c = 0; c < g.size; c += 1) {
    if (g.occ[c] || c === g.itemCell[0] || c === g.itemCell[1] || c === g.itemCell[2]) continue;
    if (rank === 0) {
      g.itemCell[kind] = c;
      return true;
    }
    rank -= 1;
  }
  return false;
}

/** mulberry32 sur l'état de la partie : [0, 1), sans allocation */
function random(g: SnakeGame): number {
  g.rngState = (g.rngState + 0x6d2b79f5) >>> 0;
  let t = g.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- journal et rejeu

/**
 * Journal d'une partie : un nombre par virage ACCEPTÉ par queueDir, codé
 * `pas * 4 + direction`, où `pas` est g.steps au moment de l'appui. C'est
 * tout ce qu'il faut pour rejouer la partie (le reste est déterministe).
 */
export function logEntry(g: SnakeGame, d: Dir): number {
  return g.steps * 4 + d;
}

/** au-delà, la partie est refusée (≈ 9 h à vitesse maximale) */
export const REPLAY_MAX_STEPS = 500_000;
export const REPLAY_MAX_LOG = 100_000;

/**
 * Rejoue une partie à partir de sa graine et de son journal. Renvoie l'état
 * final (partie terminée), ou null si le journal est incohérent : entrée mal
 * formée ou dans le désordre, virage que le moteur refuse, virage après la
 * fin, ou partie qui ne se termine pas.
 */
export function replay(wrap: boolean, seed: number, log: readonly number[]): SnakeGame | null {
  if (log.length > REPLAY_MAX_LOG) return null;
  const g = createGame(wrap, seed);
  start(g);
  let i = 0;
  while (g.status === PLAYING) {
    while (i < log.length) {
      const e = log[i];
      if (!Number.isSafeInteger(e) || e < 0) return null;
      const at = Math.floor(e / 4);
      if (at < g.steps) return null;
      if (at > g.steps) break;
      if (!queueDir(g, (e & 3) as Dir)) return null;
      i += 1;
    }
    if (g.steps >= REPLAY_MAX_STEPS) return null;
    step(g);
  }
  return i === log.length ? g : null;
}
