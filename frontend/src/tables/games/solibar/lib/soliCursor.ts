/**
 * Curseur clavier / joystick : où il se trouve, comment il se déplace, quelle
 * pile il désigne et quel cadre lumineux dessiner autour.
 *
 * Deux rangées, comme sur le tapis :
 *   - en haut : talon (0), défausse (1), puis les 4 fondations (3 à 6) ;
 *     l'emplacement 2 est vide et sauté ;
 *   - en bas : les 7 colonnes ; `idx` désigne une carte visible de la
 *     colonne (on peut saisir une pile partielle), -1 une colonne vide.
 */

import type { PileRef, SoliState } from './soliRules';
import { columnSteps, type Rect, type SoliLayout } from './soliLayout';

export type Cursor = { zone: 'top'; slot: number } | { zone: 'tab'; col: number; idx: number };
export type Dir = 'up' | 'down' | 'left' | 'right';

const TOP_SLOTS = [0, 1, 3, 4, 5, 6];

export const START_CURSOR: Cursor = { zone: 'top', slot: 0 };

function lastUp(state: SoliState, col: number): number {
  return state.tableau[col].up.length - 1;
}

/** remet le curseur sur une carte qui existe encore après un coup */
export function clampCursor(state: SoliState, c: Cursor): Cursor {
  if (c.zone === 'top') return c;
  const last = lastUp(state, c.col);
  if (c.idx > last || c.idx < 0) return { ...c, idx: last };
  return c;
}

export function moveCursor(state: SoliState, c: Cursor, dir: Dir): Cursor {
  if (c.zone === 'top') {
    const at = TOP_SLOTS.indexOf(c.slot);
    if (dir === 'left') return { zone: 'top', slot: TOP_SLOTS[Math.max(0, at - 1)] };
    if (dir === 'right') return { zone: 'top', slot: TOP_SLOTS[Math.min(TOP_SLOTS.length - 1, at + 1)] };
    if (dir === 'down') return { zone: 'tab', col: c.slot, idx: lastUp(state, c.slot) };
    return c;
  }
  if (dir === 'left' || dir === 'right') {
    const col = Math.max(0, Math.min(6, c.col + (dir === 'left' ? -1 : 1)));
    return { zone: 'tab', col, idx: lastUp(state, col) };
  }
  if (dir === 'down') return { ...c, idx: Math.min(lastUp(state, c.col), c.idx + 1) };
  // vers le haut : carte visible précédente, puis la rangée du haut
  if (c.idx > 0) return { ...c, idx: c.idx - 1 };
  return { zone: 'top', slot: c.col === 2 ? 1 : c.col };
}

/** pile et index désignés par le curseur */
export function cursorTarget(c: Cursor): { pile: PileRef; idx: number } {
  if (c.zone === 'tab') return { pile: { kind: 'tableau', index: c.col }, idx: c.idx };
  if (c.slot === 0) return { pile: { kind: 'stock' }, idx: 0 };
  if (c.slot === 1) return { pile: { kind: 'waste' }, idx: 0 };
  return { pile: { kind: 'foundation', index: c.slot - 3 }, idx: 0 };
}

/** cadre du curseur : la carte visée et, dans une colonne, toute la pile qu'elle entraîne */
export function cursorRect(state: SoliState, layout: SoliLayout, c: Cursor): Rect {
  const { cardW: w, cardH: h } = layout;
  if (c.zone === 'top') {
    if (c.slot === 0) return { ...layout.stock, w, h };
    if (c.slot === 1) {
      const shown = state.drawCount === 3 ? Math.min(3, state.waste.length) : Math.min(1, state.waste.length);
      return { ...layout.waste, w: w + Math.max(0, shown - 1) * layout.wasteFan, h };
    }
    return { ...layout.foundations[c.slot - 3], w, h };
  }
  const col = state.tableau[c.col];
  const { x, y } = layout.tableau[c.col];
  if (c.idx < 0) return { x, y, w, h };
  const steps = columnSteps(layout, col);
  const top = y + col.down.length * steps.down + c.idx * steps.up;
  const bottom = y + col.down.length * steps.down + (col.up.length - 1) * steps.up + h;
  return { x, y: top, w, h: bottom - top };
}
