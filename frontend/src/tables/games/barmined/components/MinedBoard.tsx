/**
 * Grille de Bar Mined, en DOM (pas de canvas) : rendu purement événementiel,
 * rien ne bouge tant que personne ne joue.
 *
 *   - une case = un <div> mémoïsé qui ne reçoit que son code d'affichage
 *     (cf. viewCode) : un coup ne redessine que les cases qui changent ;
 *   - UN seul jeu d'écouteurs pointeur sur la grille (délégation), pas un par
 *     case ;
 *   - taille de case recalculée par ResizeObserver (au montage et au
 *     redimensionnement seulement) pour remplir l'espace en 16:9 comme en 4:3.
 *
 * Tactile uniquement (décision du 29/11/2026) : toucher = creuser, appui long
 * (380 ms) = drapeau ; en mode drapeau (bouton du bandeau), les deux gestes
 * sont inversés. Toucher un chiffre déjà ouvert fait un « accord » (cf.
 * minedEngine). Pas de clavier ni de manette. Une souris (poste de dev) fait
 * les mêmes gestes avec le bouton gauche, sans clic droit.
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
} from '../lib/minedEngine';
import { FlagIcon, ShotIcon } from './MinedIcons';

const LONG_PRESS_MS = 380;
const MOVE_TOLERANCE_PX = 14;
const MAX_CELL_PX = 110;

const Cell = memo(function Cell({ i, v }: { i: number; v: number }) {
  let cls = 'bm-cell';
  let content: ReactNode = null;
  if (v === VIEW_HIDDEN) {
    cls += ' bm-hidden';
  } else if (v === VIEW_FLAG) {
    cls += ' bm-hidden';
    content = <FlagIcon className="bm-icon" />;
  } else if (v === VIEW_WRONG_FLAG) {
    cls += ' bm-open bm-wrong';
    content = <FlagIcon className="bm-icon" />;
  } else if (v === VIEW_MINE) {
    cls += ' bm-open';
    content = <ShotIcon className="bm-icon" />;
  } else if (v === VIEW_EXPLODED) {
    cls += ' bm-open bm-exploded';
    content = <ShotIcon className="bm-icon" exploded />;
  } else {
    cls += ` bm-open bm-n${v}`;
    content = v > 0 ? v : null;
  }
  return (
    <div className={cls} data-i={i}>
      {content}
    </div>
  );
});

interface Props {
  board: Board;
  /** mode drapeau : toucher pose un drapeau, appui long creuse */
  flagMode: boolean;
  onDig: (i: number) => void;
  onFlag: (i: number) => void;
}

interface Press {
  pointerId: number;
  i: number;
  x: number;
  y: number;
  timer: number;
}

/**
 * Case visée par un pointeur. Un doigt qui tombe pile dans l'interstice entre
 * deux cases (2 à 4 px) touche la grille et non une case : on retrouve alors
 * la case la plus proche par le calcul, sinon le toucher serait perdu.
 */
function cellIndex(
  e: ReactPointerEvent<HTMLDivElement>,
  cols: number,
  rows: number,
  cellPx: number,
  gap: number,
): number {
  const el = (e.target as HTMLElement | null)?.closest?.('[data-i]') as HTMLElement | null;
  if (el) {
    const i = Number(el.dataset.i);
    return Number.isInteger(i) ? i : -1;
  }
  const grid = e.currentTarget;
  const rect = grid.getBoundingClientRect();
  const pad = grid.clientLeft + parseFloat(getComputedStyle(grid).paddingLeft || '0');
  const step = cellPx + gap;
  const x = Math.floor((e.clientX - rect.left - pad + gap / 2) / step);
  const y = Math.floor((e.clientY - rect.top - pad + gap / 2) / step);
  if (x < 0 || y < 0 || x >= cols || y >= rows) return -1;
  return y * cols + x;
}

export default function MinedBoard({ board, flagMode, onDig, onFlag }: Props) {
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

  // un appui long en cours ne doit jamais survivre au démontage
  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer);
  }, []);

  const tap = (i: number) => (flagMode ? onFlag(i) : onDig(i));
  const hold = (i: number) => (flagMode ? onDig(i) : onFlag(i));

  function cancelPress() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const i = cellIndex(e, cols, rows, cellPx, gap);
    if (i < 0) return;
    cancelPress();
    const timer = window.setTimeout(() => {
      press.current = null;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(25);
      hold(i);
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
    tap(p.i);
  }

  const cells: ReactNode[] = new Array(cols * rows);
  for (let i = 0; i < cols * rows; i += 1) {
    cells[i] = <Cell key={i} i={i} v={viewCode(board, i)} />;
  }

  return (
    <div ref={wrapRef} className="flex h-full w-full items-center justify-center">
      <div
        className={`bm-grid bm-frame ${board.status === 'lost' ? 'bm-shake' : ''}`}
        style={{
          gridTemplateColumns: `repeat(${cols}, ${cellPx}px)`,
          gridAutoRows: `${cellPx}px`,
          gap,
          ['--bm-cell' as string]: `${cellPx}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        // l'appui long déclenche le menu contextuel sur tactile : on le coupe
        onContextMenu={(e) => e.preventDefault()}
      >
        {cells}
      </div>
    </div>
  );
}
