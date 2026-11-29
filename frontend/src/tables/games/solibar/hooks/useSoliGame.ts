/**
 * État de la partie : l'état courant et la pile des états précédents
 * (annulation). Les règles vivent dans lib/soliRules.ts ; ce hook ne fait que
 * les brancher sur un useReducer. Un coup refusé ne change pas la référence
 * d'état, donc ne provoque aucun rendu.
 */

import { useCallback, useReducer } from 'react';
import { deal, draw, move, type DrawCount, type PileRef, type SoliState } from '../lib/soliRules';

/** l'état fait quelques centaines d'octets : 300 coups d'historique, c'est rien */
const MAX_UNDO = 300;

interface GameState {
  cur: SoliState;
  past: SoliState[];
}

type Action =
  | { type: 'new'; seed: number; drawCount: DrawCount }
  | { type: 'draw' }
  | { type: 'move'; from: PileRef; idx: number; to: PileRef }
  | { type: 'undo' };

function push(gs: GameState, next: SoliState | null): GameState {
  if (!next) return gs;
  const past = gs.past.length >= MAX_UNDO ? gs.past.slice(1) : gs.past;
  return { cur: next, past: [...past, gs.cur] };
}

function reducer(gs: GameState, action: Action): GameState {
  switch (action.type) {
    case 'new':
      return { cur: deal(action.seed, action.drawCount), past: [] };
    case 'draw':
      return push(gs, draw(gs.cur));
    case 'move':
      return push(gs, move(gs.cur, action.from, action.idx, action.to));
    case 'undo': {
      // pas d'annulation après la victoire : le score est acquis
      if (gs.past.length === 0 || gs.cur.won) return gs;
      return { cur: gs.past[gs.past.length - 1], past: gs.past.slice(0, -1) };
    }
  }
}

export interface SoliGame {
  state: SoliState;
  canUndo: boolean;
  newGame: (seed: number, drawCount: DrawCount) => void;
  drawCard: () => void;
  moveCards: (from: PileRef, idx: number, to: PileRef) => void;
  undo: () => void;
}

export function useSoliGame(seed: number, drawCount: DrawCount): SoliGame {
  const [gs, dispatch] = useReducer(reducer, undefined, () => ({ cur: deal(seed, drawCount), past: [] }));
  const newGame = useCallback((s: number, d: DrawCount) => dispatch({ type: 'new', seed: s, drawCount: d }), []);
  const drawCard = useCallback(() => dispatch({ type: 'draw' }), []);
  const moveCards = useCallback(
    (from: PileRef, idx: number, to: PileRef) => dispatch({ type: 'move', from, idx, to }),
    [],
  );
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  return { state: gs.cur, canUndo: gs.past.length > 0 && !gs.cur.won, newGame, drawCard, moveCards, undo };
}
