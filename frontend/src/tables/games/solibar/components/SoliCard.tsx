/**
 * Une carte du tapis. Positionnée par `transform` (composité par le GPU, sans
 * relayout) : quand une carte change de place, la transition CSS fait le
 * trajet, aucun JavaScript ne tourne pendant l'animation.
 *
 * Mémoïsée : un coup ne redessine que les cartes dont la position ou la face
 * a changé, pas les 52. Le dessin vient du blackjack (CardGlyph), avec le thème pixel de Soli Bar.
 *
 * Une carte qui se déplace passe au-dessus des autres le temps du trajet
 * (attribut data-fly posé directement sur le DOM, sans rendu React).
 */

import { memo, useLayoutEffect, useRef } from 'react';
import CardGlyph from '../../blackjack/themes/CardGlyph';
import { soliTheme } from '../art/soliTheme';
import type { CardId } from '../lib/soliRules';

/** durée du trajet d'une carte, à garder égale à la transition de .soli-card */
export const MOVE_MS = 160;

interface Props {
  id: CardId;
  x: number;
  y: number;
  z: number;
  w: number;
  faceUp: boolean;
  held: boolean;
  /** retard de transition à la distribution (ms) */
  delay: number;
}

function SoliCard({ id, x, y, z, w, faceUp, held, delay }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prev.current.x !== x || prev.current.y !== y) {
      el.dataset.fly = '1';
      const t = window.setTimeout(() => delete el.dataset.fly, MOVE_MS + delay + 40);
      prev.current = { x, y };
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [x, y, delay]);

  const transform = `translate3d(${x}px, ${y}px, 0)`;
  return (
    <div
      ref={ref}
      data-card={id}
      data-pos={transform}
      className={held ? 'soli-card soli-held' : 'soli-card'}
      style={{
        width: w,
        height: Math.round(w * 1.4),
        transform,
        zIndex: z,
        // repris par [data-fly] / [data-drag] pour garder l'ordre d'une pile en vol
        ['--z' as string]: z,
        transitionDelay: delay ? `${delay}ms` : undefined,
      }}
    >
      {/* la clé change avec la face : le remontage joue l'animation de retournement */}
      <div key={faceUp ? 'u' : 'd'} className={faceUp ? 'soli-face soli-flip' : 'soli-face'}>
        <CardGlyph card={faceUp ? id : 'back'} theme={soliTheme} width={w} />
      </div>
    </div>
  );
}

export default memo(SoliCard);
