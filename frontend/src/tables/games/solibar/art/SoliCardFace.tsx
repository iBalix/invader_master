/**
 * Faces et dos des cartes de Soli Bar, dans la DA du bar : violets profonds,
 * rouge framboise, touches pixel (index en Press Start 2P, figures et logo en
 * pixel art), sans néon.
 *
 * Figures « du comptoir » en pixel art : Valet = pinte, Dame = cocktail,
 * Roi = couronne. Enseignes vectorielles (les mêmes tracés que le blackjack).
 *
 * Le DOS n'est pas un composant SVG : c'est une image de fond (data URI)
 * calculée UNE fois pour tout le jeu (BACK_CSS). 52 dos = 52 <div> sans
 * enfant, au lieu de 52 SVG de centaines de rectangles : le tapis reste
 * léger pour les mini-PC des tables.
 *
 * ViewBox 100 x 140 (ratio 1:1.4 de soliLayout).
 */

import { memo, type ReactNode } from 'react';
import { isRed, rankOf, suitOf, type CardId } from '../lib/soliRules';

export const CARD_COLORS = {
  face: '#FBF9FF',
  edge: '#2A1D55',
  red: '#D91E5B',
  black: '#1B1240',
  violet: '#1A1035',
  violetLine: '#2C1C5C',
  lavender: '#C9C3E8',
  magenta: '#FF2BD6',
  cyan: '#33E2FF',
} as const;

const PIXEL_FONT = "'Press Start 2P', 'Courier New', monospace";

/** enseignes dans un viewBox 24x24 */
const SUIT_PATHS: Record<string, ReactNode> = {
  h: <path d="M12 21 C7 16.4 2 12.8 2 8.4 A4.9 4.9 0 0 1 12 6.6 A4.9 4.9 0 0 1 22 8.4 C22 12.8 17 16.4 12 21 Z" />,
  d: <path d="M12 1.5 L20.5 12 L12 22.5 L3.5 12 Z" />,
  s: (
    <path d="M12 2 C16 7 22 10.6 22 15 A4.7 4.7 0 0 1 13.6 17.9 C13.9 19.9 14.6 21.3 16 22 L8 22 C9.4 21.3 10.1 19.9 10.4 17.9 A4.7 4.7 0 0 1 2 15 C2 10.6 8 7 12 2 Z" />
  ),
  c: (
    <>
      <circle cx="12" cy="7.6" r="4.6" />
      <circle cx="6.4" cy="14.2" r="4.6" />
      <circle cx="17.6" cy="14.2" r="4.6" />
      <path d="M10.4 15.5 C10.7 18.8 9.9 21 8.4 22 L15.6 22 C14.1 21 13.3 18.8 13.6 15.5 Z" />
    </>
  ),
};

function Suit({ suit, x, y, size, flip }: { suit: string; x: number; y: number; size: number; flip?: boolean }) {
  const t = `translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})${flip ? ' rotate(180 12 12)' : ''}`;
  return <g transform={t}>{SUIT_PATHS[suit]}</g>;
}

/** dispositions des symboles pour 2..10 ([x, y] dans le viewBox 100x140) */
const PIPS: Record<number, Array<[number, number]>> = {
  2: [[50, 42], [50, 98]],
  3: [[50, 40], [50, 70], [50, 100]],
  4: [[34, 42], [66, 42], [34, 98], [66, 98]],
  5: [[34, 42], [66, 42], [50, 70], [34, 98], [66, 98]],
  6: [[34, 42], [66, 42], [34, 70], [66, 70], [34, 98], [66, 98]],
  7: [[34, 42], [66, 42], [50, 56], [34, 70], [66, 70], [34, 98], [66, 98]],
  8: [[34, 42], [66, 42], [50, 56], [34, 70], [66, 70], [50, 84], [34, 98], [66, 98]],
  9: [[34, 40], [66, 40], [34, 60], [66, 60], [50, 70], [34, 80], [66, 80], [34, 100], [66, 100]],
  10: [[34, 40], [66, 40], [50, 50], [34, 60], [66, 60], [34, 80], [66, 80], [50, 90], [34, 100], [66, 100]],
};

/** figures du comptoir, en pixels ('#' = encre) */
const FIGURES: Record<number, string[]> = {
  // Valet : la pinte
  11: [
    '.######..',
    '#######..',
    '######.##',
    '######..#',
    '######..#',
    '######.##',
    '######...',
    '######...',
    '.#####...',
  ],
  // Dame : le cocktail
  12: [
    '#########',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
    '....#....',
    '....#....',
    '..#####..',
  ],
  // Roi : la couronne
  13: [
    '#...#...#',
    '##.###.##',
    '#########',
    '#.#.#.#.#',
    '#########',
    '.........',
    '#########',
  ],
};

