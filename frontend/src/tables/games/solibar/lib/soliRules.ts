/**
 * Soli Bar : règles du Klondike (le Solitaire classique), en TypeScript pur.
 *
 * Aucune dépendance au DOM ni à React : le module est vérifié hors navigateur
 * par scripts/check-solibar.ts.
 *
 * FICHIER DUPLIQUÉ À L'IDENTIQUE dans backend/src/games/solibar/soliRules.ts :
 * le serveur rejoue le journal d'une partie (cf. replay) pour valider un
 * record au nombre de coups. scripts/check-flap-sim.js vérifie que les deux
 * copies sont identiques ; modifier l'une, c'est recopier l'autre. Chaque action renvoie un NOUVEL état (jamais
 * de mutation), ce qui donne l'annulation gratuitement (pile d'états) et
 * permet à React de ne redessiner que les cartes qui ont bougé.
 *
 * Cartes au format compact du blackjack ("As" = As de pique, "Td" = 10 de
 * carreau) : on réutilise tel quel le dessin des cartes de
 * games/blackjack/themes/CardGlyph.tsx. Un jeu de 52 cartes n'a pas de
 * doublon, la chaîne sert donc aussi d'identifiant (clé React).
 *
 * Barème : celui du Solitaire de Windows en mode standard.
 *   défausse -> colonne      +5
 *   défausse -> fondation   +10
 *   colonne  -> fondation   +10
 *   carte retournée          +5
 *   fondation -> colonne    -15
 *   recyclage de la pioche  -100 (pioche 1) / -20 (pioche 3)
 * Le score ne descend jamais sous zéro. Bonus de temps à la victoire :
 * 700 000 / secondes au-delà de 30 s (cf. timeBonus).
 */

export type Suit = 's' | 'h' | 'd' | 'c';
export type CardId = string;
export type DrawCount = 1 | 3;

export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'] as const;

export interface Column {
  /** cartes face cachée, de la plus profonde à la plus haute */
  down: CardId[];
  /** cartes face visible, de la plus profonde à celle du dessus */
  up: CardId[];
}

export interface SoliState {
  /** talon, dessus = dernier élément */
  stock: CardId[];
  /** défausse, dessus = dernier élément */
  waste: CardId[];
  /** 4 fondations, l'As en premier */
  foundations: CardId[][];
  /** 7 colonnes */
  tableau: Column[];
  drawCount: DrawCount;
  score: number;
  moves: number;
  won: boolean;
  /** graine de la donne (rejouable avec ?seed=) */
  seed: number;
}

export type PileRef =
  | { kind: 'stock' }
  | { kind: 'waste' }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; index: number };

// ---------------------------------------------------------------- cartes

export function rankOf(card: CardId): number {
  return RANKS.indexOf(card[0] as (typeof RANKS)[number]) + 1;
}

export function suitOf(card: CardId): Suit {
  return card[1] as Suit;
}

export function isRed(card: CardId): boolean {
  const s = suitOf(card);
  return s === 'h' || s === 'd';
}

export function fullDeck(): CardId[] {
  const out: CardId[] = [];
  for (const s of SUITS) for (const r of RANKS) out.push(`${r}${s}`);
  return out;
}

/** générateur pseudo-aléatoire 32 bits, déterministe pour une graine donnée */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(): number {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 0xffffffff);
}

// ---------------------------------------------------------------- donne

export function deal(seed: number, drawCount: DrawCount): SoliState {
  const rnd = mulberry32(seed);
  const deck = fullDeck();
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau: Column[] = Array.from({ length: 7 }, () => ({ down: [], up: [] }));
  // distribution ligne par ligne, comme à la main : la colonne i reçoit i
  // cartes cachées puis une visible
  let k = 0;
  for (let row = 0; row < 7; row += 1) {
    for (let col = row; col < 7; col += 1) {
      const card = deck[k++];
      if (col === row) tableau[col].up.push(card);
      else tableau[col].down.push(card);
    }
  }
  return {
    stock: deck.slice(k).reverse(),
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    drawCount,
    score: 0,
    moves: 0,
    won: false,
    seed,
  };
}

// ---------------------------------------------------------------- lecture

/** cartes déplacées si on saisit `idx` dans la pile `from` (vide = rien à prendre) */
export function pickable(state: SoliState, from: PileRef, idx: number): CardId[] {
  switch (from.kind) {
    case 'waste':
      return state.waste.length ? [state.waste[state.waste.length - 1]] : [];
    case 'foundation': {
      const f = state.foundations[from.index];
      return f.length ? [f[f.length - 1]] : [];
    }
    case 'tableau': {
      const up = state.tableau[from.index].up;
      if (idx < 0 || idx >= up.length) return [];
      return up.slice(idx);
    }
    default:
      return [];
  }
}

