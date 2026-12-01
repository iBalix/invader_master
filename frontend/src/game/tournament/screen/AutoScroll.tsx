/**
 * Défilement automatique pour les TV (aucune interaction possible) : si le
 * contenu dépasse la boîte, il descend lentement jusqu'en bas, marque une
 * pause, remonte vite, repart. S'il tient, il ne bouge pas.
 *
 * Transform sur un rAF plutôt que scrollTop : fluide sur les PC du comptoir,
 * et le contenu peut changer en cours de route (la hauteur est relue à
 * chaque image, le décalage reste borné).
 */

import { useEffect, useRef, type ReactNode } from 'react';

export function AutoScroll({
  children,
  className = '',
  speed = 45,
  pauseMs = 4000,
}: {
  children: ReactNode;
  className?: string;
  /** pixels par seconde à la descente (la remontée va 4 fois plus vite) */
  speed?: number;
  /** pause en haut et en bas */
  pauseMs?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let offset = 0;
    let phase: 'top' | 'down' | 'bottom' | 'up' = 'top';
    let phaseAt = performance.now();
    let last = phaseAt;
    const tick = (t: number) => {
      const b = box.current;
      const i = inner.current;
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (b && i) {
        const max = Math.max(0, i.offsetHeight - b.clientHeight);
        if (max <= 2) {
          offset = 0;
          phase = 'top';
          phaseAt = t;
        } else if (phase === 'top') {
          if (t - phaseAt > pauseMs) phase = 'down';
        } else if (phase === 'down') {
          offset = Math.min(max, offset + speed * dt);
          if (offset >= max) {
            phase = 'bottom';
            phaseAt = t;
          }
        } else if (phase === 'bottom') {
          if (t - phaseAt > pauseMs) phase = 'up';
        } else {
          offset = Math.max(0, offset - speed * 4 * dt);
          if (offset <= 0) {
            phase = 'top';
            phaseAt = t;
          }
        }
        offset = Math.min(offset, max);
        i.style.transform = `translate3d(0, ${-offset}px, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speed, pauseMs]);

  return (
    <div ref={box} className={`min-h-0 overflow-hidden ${className}`}>
      <div ref={inner} className="will-change-transform">
        {children}
      </div>
    </div>
  );
}
