/**
 * Chronomètre façon afficheur de borne. Seul composant animé de la partie :
 * il se redessine une fois par seconde, et seulement entre le premier coup et
 * la fin de la partie. Le temps exact (au dixième) est mesuré par la page.
 */

import { useEffect, useState } from 'react';

interface Props {
  /** performance.now() du premier coup, null avant */
  startedAt: number | null;
  /** performance.now() de la fin, null tant que la partie tourne */
  endedAt: number | null;
}

export default function SweeperTimer({ startedAt, endedAt }: Props) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (startedAt === null || endedAt !== null) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [startedAt, endedAt]);

  const elapsed = startedAt === null ? 0 : (endedAt ?? performance.now()) - startedAt;
  const seconds = Math.min(999, Math.floor(elapsed / 1000));
  return <span className="ss-led">{String(seconds).padStart(3, '0')}</span>;
}
