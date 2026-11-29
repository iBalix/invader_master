/**
 * Fin de partie gagnée, en deux temps, comme les records des autres jeux :
 *
 * 1. « Tournée gagnée » : coups et temps, saisie du pseudo (clavier tactile
 *    système, dernier pseudo de la dalle proposé, partagé avec les échecs,
 *    le blackjack, Flappy Bar), envoi au classement ou « Passer ».
 * 2. Classement du bar (BarRecordsPanel, mode 'solibar') : le MOINS de coups
 *    gagne, le temps ne compte pas. La ligne du joueur est mise en avant, avec
 *    son rang et l'évolution de sa meilleure marque.
 *
 * Une partie donnée hors ligne (pas de ticket serveur) n'est pas classable :
 * on passe directement au classement, avec une ligne d'explication.
 */

import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { LogOut, RefreshCw, Send, Trophy } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import BarRecordsPanel from '../../../components/games/BarRecordsPanel';
import { useT } from '../../../i18n/useT';
import { getLastPseudo, isValidPseudo, saveLastPseudo } from '../../flappybar/lib/identity';
import { apiMessage, soliApi, type SoliRecordResponse } from '../lib/soliApi';
import type { LogEntry } from '../lib/soliRules';
import { formatClock } from '../lib/soliFormat';

export interface SoliResult {
  moves: number;
  seconds: number;
  seed: number;
  /** null : donne locale, partie hors classement */
  ticket: string | null;
  log: readonly LogEntry[];
}

interface Props {
  result: SoliResult;
  reduced: boolean;
  onReplay: () => void;
  onQuit: () => void;
  /** classement mis à jour : la barre du haut relit le record du bar */
  onSaved: () => void;
}

type Step = 'save' | 'board';

export default function SoliEndScreen({ result, reduced, onReplay, onQuit, onSaved }: Props) {
  const t = useT();
  const ranked = result.ticket !== null;
  const [step, setStep] = useState<Step>(ranked ? 'save' : 'board');
  const [pseudo, setPseudo] = useState(() => getLastPseudo());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ pseudo: string; res: SoliRecordResponse } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (reduced) return;
    void confetti({
      particleCount: 120,
      spread: 100,
      startVelocity: 46,
      origin: { y: 0.65 },
      colors: ['#FF2BD6', '#33E2FF', '#FFE955', '#F5F2FF', '#8B3DFF'],
      shapes: ['square'],
      ticks: 170,
      disableForReducedMotion: true,
    });
  }, [reduced]);

  useEffect(() => {
    if (step === 'save') inputRef.current?.focus();
  }, [step]);

  const valid = isValidPseudo(pseudo);

  const submit = async () => {
    if (!ranked || busy || !valid || !result.ticket) return;
    setBusy(true);
    setError(null);
    try {
      const name = pseudo.trim();
      const res = await soliApi.submitRecord({
        seed: result.seed,
        ticket: result.ticket,
        log: result.log,
        pseudo: name,
        seconds: result.seconds,
      });
      saveLastPseudo(name);
      setSaved({ pseudo: name, res });
      setStep('board');
      onSaved();
    } catch (err) {
      setError(apiMessage(err, t('table.soli.end.saveError', 'Classement injoignable, réessaie dans un instant.')));
    } finally {
      setBusy(false);
    }
  };

  const verdict = (() => {
    if (!saved) return null;
    const { res } = saved;
    const rank = t('table.soli.end.rank', '{rank}e du bar').replace('{rank}', String(res.rank));
    if (res.previous === null) return `${t('table.soli.end.first', 'Premier passage au classement')} · ${rank}`;
    if (res.improved) {
      return `${t('table.soli.end.improved', 'Nouveau record perso ({prev} → {moves} coups)')
        .replace('{prev}', String(res.previous))
        .replace('{moves}', String(res.moves))} · ${rank}`;
    }
    return `${t('table.soli.end.kept', 'Ton record reste {prev} coups').replace('{prev}', String(res.previous))} · ${rank}`;
  })();

  return (
    <div className="soli-end" data-soli-ui>
      <div className={step === 'save' ? 'soli-end-panel' : 'soli-end-panel soli-end-panel-wide'} key={step}>
        <div className="soli-end-title">{t('table.soli.win.title', 'Tournée gagnée\u00a0!')}</div>

        <div className="soli-end-stats">
          <div>
            <b>{result.moves}</b>
            <small>{t('table.soli.moves', 'Coups')}</small>
          </div>
          <div>
            <b>{formatClock(result.seconds)}</b>
            <small>{t('table.soli.time', 'Temps')}</small>
          </div>
        </div>

        {step === 'save' ? (
          <>
            <p className="soli-end-hint">
              {t('table.soli.end.hint', 'Classement au nombre de coups : entre ton pseudo pour défier le bar.')}
            </p>
            <input
              ref={inputRef}
              value={pseudo}
              onChange={(e) => setPseudo(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') void submit();
              }}
              maxLength={16}
              placeholder={t('table.soli.end.pseudo', 'Ton pseudo')}
              className="soli-end-input"
            />
            {pseudo.trim().length > 0 && !valid && (
              <div className="soli-end-note">{t('table.soli.end.pseudoInvalid', 'De 2 à 16 caractères')}</div>
            )}
            {error && <div className="soli-end-error">{error}</div>}
            <div className="soli-end-actions">
              <ArcadeButton variant="ghost" size="lg" onClick={() => setStep('board')}>
                {t('table.soli.end.skip', 'Passer')}
              </ArcadeButton>
              <ArcadeButton
                variant="accent"
                size="lg"
                icon={<Send className="h-6 w-6" />}
                disabled={busy || !valid}
                onClick={() => void submit()}
              >
                {busy ? t('table.soli.end.saving', 'Envoi...') : t('table.soli.end.save', 'Enregistrer')}
              </ArcadeButton>
            </div>
          </>
        ) : (
          <>
            {verdict && (
              <div className="soli-end-verdict">
                <Trophy className="h-6 w-6" />
                {verdict}
              </div>
            )}
            {!ranked && (
              <div className="soli-end-note">
                {t('table.soli.end.unranked', 'Partie lancée hors ligne : elle ne compte pas pour le classement.')}
              </div>
            )}
            <BarRecordsPanel
              mode="solibar"
              title={t('table.soli.end.board', 'Classement du bar (moins de coups)')}
              limit={8}
              highlightPseudo={saved?.pseudo ?? null}
              accent="#33E2FF"
              formatDetails={(item) => {
                const s = item.details?.seconds;
                return typeof s === 'number' ? formatClock(s) : null;
              }}
              emptyTitle={t('table.soli.end.emptyTitle', 'Personne au classement')}
              emptySub={t('table.soli.end.emptySub', 'Gagne une partie et inscris ton pseudo !')}
              className="soli-end-board"
            />
            <div className="soli-end-actions">
              <ArcadeButton variant="ghost" size="lg" icon={<LogOut className="h-6 w-6" />} onClick={onQuit}>
                {t('table.soli.quit', 'Quitter')}
              </ArcadeButton>
              <ArcadeButton variant="accent" size="lg" icon={<RefreshCw className="h-6 w-6" />} onClick={onReplay}>
                {t('table.soli.win.replay', 'Rejouer')}
              </ArcadeButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
