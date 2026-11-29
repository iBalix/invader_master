/**
 * Le tapis : emplacements vides, 52 cartes, glisser-déposer (jeu tactile).
 *
 * Coût maîtrisé pour les mini-PC des tables :
 *   - la géométrie n'est recalculée qu'au redimensionnement (ResizeObserver) ;
 *   - pendant un glisser, on déplace directement les nœuds DOM saisis (un seul
 *     transform par image, via requestAnimationFrame), sans aucun rendu
 *     React ; React ne reprend la main qu'au lâcher, pour poser le coup ;
 *   - hors glisser et hors transitions CSS, rien ne tourne.
 *
 * Tactile / souris, aucun coup automatique : le joueur déplace lui-même.
 *   - glisser une carte (ou une pile) jusqu'à sa destination ;
 *   - ou toucher la carte (elle se soulève), puis toucher la destination :
 *     une carte, ou un emplacement vide (fondation, colonne).
 * Un appui sur le talon pioche (ou recycle la défausse quand il est vide).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import SoliCard, { MOVE_MS } from './SoliCard';
import { fullDeck, pickable, type Hint, type PileRef, type SoliState } from '../lib/soliRules';
import { computeLayout, dropZones, overlap, placeCards, type SoliLayout } from '../lib/soliLayout';
import { BACK_CSS } from '../art/SoliCardFace';

/**
 * Ordre de rendu FIXE des 52 cartes (celui du jeu neuf), indépendant des piles.
 * Si l'ordre des éléments suivait les piles, une carte qui change de pile
 * changerait de place dans la liste : React déplacerait son nœud DOM, et un
 * nœud déplacé perd sa transition CSS (la carte « téléporte »). L'empilement
 * à l'écran est porté par z-index, pas par l'ordre du DOM.
 */
const RENDER_ORDER = fullDeck();

/** image du dos, déclarée une fois sur le tapis et lue par les 52 cartes */
const BOARD_STYLE = { ['--soli-back' as string]: BACK_CSS };

export interface Held {
  pile: PileRef;
  idx: number;
}

interface Props {
  state: SoliState;
  /** change à chaque nouvelle donne : rejoue la distribution */
  dealKey: number;
  reduced: boolean;
  held: Held | null;
  /** indice affiché : carte(s) à jouer en jaune, destination en cyan */
  hint: Hint | null;
  /** appui bref sur une carte visible ; false = refusé (la carte tremble) */
  onTapCard: (pile: PileRef, idx: number) => boolean;
  /** appui sur un emplacement vide (fondation, colonne) */
  onTapSlot: (pile: PileRef) => void;
  onTapStock: () => void;
  /** carte(s) lâchée(s) sur une pile ; false = refusé (retour à la place d'origine) */
  onDrop: (from: PileRef, idx: number, to: PileRef) => boolean;
  /** premier geste du joueur (déblocage audio) */
  onPointer: () => void;
}

type DealPhase = 'stacked' | 'dealing' | 'idle';

const DEAL_STEP_MS = 34;
const DRAG_THRESHOLD_PX = 10;

interface DragState {
  pointerId: number;
  from: PileRef;
  idx: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  els: HTMLElement[];
  bases: Array<{ x: number; y: number }>;
  moved: boolean;
  raf: number;
}

/** ordre de distribution d'une carte de colonne (ligne par ligne, comme à la main) */
function dealOrder(col: number, row: number): number {
  return row * 7 - (row * (row - 1)) / 2 + (col - row);
}

function pileKey(p: PileRef): string {
  return p.kind === 'foundation' || p.kind === 'tableau' ? `${p.kind}${p.index}` : p.kind;
}

