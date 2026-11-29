/**
 * Grille de Shooter Sweeper, en DOM (pas de canvas) : rendu purement
 * événementiel, rien ne bouge tant que personne ne joue.
 *
 *   - une case = un <div> mémoïsé qui ne reçoit que son code d'affichage
 *     (cf. viewCode) et l'état du curseur : un coup ne redessine que les
 *     cases qui changent ;
 *   - UN seul jeu d'écouteurs pointeur sur la grille (délégation), pas un par
 *     case ;
 *   - taille de case recalculée par ResizeObserver (au montage et au
 *     redimensionnement seulement) pour remplir l'espace en 16:9 comme en 4:3.
 *
 * Pointeur :
 *   - souris : clic gauche = creuser, clic droit = drapeau ;
 *   - tactile / stylet : toucher = creuser, appui long (380 ms) = drapeau ;
 *   - en mode drapeau (bouton du bandeau), les deux gestes sont inversés.
 * Toucher un chiffre déjà ouvert fait un « accord » (cf. sweeperEngine).
 */

import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  VIEW_EXPLODED,
  VIEW_FLAG,
  VIEW_HIDDEN,
  VIEW_MINE,
  VIEW_WRONG_FLAG,
  viewCode,
  type Board,
} from '../lib/sweeperEngine';
import { FlagIcon, ShotIcon } from './SweeperIcons';

const LONG_PRESS_MS = 380;
const MOVE_TOLERANCE_PX = 14;
const MAX_CELL_PX = 110;

interface CellProps {
  i: number;
  v: number;
  focused: boolean;
}

const Cell = memo(function Cell({ i, v, focused }: CellProps) {
  let cls = 'ss-cell';
  let content: ReactNode = null;
  if (v === VIEW_HIDDEN) {
    cls += ' ss-hidden';
  } else if (v === VIEW_FLAG) {
    cls += ' ss-hidden';
    content = <FlagIcon className="ss-icon" />;
  } else if (v === VIEW_WRONG_FLAG) {
    cls += ' ss-open ss-wrong';
    content = <FlagIcon className="ss-icon" />;
  } else if (v === VIEW_MINE) {
    cls += ' ss-open';
    content = <ShotIcon className="ss-icon" />;
  } else if (v === VIEW_EXPLODED) {
    cls += ' ss-open ss-exploded';
    content = <ShotIcon className="ss-icon" exploded />;
  } else {
    cls += ` ss-open ss-n${v}`;
    content = v > 0 ? v : null;
  }
  if (focused) cls += ' ss-focus';
  return (
    <div className={cls} data-i={i}>
      {content}
    </div>
  );
});

interface Props {
  board: Board;
  cursor: number;
  showCursor: boolean;
  /** mode drapeau : toucher pose un drapeau, appui long creuse */
  flagMode: boolean;
  onPrimary: (i: number) => void;
  onSecondary: (i: number) => void;
  /** premier geste : déblocage de l'audio */
  onGesture?: () => void;
}

interface Press {
  pointerId: number;
  i: number;
  x: number;
  y: number;
  timer: number;
}

function cellIndex(target: EventTarget | null): number {
  const el = (target as HTMLElement | null)?.closest?.('[data-i]') as HTMLElement | null;
  if (!el) return -1;
  const i = Number(el.dataset.i);
  return Number.isInteger(i) ? i : -1;
}

export default function SweeperBoard({ board, cursor, showCursor, flagMode, onPrimary, onSecondary, onGesture }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const [cellPx, setCellPx] = useState(32);
  const { cols, rows } = board;
  const gap = cellPx >= 48 ? 4 : 2;

  // taille de case : la plus grande qui fait tenir toute la grille
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const compute = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      // cadre néon : 12 px de marge intérieure de chaque côté, + 4 px d'écart max entre cases
      const size = Math.floor(
        Math.min((w - 24 - 4 * (cols - 1)) / cols, (h - 24 - 4 * (rows - 1)) / rows, MAX_CELL_PX),
      );
      setCellPx(Math.max(16, size));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cols, rows]);

  // le relâchement d'un appui en cours ne doit jamais survivre au démontage
  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer);
  }, []);

  const primary = (i: number) => (flagMode ? onSecondary(i) : onPrimary(i));
  const secondary = (i: number) => (flagMode ? onPrimary(i) : onSecondary(i));

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    onGesture?.();
    const i = cellIndex(e.target);
    if (i < 0) return;
    if (e.pointerType === 'mouse') {
      if (e.button === 2) secondary(i);
      else if (e.button === 0) primary(i);
      return;
    }
    cancelPress();
    const timer = window.setTimeout(() => {
      press.current = null;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(25);
      secondary(i);
    }, LONG_PRESS_MS);
    press.current = { pointerId: e.pointerId, i, x: e.clientX, y: e.clientY, timer };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (Math.abs(e.clientX - p.x) > MOVE_TOLERANCE_PX || Math.abs(e.clientY - p.y) > MOVE_TOLERANCE_PX) cancelPress();
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    cancelPress();
    primary(p.i);
  }

  const cells: ReactNode[] = new Array(cols * rows);
  for (let i = 0; i < cols * rows; i += 1) {
    cells[i] = <Cell key={i} i={i} v={viewCode(board, i)} focused={showCursor && i === cursor} />;
  }

  return (
    <div ref={wrapRef} className="flex h-full w-full items-center justify-center">
      <div
        className={`ss-grid ss-frame ${board.status === 'lost' ? 'ss-shake' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cellPx}px)`,
          gridAutoRows: `${cellPx}px`,
          gap,
          ['--ss-cell' as string]: `${cellPx}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        onContextMenu={(e) => e.preventDefault()}
      >
        {cells}
      </div>
    </div>
  );
}
