/**
 * Une carte du tapis.
 *
 * Position : `transform` sur le conteneur (composité par le GPU, sans
 * relayout) ; quand la carte change de place, la transition CSS fait le
 * trajet, aucun JavaScript ne tourne pendant l'animation.
 *
 * Retournement : vrai retournement 3D. Le conteneur intérieur porte les deux
 * faces dos à dos (backface-visibility) et pivote autour de l'axe vertical.
 * Comme le trajet et le pivot se jouent en même temps, une carte piochée se
 * retourne en glissant du talon vers la défausse, de gauche à droite.
 *
 * Légèreté : le dos est une image de fond partagée (BACK_CSS, posée en
 * variable CSS sur le tapis), et la face
 * n'est dessinée qu'à partir du moment où la carte a été retournée une fois :
 * les cartes encore cachées ne coûtent qu'un <div>.
 *
 * Effets ponctuels, posés directement sur le DOM (sans rendu React) :
 *   data-fly  la carte passe au-dessus du reste et se soulève pendant le trajet ;
 *   data-pop  arrivée sur une fondation : petit rebond.
 */

import { memo, useLayoutEffect, useRef } from 'react';
import SoliCardFace from '../art/SoliCardFace';
import type { CardId } from '../lib/soliRules';

/** durée du trajet d'une carte, à garder égale à la transition de .soli-card */
export const MOVE_MS = 280;

interface Props {
  id: CardId;
  x: number;
  y: number;
  z: number;
  w: number;
  faceUp: boolean;
  held: boolean;
  /** indice : carte à jouer ('src') ou destination ('dst') */
  hint?: 'src' | 'dst';
  /** la carte est sur une fondation (rebond à l'arrivée) */
  onFoundation: boolean;
  /** retard de transition à la distribution (ms) */
  delay: number;
}

function SoliCard({ id, x, y, z, w, faceUp, held, hint, onFoundation, delay }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef({ x, y });
  // la face, une fois montée, reste montée (retournements suivants instantanés)
  const revealed = useRef(faceUp);
  if (faceUp) revealed.current = true;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (prev.current.x === x && prev.current.y === y) return undefined;
    prev.current = { x, y };
    el.dataset.fly = '1';
    const timers = [window.setTimeout(() => delete el.dataset.fly, MOVE_MS + delay + 40)];
    if (onFoundation) {
      timers.push(
        window.setTimeout(() => {
          el.dataset.pop = '1';
          timers.push(window.setTimeout(() => delete el.dataset.pop, 320));
        }, MOVE_MS + delay),
      );
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [x, y, delay, onFoundation]);

  const transform = `translate3d(${x}px, ${y}px, 0)`;
  const h = Math.round(w * 1.4);
  return (
    <div
      ref={ref}
      data-card={id}
      data-pos={transform}
      data-hint={hint}
      className={held ? 'soli-card soli-held' : 'soli-card'}
      style={{
        width: w,
        height: h,
        transform,
        zIndex: z,
        // repris par [data-fly] / [data-drag] pour garder l'ordre d'une pile en vol
        ['--z' as string]: z,
        transitionDelay: delay ? `${delay}ms` : undefined,
      }}
    >
      <div className="soli-lift">
        <div
          className="soli-flip"
          data-down={faceUp ? undefined : ''}
          style={delay ? { transitionDelay: `${delay}ms` } : undefined}
        >
          <div className="soli-side soli-front">{revealed.current && <SoliCardFace card={id} width={w} />}</div>
          {/* image du dos : variable --soli-back posée une seule fois sur le tapis */}
          <div className="soli-side soli-back" />
        </div>
      </div>
    </div>
  );
}

export default memo(SoliCard);