function topOf(pile: CardId[]): CardId | undefined {
  return pile[pile.length - 1];
}

export function canDropOn(state: SoliState, cards: CardId[], to: PileRef): boolean {
  if (cards.length === 0) return false;
  const first = cards[0];
  if (to.kind === 'foundation') {
    if (cards.length !== 1) return false;
    const top = topOf(state.foundations[to.index]);
    if (!top) return rankOf(first) === 1;
    return suitOf(top) === suitOf(first) && rankOf(first) === rankOf(top) + 1;
  }
  if (to.kind === 'tableau') {
    const col = state.tableau[to.index];
    const top = topOf(col.up);
    if (!top) return col.down.length === 0 && rankOf(first) === 13;
    return isRed(top) !== isRed(first) && rankOf(first) === rankOf(top) - 1;
  }
  return false;
}

export function samePile(a: PileRef, b: PileRef): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'foundation' || a.kind === 'tableau') return a.index === (b as typeof a).index;
  return true;
}

export function canMove(state: SoliState, from: PileRef, idx: number, to: PileRef): boolean {
  if (state.won || samePile(from, to)) return false;
  return canDropOn(state, pickable(state, from, idx), to);
}

export function isWon(state: SoliState): boolean {
  return state.foundations.every((f) => f.length === 13);
}

/** plus rien de caché ni à piocher : la fin se joue toute seule */
export function canAutoComplete(state: SoliState): boolean {
  return (
    !state.won &&
    state.stock.length === 0 &&
    state.waste.length === 0 &&
    state.tableau.every((c) => c.down.length === 0)
  );
}

// ---------------------------------------------------------------- actions

function points(from: PileRef, to: PileRef): number {
  if (from.kind === 'waste' && to.kind === 'tableau') return 5;
  if (from.kind === 'waste' && to.kind === 'foundation') return 10;
  if (from.kind === 'tableau' && to.kind === 'foundation') return 10;
  if (from.kind === 'foundation' && to.kind === 'tableau') return -15;
  return 0;
}

/** tirer du talon, ou le recycler s'il est vide. null = rien à faire */
export function draw(state: SoliState): SoliState | null {
  if (state.won) return null;
  if (state.stock.length > 0) {
    const n = Math.min(state.drawCount, state.stock.length);
    const taken = state.stock.slice(state.stock.length - n).reverse();
    return {
      ...state,
      stock: state.stock.slice(0, state.stock.length - n),
      waste: [...state.waste, ...taken],
      moves: state.moves + 1,
    };
  }
  if (state.waste.length === 0) return null;
  const penalty = state.drawCount === 1 ? 100 : 20;
  return {
    ...state,
    stock: [...state.waste].reverse(),
    waste: [],
    score: Math.max(0, state.score - penalty),
    moves: state.moves + 1,
  };
}

/** déplacer les cartes saisies en `idx` de `from` vers `to`. null = coup illégal */
export function move(state: SoliState, from: PileRef, idx: number, to: PileRef): SoliState | null {
  if (!canMove(state, from, idx, to)) return null;
  const cards = pickable(state, from, idx);
  let score = state.score + points(from, to);

  const waste = from.kind === 'waste' ? state.waste.slice(0, -1) : state.waste;
  const foundations = state.foundations.map((f, i) => {
    if (from.kind === 'foundation' && from.index === i) return f.slice(0, -1);
    if (to.kind === 'foundation' && to.index === i) return [...f, ...cards];
    return f;
  });
  const tableau = state.tableau.map((col, i) => {
    let next = col;
    if (from.kind === 'tableau' && from.index === i) {
      next = { down: col.down, up: col.up.slice(0, idx) };
      // la carte cachée découverte se retourne d'elle-même
      if (next.up.length === 0 && next.down.length > 0) {
        next = { down: next.down.slice(0, -1), up: [next.down[next.down.length - 1]] };
        score += 5;
      }
    }
    if (to.kind === 'tableau' && to.index === i) next = { down: next.down, up: [...next.up, ...cards] };
    return next;
  });

  const next: SoliState = {
    ...state,
    waste,
    foundations,
    tableau,
    score: Math.max(0, score),
    moves: state.moves + 1,
  };
  next.won = isWon(next);
  return next;
}

/**
 * Meilleure destination pour un tap (ou un double appui clavier) : la
 * fondation d'abord, puis une colonne non vide, puis une colonne vide (sauf
 * pour un Roi déjà seul en tête de colonne, ce qui ne servirait à rien).
 * Parcours des colonnes à partir de la voisine de droite, pour qu'appuyer
 * plusieurs fois fasse « tourner » une carte entre les places possibles.
 */
