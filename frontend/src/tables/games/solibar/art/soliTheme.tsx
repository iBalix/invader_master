/**
 * Thème de Soli Bar : pixel art du comptoir, sans néon. Même contrat que les
 * thèmes du blackjack (BjTheme), ce qui permet de réutiliser CardGlyph tel
 * quel : faces crème, coins carrés, rendu crispEdges, police Press Start 2P.
 *
 * Le dos porte le logo du bar : un Invader en pixel art, ambre, au-dessus du
 * mot BAR, dans un médaillon sur un fond bordeaux à damier encadré de crème.
 */

import type { BjTheme } from '../../blackjack/themes/types';
import { pixelTheme } from '../../blackjack/themes/pixel';

/** l'Invader, 11 x 8 pixels ('#' = allumé) */
const INVADER = [
  '..#.....#..',
  '...#...#...',
  '..#######..',
  '.##.###.##.',
  '###########',
  '#.#######.#',
  '#.#.....#.#',
  '...##.##...',
];

const PX = 5; // taille d'un pixel de l'Invader dans le viewBox 100 x 140
const INV_X = 50 - (11 * PX) / 2;
const INV_Y = 46;

export const SOLI_COLORS = {
  felt: '#1D4A33',
  feltDark: '#173D2A',
  ink: '#F2EFDF',
  amber: '#FFC94D',
  red: '#E33B4E',
  burgundy: '#7A1F30',
  burgundyDark: '#5A1624',
  night: '#141026',
} as const;

function renderBack() {
  const c = SOLI_COLORS;
  return (
    <g shapeRendering="crispEdges">
      {/* fond bordeaux à damier serré */}
      <rect x="7" y="7" width="86" height="126" fill={c.burgundy} />
      {Array.from({ length: 21 }, (_, r) =>
        Array.from({ length: 14 }, (_, k) =>
          (r + k) % 2 === 0 ? (
            <rect key={`${r}-${k}`} x={8 + k * 6} y={8 + r * 6} width="6" height="6" fill={c.burgundyDark} />
          ) : null,
        ),
      )}
      {/* cadre intérieur crème */}
      <rect x="12" y="12" width="76" height="116" fill="none" stroke={c.ink} strokeWidth="3" />
      {/* médaillon de l'Invader */}
      <rect x="20" y="38" width="60" height="68" fill={c.night} stroke={c.amber} strokeWidth="3" />
      {INVADER.flatMap((row, y) =>
        [...row].map((px, x) =>
          px === '#' ? (
            <rect key={`i${x}-${y}`} x={INV_X + x * PX} y={INV_Y + y * PX} width={PX} height={PX} fill={c.amber} />
          ) : null,
        ),
      )}
      <text
        x="50"
        y="100"
        textAnchor="middle"
        fontSize="7.5"
        fill={c.ink}
        fontFamily="'Press Start 2P', 'Courier New', monospace"
      >
        BAR
      </text>
      {/* coins */}
      {[
        [16, 16],
        [78, 16],
        [16, 118],
        [78, 118],
      ].map(([x, y]) => (
        <rect key={`c${x}-${y}`} x={x} y={y} width="6" height="6" fill={c.amber} />
      ))}
    </g>
  );
}

export const soliTheme: BjTheme = {
  ...pixelTheme,
  id: 'solibar',
  cardFace: '#F2EFDF',
  cardBorder: '#23233A',
  cardRed: '#D7263D',
  cardBlack: '#23233A',
  cardGlow: undefined,
  pixel: true,
  renderBack,
};
