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
 *
 * Ouverture progressive : quand un coup découvre une zone, les cases
 * apparaissent en vague à partir de la case touchée, dans l'ordre de la
 * cascade (parcours en largeur dans la zone ouverte). C'est une animation
 * CSS ponctuelle, décalée par case (animation-delay) : aucune boucle JS, et
 * la vague entière dure au plus REVEAL_WAVE_MS quelle que soit la zone. En
 * défaite, les shots se dévoilent de la même façon autour du shot avalé.
 * Mode réduit (.bm-reduced) : pas d'animation.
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
/** durée maximale de la vague d'ouverture, hors durée d'animation d'une case */
const REVEAL_WAVE_MS = 700;
/** écart entre deux anneaux de la vague : lent sur une petite zone, resserré sur une grande */
const REVEAL_STEP_MIN_MS = 14;
const REVEAL_STEP_MAX_MS = 70;

/** une case vient d'être découverte : elle passe d'un code « caché » à un code « ouvert » */
function isCovered(v: number): boolean {
  return v === VIEW_HIDDEN || v === VIEW_FLAG;
}

/**
 * Décalage d'apparition (ms) de chaque case découverte par ce coup, -1 pour
 * les autres. Distance = nombre de pas depuis la case d'origine en restant
 * dans la zone qui vient de s'ouvrir (la vague suit la forme de la cascade) ;
 * une case non atteinte ainsi (accord sur plusieurs voisines) prend sa
 * distance en ligne droite.
 */
function revealDelays(cols: number, prev: Uint8Array, next: Uint8Array, origin: number): Int16Array {
  const n = next.length;
  const delays = new Int16Array(n).fill(-1);
  const fresh = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i += 1) {
    if (isCovered(prev[i]) && !isCovered(next[i])) {
      fresh[i] = 1;
      count += 1;
    }
  }
  if (count === 0) return delays;
  const dist = new Int16Array(n).fill(-1);
  const rows = n / cols;
  if (origin >= 0 && origin < n && fresh[origin]) {
    const queue = new Int32Array(count);
    let head = 0;
    let tail = 0;
    dist[origin] = 0;
    queue[tail++] = origin;
    while (head < tail) {
      const i = queue[head++];
      const x = i % cols;
      const y = (i - x) / cols;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const j = ny * cols + nx;
          if (fresh[j] && dist[j] < 0) {
            dist[j] = dist[i] + 1;
            queue[tail++] = j;
          }
        }
      }
    }
  }
  const ox = origin >= 0 ? origin % cols : 0;
  const oy = origin >= 0 ? Math.floor(origin / cols) : 0;
  let maxDist = 0;
  for (let i = 0; i < n; i += 1) {
    if (!fresh[i]) continue;
    if (dist[i] < 0) {
      const x = i % cols;
      dist[i] = Math.max(Math.abs(x - ox), Math.abs((i - x) / cols - oy));
    }
    if (dist[i] > maxDist) maxDist = dist[i];
  }
  const step = maxDist === 0
    ? 0
    : Math.max(REVEAL_STEP_MIN_MS, Math.min(REVEAL_STEP_MAX_MS, Math.floor(REVEAL_WAVE_MS / maxDist)));
  for (let i = 0; i < n; i += 1) if (fresh[i]) delays[i] = dist[i] * step;
  return delays;
}

const Cell = memo(function Cell({ i, v, d }: { i: number; v: number; /** décalage d'apparition (ms), -1 = pas d'animation */ d: number }) {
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
  if (d < 0) {
    return (
      <div className={cls} data-i={i}>
        {content}
      </div>
    );
  }
  return (
    <div className={`${cls} bm-reveal`} data-i={i} style={{ ['--bm-d' as string]: `${d}ms` }}>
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
  /** dernière case touchée : point de départ de la vague d'ouverture */
  const lastTouched = useRef(-1);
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

  const tap = (i: number) => {
    lastTouched.current = i;
    if (flagMode) onFlag(i);
    else onDig(i);
  };
  const hold = (i: number) => {
    lastTouched.current = i;
    if (flagMode) onDig(i);
    else onFlag(i);
  };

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

  // codes d'affichage + décalages de la vague, calculés une fois par plateau
  // (mémoïsés sur l'objet plateau : un rendu sans coup ne relance rien, et le
  // double appel du mode strict de React retombe sur le même résultat)
  const view = useRef<{ board: Board | null; codes: Uint8Array; delays: Int16Array }>({
    board: null,
    codes: new Uint8Array(0),
    delays: new Int16Array(0),
  });
  if (view.current.board !== board) {
    const n = cols * rows;
    const codes = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) codes[i] = viewCode(board, i);
    const prev = view.current.codes;
    const origin = board.status === 'lost' ? board.exploded : lastTouched.current;
    const delays = prev.length === n ? revealDelays(cols, prev, codes, origin) : new Int16Array(n).fill(-1);
    view.current = { board, codes, delays };
  }
  const { codes, delays } = view.current;

  const cells: ReactNode[] = new Array(cols * rows);
  for (let i = 0; i < cols * rows; i += 1) {
    cells[i] = <Cell key={i} i={i} v={codes[i]} d={delays[i]} />;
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
