/**
 * Écran de victoire : score, bonus de temps, total, record de la dalle.
 * Une seule pluie de confettis carrés, façon pixels (canvas-confetti, déjà
 * utilisé par Flappy Bar), coupée en mode réduit.
 */

import { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { LogOut, RefreshCw } from 'lucide-react';
import { useT } from '../../../i18n/useT';
import { formatClock } from '../lib/soliRecord';

export interface SoliResult {
  score: number;
  bonus: number;
  total: number;
  seconds: number;
  moves: number;
  record: boolean;
}

interface Props {
  result: SoliResult;
  reduced: boolean;
  onReplay: () => void;
  onQuit: () => void;
}

export default function SoliWinOverlay({ result, reduced, onReplay, onQuit }: Props) {
  const t = useT();

  useEffect(() => {
    if (reduced) return;
    void confetti({
      particleCount: 140,
      spread: 90,
      startVelocity: 48,
      origin: { y: 0.7 },
      colors: ['#FFC94D', '#F2EFDF', '#E33B4E', '#3F6FE0'],
      shapes: ['square'],
      flat: true,
      ticks: 160,
      disableForReducedMotion: true,
    });
  }, [reduced]);

  return (
    <div className="soli-win" data-soli-ui>
      <div className="soli-win-panel">
        <div className="soli-win-title">{t('table.soli.win.title', 'Tournée gagnée !')}</div>
        <dl className="soli-win-grid">
          <dt>{t('table.soli.win.score', 'Score')}</dt>
          <dd>{result.score}</dd>
          <dt>{t('table.soli.win.bonus', 'Bonus de temps')}</dt>
          <dd>+{result.bonus}</dd>
          <dt>
            <b>{t('table.soli.win.total', 'Total')}</b>
          </dt>
          <dd style={{ color: 'var(--soli-amber)' }}>{result.total}</dd>
          <dt>{t('table.soli.win.time', 'Temps')}</dt>
          <dd>{formatClock(result.seconds)}</dd>
          <dt>{t('table.soli.win.moves', 'Coups')}</dt>
          <dd>{result.moves}</dd>
        </dl>
        {result.record && (
          <div className="soli-win-record">{t('table.soli.win.record', 'Nouveau record de la table !')}</div>
        )}
        <div className="flex justify-center gap-4">
          <button type="button" className="soli-btn soli-btn-accent" onClick={onReplay}>
            <RefreshCw />
            {t('table.soli.win.replay', 'Rejouer')}
          </button>
          <button type="button" className="soli-btn" onClick={onQuit}>
            <LogOut />
            {t('table.soli.quit', 'Quitter')}
          </button>
        </div>
      </div>
    </div>
  );
}
