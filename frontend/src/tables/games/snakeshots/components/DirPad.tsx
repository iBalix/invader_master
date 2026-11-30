/**
 * Croix directionnelle tactile, sur le modèle du pavé de Bar Invaders
 * (barinvaders/components/TouchControls.tsx) : grosses touches néon, flèches
 * en pixels, appui pris au POINTERDOWN, doigt capturé.
 *
 * C'est le SECTEUR sous le doigt (quart haut / bas / gauche / droite autour du
 * centre de la croix) qui décide de la direction, pas la touche exacte : on
 * joue sans regarder ses mains, et on peut faire glisser le doigt d'une
 * flèche à l'autre sans le relever (chaque changement de secteur = un virage).
 * Le petit rond central est une zone morte.
 *
 * Multi-doigts : chaque doigt est suivi par son pointerId ; la touche allumée
 * est celle du dernier doigt posé.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { DOWN, LEFT, RIGHT, UP, type Dir } from '../lib/snakeEngine';

/** rayon de la zone morte au centre (px CSS) */
const DEAD_ZONE = 34;

function Arrow({ dir }: { dir: Dir }) {
  // flèche en pixels, pointe à gauche (même dessin que Bar Invaders), tournée selon le sens
  const rows = ['...#....', '..##....', '.#######', '########', '########', '.#######', '..##....', '...#....'];
  const angle = dir === LEFT ? 0 : dir === UP ? 90 : dir === RIGHT ? 180 : 270;
  return (
    <svg viewBox="0 0 8 8" width={78} height={78} style={{ transform: `rotate(${angle}deg)` }} shapeRendering="crispEdges">
      {rows.map((row, y) =>
        row.split('').map((c, x) => (c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" /> : null)),
      )}
    </svg>
  );
}

interface Props {
  color: string;
  onDir: (d: Dir) => void;
  disabled?: boolean;
}

export default function DirPad({ color, onDir, disabled = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Dir | -1>());
  const [lit, setLit] = useState<Dir | -1>(-1);

  const sectorOf = (e: ReactPointerEvent): Dir | -1 => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return -1;
    // coordonnées ramenées à la taille de mise en page (dalle mise à l'échelle)
    const k = ref.current && ref.current.offsetWidth ? rect.width / ref.current.offsetWidth : 1;
    const dx = (e.clientX - (rect.left + rect.width / 2)) / k;
    const dy = (e.clientY - (rect.top + rect.height / 2)) / k;
    if (dx * dx + dy * dy < DEAD_ZONE * DEAD_ZONE) return -1;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP;
  };

  const press = (e: ReactPointerEvent) => {
    if (disabled) return;
    e.preventDefault();
    ref.current?.setPointerCapture(e.pointerId);
    const d = sectorOf(e);
    pointers.current.set(e.pointerId, d);
    setLit(d);
    if (d !== -1) onDir(d);
  };

  const move = (e: ReactPointerEvent) => {
    const current = pointers.current.get(e.pointerId);
    if (current === undefined) return;
    const d = sectorOf(e);
    if (d === current || d === -1) return;
    pointers.current.set(e.pointerId, d);
    setLit(d);
    onDir(d);
  };

  const release = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    let last: Dir | -1 = -1;
    for (const d of pointers.current.values()) last = d;
    setLit(last);
  };

  const key = (dir: Dir, area: string) => {
    const on = lit === dir;
    return (
      <div
        data-down={on}
        className="ss-key flex items-center justify-center rounded-[26px] border-[3px]"
        style={{
          gridArea: area,
          color: on ? '#04020a' : color,
          borderColor: color,
          background: on ? color : 'rgba(10,6,22,0.85)',
          boxShadow: on ? `0 0 34px ${color}` : `0 0 14px ${color}55, inset 0 0 18px ${color}22`,
          opacity: disabled ? 0.35 : 1,
        }}
      >
        <Arrow dir={dir} />
      </div>
    );
  };

  return (
    <div
      ref={ref}
      className="ss-pad grid h-[420px] w-[420px] gap-3"
      style={{ gridTemplateAreas: '". u ." "l c r" ". d ."', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(3, 1fr)' }}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {key(UP, 'u')}
      {key(LEFT, 'l')}
      <div className="flex items-center justify-center" style={{ gridArea: 'c' }}>
        <div className="h-12 w-12 rounded-full border-2" style={{ borderColor: `${color}66`, background: 'rgba(10,6,22,0.85)' }} />
      </div>
      {key(RIGHT, 'r')}
      {key(DOWN, 'd')}
    </div>
  );
}