export function bestTarget(state: SoliState, from: PileRef, idx: number): PileRef | null {
  const cards = pickable(state, from, idx);
  if (cards.length === 0) return null;
  if (cards.length === 1 && from.kind !== 'foundation') {
    for (let i = 0; i < 4; i += 1) {
      const to: PileRef = { kind: 'foundation', index: i };
      if (canMove(state, from, idx, to)) return to;
    }
  }
  const start = from.kind === 'tableau' ? from.index + 1 : 0;
  let empty: PileRef | null = null;
  for (let k = 0; k < 7; k += 1) {
    const i = (start + k) % 7;
    const to: PileRef = { kind: 'tableau', index: i };
    if (!canMove(state, from, idx, to)) continue;
    const col = state.tableau[i];
    if (col.up.length > 0) return to;
    const leadsColumn = from.kind === 'tableau' && idx === 0 && state.tableau[from.index].down.length === 0;
    if (!empty && !leadsColumn) empty = to;
  }
  return empty;
}

/** prochain coup vers une fondation (le plus petit rang d'abord), pour la fin automatique */
export function nextFoundationMove(state: SoliState): { from: PileRef; idx: number; to: PileRef } | null {
  const sources: Array<{ from: PileRef; idx: number; card: CardId | undefined }> = [
    { from: { kind: 'waste' }, idx: 0, card: topOf(state.waste) },
    ...state.tableau.map((col, i) => ({
      from: { kind: 'tableau', index: i } as PileRef,
      idx: col.up.length - 1,
      card: topOf(col.up),
    })),
  ];
  let best: { from: PileRef; idx: number; to: PileRef } | null = null;
  let bestRank = 99;
  for (const { from, idx, card } of sources) {
    if (!card || rankOf(card) >= bestRank) continue;
    for (let i = 0; i < 4; i += 1) {
      const to: PileRef = { kind: 'foundation', index: i };
      if (canMove(state, from, idx, to)) {
        best = { from, idx, to };
        bestRank = rankOf(card);
        break;
      }
    }
  }
  return best;
}

/** bonus de temps à la victoire (barème Windows) */
export function timeBonus(seconds: number): number {
  return seconds > 30 ? Math.round(700_000 / seconds) : 0;
}

// ---------------------------------------------------------------- journal

/**
 * Journal d'une partie, rejoué par le serveur pour valider un record : le
 * serveur ne croit pas le nombre de coups annoncé par la dalle, il le
 * recompte. Une entrée par coup :
 *   'D'               pioche (ou recyclage du talon)
 *   '<src>.<i>><dst>' déplacement : 'w' défausse, 'f0'..'f3' fondation,
 *                     't0'..'t6' colonne ; <i> = index dans la pile source
 *                     (utile pour une colonne, 0 sinon)
 * Exemple : 't3.2>t5' = la pile qui part de la 3e carte visible de la
 * colonne 3, posée sur la colonne 5.
 */
export type LogEntry = string;

function pileCode(p: PileRef): string {
  if (p.kind === 'waste') return 'w';
  if (p.kind === 'stock') return 's';
  return `${p.kind === 'foundation' ? 'f' : 't'}${p.index}`;
}

function parsePile(code: string): PileRef | null {
  if (code === 'w') return { kind: 'waste' };
  const m = /^([ft])([0-6])$/.exec(code);
  if (!m) return null;
  const index = Number(m[2]);
  if (m[1] === 'f') return index < 4 ? { kind: 'foundation', index } : null;
  return { kind: 'tableau', index };
}

export function encodeMove(from: PileRef, idx: number, to: PileRef): LogEntry {
  return `${pileCode(from)}.${idx}>${pileCode(to)}`;
}

export const DRAW_ENTRY: LogEntry = 'D';

/** applique une entrée du journal ; null si elle est illisible ou illégale */
export function applyEntry(state: SoliState, entry: LogEntry): SoliState | null {
  if (entry === DRAW_ENTRY) return draw(state);
  const m = /^([wft][0-6]?)\.(\d{1,2})>([ft][0-6])$/.exec(entry);
  if (!m) return null;
  const from = parsePile(m[1]);
  const to = parsePile(m[3]);
  if (!from || !to) return null;
  return move(state, from, Number(m[2]), to);
}

/** rejoue une partie complète depuis sa graine ; null au premier coup invalide */
export function replay(seed: number, drawCount: DrawCount, log: readonly LogEntry[]): SoliState | null {
  let state = deal(seed, drawCount);
  for (const entry of log) {
    const next = applyEntry(state, entry);
    if (!next) return null;
    state = next;
  }
  return state;
}
