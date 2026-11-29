/**
 * Barre du haut : quitter, logo, compteurs, pioche 1 / 3, ranger, annuler,
 * nouvelle donne. Le chrono n'est PAS un état React : la page écrit le texte
 * directement dans le <b> via `clockRef`, une fois par seconde, sans
 * redessiner la barre ni le tapis.
 *
 * Sous 1280 px de large (borne 4:3), les boutons passent en icônes seules
 * (classe soli-btn-label masquée) : tout tient sur une ligne.
 *
 * Quitter et Nouvelle donne demandent un second appui quand une partie est
 * entamée (même garde-fou que le bouton Quitter de Bar Invaders).
 */

import type { RefObject } from 'react';
import { LogOut, RefreshCw, Sparkles, Undo2 } from 'lucide-react';
import { useT } from '../../../i18n/useT';
import type { DrawCount } from '../lib/soliRules';

interface Props {
  score: number;
  moves: number;
  best: number | null;
  clockRef: RefObject<HTMLElement>;
  drawCount: DrawCount;
  /** pioche choisie pour la prochaine donne (peut différer de la partie en cours) */
  drawPref: DrawCount;
  canUndo: boolean;
  canCollect: boolean;
  quitArmed: boolean;
  newArmed: boolean;
  onQuit: () => void;
  onNew: () => void;
  onUndo: () => void;
  onCollect: () => void;
  onDrawPref: (d: DrawCount) => void;
}

export default function SoliHud(props: Props) {
  const t = useT();
  const { score, moves, best, clockRef, drawCount, drawPref } = props;
  return (
    <header className="soli-hud" data-soli-ui>
      <button
        type="button"
        className={props.quitArmed ? 'soli-btn soli-btn-armed' : 'soli-btn'}
        onClick={props.onQuit}
      >
        <LogOut />
        <span className="soli-btn-label">
          {props.quitArmed ? t('table.soli.quitConfirm', 'Encore pour quitter') : t('table.soli.quit', 'Quitter')}
        </span>
      </button>

      <div className="soli-logo">
        SOLI <span>BAR</span>
      </div>

      <div className="flex flex-1 items-center justify-center gap-[clamp(6px,1vw,18px)]">
        <div className="soli-stat">
          <b>{score}</b>
          <small>{t('table.soli.score', 'Score')}</small>
        </div>
        <div className="soli-stat">
          <b ref={clockRef}>0:00</b>
          <small>{t('table.soli.time', 'Temps')}</small>
        </div>
        <div className="soli-stat">
          <b>{moves}</b>
          <small>{t('table.soli.moves', 'Coups')}</small>
        </div>
        <div className="soli-stat">
          <b style={{ color: 'var(--soli-accent)' }}>{best ?? '—'}</b>
          <small>{t('table.soli.best', 'Record')}</small>
        </div>
      </div>

      <div className="soli-seg" role="group" aria-label={t('table.soli.draw', 'Pioche')}>
        {([1, 3] as const).map((d) => (
          <button key={d} type="button" aria-pressed={drawPref === d} onClick={() => props.onDrawPref(d)}>
            <span className="soli-btn-label">{t('table.soli.drawN', 'Pioche {n}').replace('{n}', String(d))}</span>
            <span className="soli-btn-short">×{d}</span>
            {drawPref === d && d !== drawCount ? ' *' : ''}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="soli-btn"
        aria-label={t('table.soli.collect', 'Ranger')}
        disabled={!props.canCollect}
        onClick={props.onCollect}
      >
        <Sparkles />
        <span className="soli-btn-label">{t('table.soli.collect', 'Ranger')}</span>
      </button>
      <button
        type="button"
        className="soli-btn"
        aria-label={t('table.soli.undo', 'Annuler')}
        disabled={!props.canUndo}
        onClick={props.onUndo}
      >
        <Undo2 />
        <span className="soli-btn-label">{t('table.soli.undo', 'Annuler')}</span>
      </button>
      <button
        type="button"
        className={props.newArmed ? 'soli-btn soli-btn-armed' : 'soli-btn soli-btn-accent'}
        onClick={props.onNew}
      >
        <RefreshCw />
        <span className={props.newArmed ? undefined : 'soli-btn-label'}>
          {props.newArmed ? t('table.soli.newConfirm', 'Encore pour redonner') : t('table.soli.new', 'Nouvelle donne')}
        </span>
      </button>
    </header>
  );
}

/** rappel des touches, affiché dès qu'on joue au clavier ou au joystick */
export function SoliLegend() {
  const t = useT();
  const items: Array<[string, string]> = [
    ['← → ↑ ↓', t('table.soli.key.move', 'Curseur')],
    ['ENTRÉE / A', t('table.soli.key.select', 'Prendre / poser')],
    ['ÉCHAP / B', t('table.soli.key.cancel', 'Lâcher')],
    ['TAB / Y', t('table.soli.key.draw', 'Piocher')],
    ['F / SELECT', t('table.soli.key.collect', 'Ranger')],
    ['U / X', t('table.soli.key.undo', 'Annuler')],
    ['N / START', t('table.soli.key.new', 'Nouvelle donne')],
  ];
  return (
    <footer className="soli-legend" data-soli-ui>
      {items.map(([k, label]) => (
        <span key={k}>
          <kbd>{k}</kbd>
          {label}
        </span>
      ))}
    </footer>
  );
}
