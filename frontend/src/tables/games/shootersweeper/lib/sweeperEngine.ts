/**
 * Moteur de Shooter Sweeper : le Démineur, en fonctions pures.
 *
 * Aucune dépendance à React ni au DOM. Chaque action renvoie un NOUVEAU
 * plateau (ou le même objet si rien n'a changé, ce qui laisse React sauter le
 * rendu). Les tableaux sont des Uint8Array : 480 octets pour le niveau
 * Girafe, la copie à chaque coup ne coûte rien.
 *
 * Règles :
 *   - les shots (mines) sont posés au PREMIER coup, jamais sur la case jouée
 *     ni sur ses voisines : le premier coup ouvre toujours une zone ;
 *   - une case sans shot autour s'ouvre en cascade (remplissage itératif, pas
 *     de récursion : pas de risque de pile sur 480 cases) ;
 *   - « accord » : rejouer un chiffre déjà ouvert, quand il a autant de
 *     drapeaux autour que sa valeur, ouvre toutes ses voisines restantes ;
 *   - gagné quand toutes les cases sans shot sont ouvertes (les drapeaux ne
 *     sont pas obligatoires) ; perdu au premier shot ouvert.
 */

export const HIDDEN = 0;
export const OPEN = 1;
export const FLAG = 2;

export type Status = 'ready' | 'playing' | 'won' | 'lost';

export interface Board {
  cols: number;
  rows: number;
  mines: number;
  /** 1 = shot sur la case (vide tant que `placed` est faux) */
  mine: Uint8Array;
  /** nombre de shots autour de la case, 0..8 */
  adj: Uint8Array;
  /** HIDDEN | OPEN | FLAG */
  cell: Uint8Array;
  placed: boolean;
  opened: number;
  flags: number;
  status: Status;
  /** case du shot qui a fait perdre, -1 sinon */
  exploded: number;
}

export function createBoard(cols: number, rows: number, mines: number): Board {
  const n = cols * rows;
  return {
    cols,
    rows,
    // jamais plus de shots que de cases hors zone de départ (3x3)
    mines: Math.max(1, Math.min(mines, n - 9)),
    mine: new Uint8Array(n),
    adj: new Uint8Array(n),
    cell: new Uint8Array(n),
    placed: false,
    opened: 0,
    flags: 0,
    status: 'ready',
    exploded: -1,
  };
}

/** voisines de la case i (jusqu'à 8), écrites dans `out` ; renvoie leur nombre */
export function neighbors(b: Board, i: number, out: Int32Array): number {
  const x = i % b.cols;
  const y = (i - x) / b.cols;
  let k = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    const ny = y + dy;
    if (ny < 0 || ny >= b.rows) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      if (nx < 0 || nx >= b.cols) continue;
      out[k] = ny * b.cols + nx;
      k += 1;
    }
  }
  return k;
}

const NB = new Int32Array(8);

/** pose les shots en évitant la case `safe` et ses voisines (tirage de Fisher-Yates partiel) */
function placeMines(b: Board, safe: number, rand: () => number): Board {
  const n = b.cols * b.rows;
  const forbidden = new Uint8Array(n);
  forbidden[safe] = 1;
  const k = neighbors(b, safe, NB);
  for (let j = 0; j < k; j += 1) forbidden[NB[j]] = 1;

  const pool: number[] = [];
  for (let i = 0; i < n; i += 1) if (!forbidden[i]) pool.push(i);

  const mine = new Uint8Array(n);
  for (let m = 0; m < b.mines; m += 1) {
    const r = m + Math.floor(rand() * (pool.length - m));
    const tmp = pool[m];
    pool[m] = pool[r];
    pool[r] = tmp;
    mine[pool[m]] = 1;
  }

  const adj = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if (!mine[i]) continue;
    const c = neighbors(b, i, NB);
    for (let j = 0; j < c; j += 1) adj[NB[j]] += 1;
  }
  return { ...b, mine, adj, placed: true, status: 'playing' };
}

function isOver(b: Board): boolean {
  return b.status === 'won' || b.status === 'lost';
}

