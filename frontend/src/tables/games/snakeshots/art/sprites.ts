/**
 * Icônes des consommables, en SVG 32×32 à traits nets (même esprit que les
 * icônes de Bar Mined) : une seule source pour le canevas de jeu et pour le
 * DOM (lobby, bandeau, panneaux).
 *
 *   - VERRE : une pinte de bière mousseuse (le « fruit » du Snake classique) ;
 *   - CITRON : une rondelle de citron (bonus de passage, raccourcit) ;
 *   - SHOT : un shot magenta étincelant (bonus de passage, happy hour ×2).
 *
 * Le canevas ne rastérise chaque icône qu'une fois par taille de case
 * (SnakeRunner.buildSprites) : rien n'est redessiné en vectoriel par frame.
 */

import { GLASS, LEMON, SHOT } from '../lib/snakeEngine';

const GLASS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<path d="M8 7 H22 L21 29 H9 Z" fill="#FFB627" stroke="#E8F4FF" stroke-width="2" stroke-linejoin="round"/>
<path d="M22 11 H25 Q27.5 11 27.5 14 V19 Q27.5 22 25 22 H21.6" fill="none" stroke="#E8F4FF" stroke-width="2"/>
<path d="M7 8 Q7 3.5 11 4.5 Q13 2 16 3.5 Q19.5 2 21 5 Q24 5 23 8.5 Q22 10.5 19.5 9.5 Q16 11.5 12.5 9.5 Q8.5 11 7 8 Z" fill="#FFFFFF"/>
<rect x="11" y="13" width="2" height="12" fill="#FFFFFF" fill-opacity="0.55"/>
<rect x="16" y="17" width="1.6" height="1.6" fill="#FFE9A8"/><rect x="18" y="22" width="1.6" height="1.6" fill="#FFE9A8"/>
</svg>`;

const LEMON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<circle cx="16" cy="16" r="13" fill="#FFE955" stroke="#C9B400" stroke-width="1.5"/>
<circle cx="16" cy="16" r="10.2" fill="#FFF7B0"/>
<g fill="#FFE955" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round">
<path d="M16 16 L16 7.2 A8.8 8.8 0 0 1 23.6 11.6 Z"/>
<path d="M16 16 L23.6 11.6 A8.8 8.8 0 0 1 23.6 20.4 Z"/>
<path d="M16 16 L23.6 20.4 A8.8 8.8 0 0 1 16 24.8 Z"/>
<path d="M16 16 L16 24.8 A8.8 8.8 0 0 1 8.4 20.4 Z"/>
<path d="M16 16 L8.4 20.4 A8.8 8.8 0 0 1 8.4 11.6 Z"/>
<path d="M16 16 L8.4 11.6 A8.8 8.8 0 0 1 16 7.2 Z"/>
</g>
<circle cx="16" cy="16" r="1.6" fill="#FFFFFF"/>
</svg>`;

const SHOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<path d="M8 11 H24 L22 29 H10 Z" fill="#E8F4FF" fill-opacity="0.18" stroke="#E8F4FF" stroke-width="2" stroke-linejoin="round"/>
<path d="M9.5 16 H22.5 L21.2 27.5 H10.8 Z" fill="#FF2BD6"/>
<rect x="12" y="17" width="2" height="8" fill="#FFFFFF" fill-opacity="0.6"/>
<path d="M24 1.5 L25.3 5.2 L29 6.5 L25.3 7.8 L24 11.5 L22.7 7.8 L19 6.5 L22.7 5.2 Z" fill="#FFE955"/>
<rect x="5" y="4" width="2.2" height="2.2" fill="#33E2FF"/><rect x="16" y="3" width="1.6" height="1.6" fill="#FFFFFF"/>
</svg>`;

const SOURCES: Record<number, string> = { [GLASS]: GLASS_SVG, [LEMON]: LEMON_SVG, [SHOT]: SHOT_SVG };

const urls: Record<number, string> = {};
for (const kind of [GLASS, LEMON, SHOT]) {
  urls[kind] = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SOURCES[kind])}`;
}

/** URL data: de l'icône (balise <img> ou Image() du canevas) */
export function spriteUrl(kind: number): string {
  return urls[kind];
}
