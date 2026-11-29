/**
 * État de la partie, branché sur un useReducer, avec le JOURNAL des coups
 * (soliRules.ts, LogEntry). Le journal part au serveur avec la demande de
 * record : le serveur rejoue la partie depuis sa graine et recompte les coups
 * lui-même. Il est tenu dans le réducteur, au même endroit que l'état, pour
 * qu'il ne puisse jamais diverger : seul un coup ACCEPTÉ par les règles y
 * entre.
 *
 * Pas d'annulation (choix du bar : un coup joué est joué). Un coup refusé ne
 * change pas la référence d'état, donc ne provoque aucun rendu.
 */

import { useCallback, useReducer } from 'react';
import {
  DRAW_ENTRY,
  HINT_ENTRY,
  chargeHint,
  deal,
  draw,
  encodeMove,
  move,
  type LogEntry,
  type PileRef,
  type SoliState,
} from '../lib/soliRules';

/** pioche d'une seule carte à la fois (choix du bar) */
const DRAW_COUNT = 1;

interface GameState {
  cur: SoliState;
  log: LogEntry[];
}

type Action =
  | { type: 'new'; seed: number }
  | { type: 'draw' }
  | { type: 'hint' }
  | { type: 'move'; from: PileRef; idx: number; to: PileRef };

function reducer(gs: GameState, action: Action): GameState {
  switch (action.type) {
    case 'new':
      return { cur: deal(action.seed, DRAW_COUNT), log: [] };
    case 'draw': {
      const next = draw(gs.cur);
      return next ? { cur: next, log: [...gs.log, DRAW_ENTRY] } : gs;
    }
    case 'hint': {
      // la pénalité passe par le journal : le serveur la recompte au rejeu
      const next = chargeHint(gs.cur);
      return next ? { cur: next, log: [...gs.log, HINT_ENTRY] } : gs;
    }
    case 'move': {
      const next = move(gs.cur, action.from, action.idx, action.to);
      return next ? { cur: next, log: [...gs.log, encodeMove(action.from, action.idx, action.to)] } : gs;
    }
  }
}

export interface SoliGame {
  state: SoliState;
  /** coups acceptés depuis la donne, dans l'ordre */
  log: readonly LogEntry[];
  newGame: (seed: number) => void;
  drawCard: () => void;
  /** indice demandé : +HINT_COST coups au compteur */
  chargeHint: () => void;
  moveCards: (from: PileRef, idx: number, to: PileRef) => void;
}

export function useSoliGame(seed: number): SoliGame {
  const [gs, dispatch] = useReducer(reducer, seed, (s) => ({ cur: deal(s, DRAW_COUNT), log: [] }));
  const newGame = useCallback((s: number) => dispatch({ type: 'new', seed: s }), []);
  const drawCard = useCallback(() => dispatch({ type: 'draw' }), []);
  const chargeHintCb = useCallback(() => dispatch({ type: 'hint' }), []);
  const moveCards = useCallback(
    (from: PileRef, idx: number, to: PileRef) => dispatch({ type: 'move', from, idx, to }),
    [],
  );
  return { state: gs.cur, log: gs.log, newGame, drawCard, chargeHint: chargeHintCb, moveCards };
}
