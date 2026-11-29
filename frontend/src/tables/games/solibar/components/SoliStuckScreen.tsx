/**
 * Partie bloquée : plus aucun coup utile, même en faisant défiler toute la
 * pioche (isStuck, soliRules.ts). On le dit clairement, puis une nouvelle
 * donne part toute seule après un court compte à rebours ; le bouton la
 * lance tout de suite. Une partie bloquée n'entre pas au classement.
 */

import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useT } from '../../../i18n/useT';

/** secondes avant la nouvelle donne automatique */
const COUNTDOWN_S = 6;

interface Props {
  reduced: boolean;
  onNewDeal: () => void;
}

export default function SoliStuckScreen({ onNewDeal }: Props) {
  const t = useT();
  const [left, setLeft] = useState(COUNTDOWN_S);

  useEffect(() => {
    const id = window.setInterval(() => setLeft((n) => n - 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (left <= 0) onNewDeal();
  }, [left, onNewDeal]);

  return (
    <div className="soli-end" data-soli-ui>
      <div className="soli-end-panel">
        <div className="soli-end-title soli-stuck-title">{t('table.soli.stuck.title', 'Plus aucun coup possible')}</div>
        <p className="soli-end-hint">
          {t(
            'table.soli.stuck.body',
            'Aucune carte ne peut plus avancer, même en faisant défiler toute la pioche. Cette donne était bloquée : on en redistribue une.',
          )}
        </p>
        <div className="soli-stuck-count">{Math.max(0, left)}</div>
        <ArcadeButton variant="accent" size="lg" icon={<RefreshCw className="h-6 w-6" />} onClick={onNewDeal}>
          {t('table.soli.stuck.now', 'Nouvelle donne maintenant')}
        </ArcadeButton>
      </div>
    </div>
  );
}
