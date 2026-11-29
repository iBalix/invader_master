/**
 * État de la partie, branché sur un useReducer. Les règles vivent dans
 * lib/soliRules.ts. Pas d'annulation (choix du bar : un coup joué est joué).
 * Un coup refusé ne change pas la référence d'état, donc ne provoque aucun
 * rendu.
 */

import { useCallback, useReducer } from 'react';
import { deal, draw, move, type PileRef, type SoliState } from '../lib/soliRules';

/** pioche d'une seule carte à la fois (choix du bar) */
const DRAW_COUNT = 1;

type Action =
  | { type: 'new'; seed: number }
  | { type: 'draw' }
  | { type: 'move'; from: PileRef; idx: number; to: PileRef };

function reducer(state: SoliState, action: Action): SoliState {
  switch (action.type) {
    case 'new':
      return deal(action.seed, DRAW_COUNT);
    case 'draw':
      return draw(state) ?? state;
    case 'move':
      return move(state, action.from, action.idx, action.to) ?? state;
  }
}

export interface SoliGame {
  state: SoliState;
  newGame: (seed: number) => void;
  drawCard: () => void;
  moveCards: (from: PileRef, idx: number, to: PileRef) => void;
}

export function useSoliGame(seed: number): SoliGame {
  const [state, dispatch] = useReducer(reducer, seed, (s) => deal(s, DRAW_COUNT));
  const newGame = useCallback((s: number) => dispatch({ type: 'new', seed: s }), []);
  const drawCard = useCallback(() => dispatch({ type: 'draw' }), []);
  const moveCards = useCallback(
    (from: PileRef, idx: number, to: PileRef) => dispatch({ type: 'move', from, idx, to }),
    [],
  );
  return { state, newGame, drawCard, moveCards };
}