export default function SoliBoard({
  state,
  dealKey,
  reduced,
  held,
  hint,
  onTapCard,
  onTapStock,
  onTapSlot,
  onDrop,
  onPointer,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<SoliLayout | null>(null);
  const [phase, setPhase] = useState<DealPhase>(reduced ? 'idle' : 'stacked');
  const drag = useRef<DragState | null>(null);

  // ----- géométrie : uniquement quand la taille change
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width < 10 || height < 10) return;
      setLayout((prev) =>
        prev && prev.width === Math.round(width) && prev.height === Math.round(height)
          ? prev
          : computeLayout(Math.round(width), Math.round(height)),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ----- distribution : cartes empilées sur le talon, puis envoyées à leur place
  useLayoutEffect(() => {
    if (reduced) {
      setPhase('idle');
      return undefined;
    }
    setPhase('stacked');
    let r2 = 0;
    const r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => setPhase('dealing'));
    });
    const t = window.setTimeout(() => setPhase('idle'), dealOrder(6, 6) * DEAL_STEP_MS + MOVE_MS + 400);
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
      window.clearTimeout(t);
    };
  }, [dealKey, reduced]);

  const placements = useMemo(() => (layout ? placeCards(state, layout) : null), [state, layout]);

  const delays = useMemo(() => {
    const map = new Map<string, number>();
    if (phase !== 'dealing') return map;
    state.tableau.forEach((col, c) => {
      [...col.down, ...col.up].forEach((card, row) => map.set(card, dealOrder(c, row) * DEAL_STEP_MS));
    });
    return map;
  }, [phase, state.tableau]);

  const heldIds = useMemo(() => new Set(held ? pickable(state, held.pile, held.idx) : []), [held, state]);

  // indice : cartes à jouer, et carte (ou emplacement vide) de destination
  const hintMarks = useMemo(() => {
    const src = new Set<string>();
    let dstCard: string | null = null;
    let dstSlot: string | null = null;
    if (hint?.kind === 'draw') {
      const top = state.stock[state.stock.length - 1];
      if (top) src.add(top);
      else dstSlot = 'stock'; // talon vide : c'est le recyclage qu'on montre
    } else if (hint) {
      pickable(state, hint.from, hint.idx).forEach((id) => src.add(id));
      const pile = hint.to.kind === 'foundation' ? state.foundations[hint.to.index] : state.tableau[(hint.to as { index: number }).index].up;
      dstCard = pile[pile.length - 1] ?? null;
      if (!dstCard) dstSlot = `${hint.to.kind}${(hint.to as { index: number }).index}`;
    }
    return { src, dstCard, dstSlot };
  }, [hint, state]);

  // un glisser interrompu par un démontage ne laisse pas de rAF orphelin
  useEffect(() => () => {
    if (drag.current?.raf) cancelAnimationFrame(drag.current.raf);
  }, []);

  // ----- pointeur

  const shake = (el: HTMLElement | null) => {
    if (!el || reduced) return;
    el.dataset.shake = '1';
    window.setTimeout(() => delete el.dataset.shake, 360);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    onPointer();
    if (!placements || !layout || drag.current) return;
    const target = e.target as Element;
    if (target.closest('[data-slot="stock"]')) {
      onTapStock();
      return;
    }
    const cardEl = target.closest<HTMLElement>('[data-card]');
    if (!cardEl) {
      const slot = target.closest<HTMLElement>('[data-slot]')?.dataset.slot ?? '';
      const m = /^(foundation|tableau)(\d)$/.exec(slot);
      if (m) onTapSlot({ kind: m[1] as 'foundation' | 'tableau', index: Number(m[2]) });
      return;
    }
    const id = cardEl.dataset.card ?? '';
    const p = placements.get(id);
    if (!p) return;
    if (p.pile.kind === 'stock') {
      onTapStock();
      return;
    }
    if (!p.faceUp) return;
    // défausse et fondations : seule la carte du dessus se prend
    if (p.pile.kind === 'waste' && p.idx !== state.waste.length - 1) return;
    if (p.pile.kind === 'foundation' && p.idx !== state.foundations[p.pile.index].length - 1) return;
    const idx = p.pile.kind === 'tableau' ? p.idx : 0;
    const ids = pickable(state, p.pile, idx);
    const box = boxRef.current;
    if (!box || ids.length === 0) return;
    const els = ids
      .map((cid) => box.querySelector<HTMLElement>(`[data-card="${cid}"]`))
      .filter((el): el is HTMLElement => !!el);
    const bases = ids.map((cid) => {
      const q = placements.get(cid);
      return { x: q?.x ?? 0, y: q?.y ?? 0 };
    });
    box.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      from: p.pile,
      idx,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      els,
      bases,
      moved: false,
      raf: 0,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    d.dx = e.clientX - d.startX;
    d.dy = e.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(d.dx, d.dy) < DRAG_THRESHOLD_PX) return;
      d.moved = true;
      d.els.forEach((el) => {
        el.dataset.drag = '1';
      });
    }
    if (d.raf) return;
    d.raf = requestAnimationFrame(() => {
      d.raf = 0;
      d.els.forEach((el, i) => {
        el.style.transform = `translate3d(${d.bases[i].x + d.dx}px, ${d.bases[i].y + d.dy}px, 0)`;
      });
    });
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    boxRef.current?.releasePointerCapture?.(d.pointerId);

    if (!d.moved) {
      if (!cancelled && !onTapCard(d.from, d.idx)) shake(d.els[0] ?? null);
      return;
    }
    let ok = false;
    if (!cancelled && layout) {
      const rect = { x: d.bases[0].x + d.dx, y: d.bases[0].y + d.dy, w: layout.cardW, h: layout.cardH };
      let best: PileRef | null = null;
      let bestArea = 0;
      for (const zone of dropZones(layout)) {
        const area = overlap(rect, zone.rect);
        if (area > bestArea) {
          bestArea = area;
          best = zone.pile;
        }
      }
      if (best) ok = onDrop(d.from, d.idx, best);
    }
    d.els.forEach((el) => {
      delete el.dataset.drag;
      // refusé : retour animé à la place d'origine (la position React n'a pas changé)
      if (!ok) el.style.transform = el.dataset.pos ?? '';
    });
  };

  // ----- rendu

  const cards = [];
  if (layout && placements) {
    for (const id of RENDER_ORDER) {
      const p = placements.get(id);
      if (!p) continue;
      const stacked = phase === 'stacked';
      cards.push(
        <SoliCard
          key={id}
          id={id}
          x={stacked ? layout.stock.x : p.x}
          y={stacked ? layout.stock.y : p.y}
          z={stacked ? 1 : p.z}
          w={layout.cardW}
          faceUp={stacked ? false : p.faceUp}
          held={heldIds.has(id)}
          hint={hintMarks.src.has(id) ? 'src' : hintMarks.dstCard === id ? 'dst' : undefined}
          onFoundation={!stacked && p.pile.kind === 'foundation'}
          delay={delays.get(id) ?? 0}
        />,
      );
    }
  }

  const slotStyle = layout ? { width: layout.cardW, height: layout.cardH } : undefined;
  const recycle = state.stock.length === 0 && state.waste.length > 0;

  return (
    <div
      ref={boxRef}
      style={BOARD_STYLE}
      className={[
        'soli-board',
        reduced ? 'soli-reduced' : '',
        phase === 'stacked' ? 'soli-nomove' : '',
      ].join(' ')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
    >
      {layout && (
        <>
          <div
            data-slot="stock"
            data-hint={hintMarks.dstSlot === 'stock' ? 'dst' : undefined}
            data-full={state.stock.length > 0 ? '' : undefined}
            className="soli-slot soli-slot-stock"
            style={{ ...slotStyle, transform: `translate(${layout.stock.x}px, ${layout.stock.y}px)` }}
          >
            {recycle && <RotateCcw style={{ width: layout.cardW * 0.4, height: layout.cardW * 0.4 }} />}
          </div>
          <div
            data-slot="waste"
            className="soli-slot"
            style={{ ...slotStyle, transform: `translate(${layout.waste.x}px, ${layout.waste.y}px)` }}
          />
          {layout.foundations.map((f, i) => (
            <div
              key={pileKey({ kind: 'foundation', index: i })}
              data-slot={`foundation${i}`}
              data-hint={hintMarks.dstSlot === `foundation${i}` ? 'dst' : undefined}
              className="soli-slot soli-slot-label"
              style={{ ...slotStyle, fontSize: layout.cardW * 0.42, transform: `translate(${f.x}px, ${f.y}px)` }}
            >
              A
            </div>
          ))}
          {layout.tableau.map((t, i) => (
            <div
              key={pileKey({ kind: 'tableau', index: i })}
              data-slot={`tableau${i}`}
              data-hint={hintMarks.dstSlot === `tableau${i}` ? 'dst' : undefined}
              className="soli-slot soli-slot-label soli-slot-faint"
              style={{ ...slotStyle, fontSize: layout.cardW * 0.42, transform: `translate(${t.x}px, ${t.y}px)` }}
            >
              K
            </div>
          ))}
        </>
      )}
      {cards}
    </div>
  );
}