/** ouvre les cases listées (cascade comprise) sur une copie de `cell` ; gère victoire et défaite */
function openCells(b: Board, starts: number[]): Board {
  const cell = b.cell.slice();
  let opened = b.opened;
  let flags = b.flags;
  let exploded = -1;
  const stack = starts.slice();
  const local = new Int32Array(8);

  while (stack.length > 0) {
    const i = stack.pop() as number;
    if (cell[i] !== HIDDEN) continue;
    if (b.mine[i]) {
      if (exploded < 0) exploded = i;
      continue;
    }
    cell[i] = OPEN;
    opened += 1;
    if (b.adj[i] === 0) {
      const k = neighbors(b, i, local);
      for (let j = 0; j < k; j += 1) {
        const ni = local[j];
        // un drapeau posé à tort sur une case vide saute dans la cascade
        if (cell[ni] === FLAG && !b.mine[ni]) {
          cell[ni] = HIDDEN;
          flags -= 1;
        }
        if (cell[ni] === HIDDEN) stack.push(ni);
      }
    }
  }

  if (exploded >= 0) {
    return { ...b, cell, opened, flags, status: 'lost', exploded };
  }
  const safeCells = b.cols * b.rows - b.mines;
  if (opened >= safeCells) {
    // victoire : tous les shots restants reçoivent leur drapeau
    for (let i = 0; i < cell.length; i += 1) if (b.mine[i]) cell[i] = FLAG;
    return { ...b, cell, opened, flags: b.mines, status: 'won' };
  }
  return { ...b, cell, opened, flags };
}

/** joue la case i : creuse si elle est cachée, accord si c'est un chiffre ouvert */
export function reveal(b: Board, i: number, rand: () => number = Math.random): Board {
  if (isOver(b) || i < 0 || i >= b.cell.length) return b;
  if (b.cell[i] === FLAG) return b;
  if (b.cell[i] === OPEN) return chord(b, i);
  const ready = b.placed ? b : placeMines(b, i, rand);
  return openCells(ready, [i]);
}

/** accord sur un chiffre ouvert : ouvre ses voisines si les drapeaux autour égalent sa valeur */
export function chord(b: Board, i: number): Board {
  if (isOver(b) || b.cell[i] !== OPEN || b.adj[i] === 0) return b;
  const k = neighbors(b, i, NB);
  let flagsAround = 0;
  const targets: number[] = [];
  for (let j = 0; j < k; j += 1) {
    const ni = NB[j];
    if (b.cell[ni] === FLAG) flagsAround += 1;
    else if (b.cell[ni] === HIDDEN) targets.push(ni);
  }
  if (flagsAround !== b.adj[i] || targets.length === 0) return b;
  return openCells(b, targets);
}

/** pose ou retire un drapeau sur une case cachée */
export function toggleFlag(b: Board, i: number): Board {
  if (isOver(b) || i < 0 || i >= b.cell.length) return b;
  const state = b.cell[i];
  if (state === OPEN) return b;
  const cell = b.cell.slice();
  cell[i] = state === FLAG ? HIDDEN : FLAG;
  return { ...b, cell, flags: b.flags + (state === FLAG ? -1 : 1) };
}

/**
 * Code d'affichage d'une case, un entier par état visible : c'est la seule
 * chose que reçoit le composant de case (mémoïsé), donc un coup ne redessine
 * que les cases dont le code change.
 *   0..8  ouverte, chiffre
 *   9     cachée
 *   10    drapeau
 *   11    shot dévoilé en fin de partie
 *   12    shot qui a fait perdre
 *   13    drapeau posé à tort (révélé en fin de partie)
 */
export const VIEW_HIDDEN = 9;
export const VIEW_FLAG = 10;
export const VIEW_MINE = 11;
export const VIEW_EXPLODED = 12;
export const VIEW_WRONG_FLAG = 13;

export function viewCode(b: Board, i: number): number {
  const state = b.cell[i];
  if (b.status === 'lost') {
    if (i === b.exploded) return VIEW_EXPLODED;
    if (state === FLAG) return b.mine[i] ? VIEW_FLAG : VIEW_WRONG_FLAG;
    if (state === HIDDEN && b.mine[i]) return VIEW_MINE;
  }
  if (state === OPEN) return b.adj[i];
  if (state === FLAG) return VIEW_FLAG;
  return VIEW_HIDDEN;
}
