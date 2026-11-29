/**
 * Géométrie du tapis : taille des cartes, position de chaque pile et de
 * chaque carte, zones de dépôt. Calculée une fois par taille d'écran (et
 * recalculée seulement au redimensionnement) : aucune mesure DOM par carte.
 *
 * La taille des cartes suit la place disponible, en largeur (7 colonnes) ET
 * en hauteur (la rangée du haut + une colonne bien garnie). Ça tient donc sur
 * les dalles 1920x1080 des tables comme sur un écran 4:3 de borne ou
 * d'émulateur. Une colonne trop longue pour l'écran se resserre d'elle-même.
 */

import type { CardId, Column, PileRef, SoliState } from './soliRules';

export const CARD_RATIO = 1.4; // celui de CardGlyph (viewBox 100 x 140)

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  w: number;
  h: number;
}

export interface SoliLayout {
  width: number;
  height: number;
  cardW: number;
  cardH: number;
  gap: number;
  stock: Point;
  waste: Point;
  foundations: Point[];
  tableau: Point[];
  /** décalage horizontal de l'éventail de la défausse (pioche 3) */
  wasteFan: number;
  /** bas utilisable des colonnes */
  bottom: number;
}

export function computeLayout(width: number, height: number): SoliLayout {
  const GAP = 0.18;
  // largeur : 7 cartes + 6 intervalles + marges ; hauteur : rangée du haut,
  // un intervalle, puis une colonne d'une carte et d'environ 9 recouvrements
  const byWidth = (width * 0.96) / (7 + 6 * GAP + 2 * GAP);
  const byHeight = height / (CARD_RATIO * 2 + GAP + 9 * 0.27 * CARD_RATIO * 0.62);
  const cardW = Math.max(40, Math.floor(Math.min(byWidth, byHeight)));
  const cardH = Math.round(cardW * CARD_RATIO);
  const gap = Math.round(cardW * GAP);
  const boardW = 7 * cardW + 6 * gap;
  const left = Math.round((width - boardW) / 2);
  const top = Math.round(gap * 0.6);
  const colX = (i: number) => left + i * (cardW + gap);
  const rowY = top + cardH + gap;
  return {
    width,
    height,
    cardW,
    cardH,
    gap,
    stock: { x: colX(0), y: top },
    waste: { x: colX(1), y: top },
    foundations: [3, 4, 5, 6].map((i) => ({ x: colX(i), y: top })),
    tableau: Array.from({ length: 7 }, (_, i) => ({ x: colX(i), y: rowY })),
    wasteFan: Math.round(cardW * 0.3),
    bottom: height - Math.round(gap * 0.5),
  };
}

/** pas vertical entre deux cartes d'une colonne (cachées / visibles), resserré si besoin */
export function columnSteps(layout: SoliLayout, col: Column): { down: number; up: number } {
  let down = layout.cardH * 0.11;
  let up = layout.cardH * 0.27;
  const span = down * col.down.length + up * Math.max(0, col.up.length - 1);
  const avail = layout.bottom - layout.tableau[0].y - layout.cardH;
  if (span > avail && span > 0) {
    const k = Math.max(0.2, avail / span);
    down *= k;
    up *= k;
  }
  return { down: Math.round(down * 10) / 10, up: Math.round(up * 10) / 10 };
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  faceUp: boolean;
  pile: PileRef;
  /** index dans la pile (dans `up` pour une colonne, -1 pour une carte cachée) */
  idx: number;
}

/** position de chacune des 52 cartes pour un état donné */
export function placeCards(state: SoliState, layout: SoliLayout): Map<CardId, Placement> {
  const out = new Map<CardId, Placement>();
  state.stock.forEach((card, i) => {
    out.set(card, { ...layout.stock, z: 1 + i, faceUp: false, pile: { kind: 'stock' }, idx: i });
  });
  const fanFrom = state.drawCount === 3 ? Math.max(0, state.waste.length - 3) : state.waste.length;
  state.waste.forEach((card, i) => {
    const fan = i >= fanFrom ? (i - fanFrom) * layout.wasteFan : 0;
    out.set(card, {
      x: layout.waste.x + fan,
      y: layout.waste.y,
      z: 1 + i,
      faceUp: true,
      pile: { kind: 'waste' },
      idx: i,
    });
  });
  state.foundations.forEach((pile, f) => {
    pile.forEach((card, i) => {
      out.set(card, { ...layout.foundations[f], z: 1 + i, faceUp: true, pile: { kind: 'foundation', index: f }, idx: i });
    });
  });
  state.tableau.forEach((col, c) => {
    const steps = columnSteps(layout, col);
    const { x, y } = layout.tableau[c];
    col.down.forEach((card, i) => {
      out.set(card, { x, y: y + i * steps.down, z: 1 + i, faceUp: false, pile: { kind: 'tableau', index: c }, idx: -1 });
    });
    const upY = y + col.down.length * steps.down;
    col.up.forEach((card, i) => {
      out.set(card, {
        x,
        y: upY + i * steps.up,
        z: 1 + col.down.length + i,
        faceUp: true,
        pile: { kind: 'tableau', index: c },
        idx: i,
      });
    });
  });
  return out;
}

/** zone de dépôt d'une pile : la carte du dessus, et toute la hauteur pour une colonne */
export function dropZones(layout: SoliLayout): Array<{ pile: PileRef; rect: Rect }> {
  const { cardW: w, cardH: h } = layout;
  return [
    ...layout.foundations.map((p, index) => ({ pile: { kind: 'foundation', index } as PileRef, rect: { ...p, w, h } })),
    ...layout.tableau.map((p, index) => ({
      pile: { kind: 'tableau', index } as PileRef,
      rect: { x: p.x, y: p.y, w, h: layout.bottom - p.y },
    })),
  ];
}

/** surface commune de deux rectangles (0 si disjoints) */
export function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