const LABELS: Record<number, string> = { 1: 'A', 11: 'V', 12: 'D', 13: 'R' };

function Figure({ rank, ink }: { rank: number; ink: string }) {
  const rows = FIGURES[rank];
  const px = 4;
  const w = rows[0].length * px;
  const h = rows.length * px;
  const x0 = 50 - w / 2;
  const y0 = 70 - h / 2 - 4;
  return (
    <g fill={ink} shapeRendering="crispEdges">
      {rows.flatMap((row, y) =>
        [...row].map((c, x) => (c === '#' ? <rect key={`${x}-${y}`} x={x0 + x * px} y={y0 + y * px} width={px} height={px} /> : null)),
      )}
    </g>
  );
}

function Index({ label, suit }: { label: string; suit: string }) {
  // « 10 » tient dans la même largeur que les autres index (compressé)
  const wide = label.length > 1;
  return (
    <>
      <text
        x="8"
        y="23"
        fontSize="14"
        fontFamily={PIXEL_FONT}
        textLength={wide ? 22 : undefined}
        lengthAdjust={wide ? 'spacingAndGlyphs' : undefined}
      >
        {label}
      </text>
      <Suit suit={suit} x={15} y={35} size={13} />
    </>
  );
}

function SoliCardFace({ card, width }: { card: CardId; width: number }) {
  const rank = rankOf(card);
  const suit = suitOf(card);
  const ink = isRed(card) ? CARD_COLORS.red : CARD_COLORS.black;
  const label = LABELS[rank] ?? String(rank);
  const pips = PIPS[rank];
  const figure = rank > 10;
  return (
    <svg width={width} height={width * 1.4} viewBox="0 0 100 140" aria-hidden style={{ display: 'block' }}>
      <rect x="1.5" y="1.5" width="97" height="137" rx="9" fill={CARD_COLORS.face} stroke={CARD_COLORS.edge} strokeWidth="3" />
      <g fill={ink}>
        <Index label={label} suit={suit} />
        <g transform="rotate(180 50 70)">
          <Index label={label} suit={suit} />
        </g>
        {rank === 1 && <Suit suit={suit} x={50} y={70} size={46} />}
        {pips?.map(([x, y], i) => <Suit key={i} suit={suit} x={x} y={y} size={17} flip={y > 70} />)}
      </g>
      {figure && (
        <>
          <rect x="24" y="34" width="52" height="72" rx="5" fill={ink} fillOpacity="0.07" stroke={ink} strokeWidth="2" />
          <Figure rank={rank} ink={ink} />
          <g fill={ink}>
            <Suit suit={suit} x={50} y={96} size={12} />
          </g>
        </>
      )}
    </svg>
  );
}

export default memo(SoliCardFace);

// ---------------------------------------------------------------- dos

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

function backSvg(): string {
  const c = CARD_COLORS;
  const px = 5;
  const x0 = 50 - (11 * px) / 2;
  const y0 = 50;
  const inv = INVADER.flatMap((row, y) =>
    [...row].map((p, x) => (p === '#' ? `<rect x="${x0 + x * px}" y="${y0 + y * px}" width="${px}" height="${px}"/>` : '')),
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" shape-rendering="crispEdges">
<defs><pattern id="g" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${c.violet}"/><rect width="4" height="4" fill="${c.violetLine}"/><rect x="4" y="4" width="4" height="4" fill="${c.violetLine}"/></pattern></defs>
<rect x="1.5" y="1.5" width="97" height="137" rx="9" fill="url(#g)" stroke="${c.edge}" stroke-width="3" shape-rendering="auto"/>
<rect x="9" y="9" width="82" height="122" rx="5" fill="none" stroke="${c.lavender}" stroke-opacity="0.55" stroke-width="2" shape-rendering="auto"/>
<rect x="20" y="40" width="60" height="62" rx="4" fill="${c.violet}" stroke="${c.magenta}" stroke-width="2.5" shape-rendering="auto"/>
<g fill="${c.magenta}">${inv}</g>
<text x="50" y="96" text-anchor="middle" font-size="7" font-family="monospace" font-weight="700" fill="${c.lavender}" letter-spacing="2">BAR</text>
<g fill="${c.cyan}"><rect x="14" y="14" width="4" height="4"/><rect x="82" y="14" width="4" height="4"/><rect x="14" y="122" width="4" height="4"/><rect x="82" y="122" width="4" height="4"/></g>
</svg>`;
}

/** dos des cartes en image de fond, partagée par les 52 cartes */
export const BACK_CSS = `url("data:image/svg+xml,${encodeURIComponent(backSvg())}") center / 100% 100% no-repeat`;
