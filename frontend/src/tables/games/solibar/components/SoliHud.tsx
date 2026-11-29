/**
 * Barre du haut, dans la DA des tables (ArcadeButton, comme les lobbys) :
 *   à gauche  Ranger (3 fois par partie, violet) et Nouvelle donne (magenta),
 *             deux boutons de même taille ;
 *   au centre le logo et les compteurs : coups (ce qui compte pour le
 *             classement), temps, record du bar ;
 *   à droite  Quitter.
 *
 * Le chrono n'est PAS un état React : la page écrit le texte directement dans
 * le <b> via `clockRef`, une fois par seconde, sans redessiner la barre ni le
 * tapis. Sous 1280 px de large (borne 4:3), les boutons passent en icônes
 * seules (classe soli-btn-label masquée) : tout tient sur une ligne.
 *
 * Quitter et Nouvelle donne demandent un second appui quand une partie est
 * entamée (même garde-fou que le bouton Quitter de Bar Invaders).
 */

import type { RefObject } from 'react';
import { LogOut, RefreshCw, Sparkles } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useT } from '../../../i18n/useT';

interface Props {
  moves: number;
  /** record du bar (le moins de coups), null si personne */
  barBest: { pseudo: string; score: number } | null;
  clockRef: RefObject<HTMLElement>;
  /** utilisations restantes de « Ranger » pour cette partie */
  collectsLeft: number;
  canCollect: boolean;
  quitArmed: boolean;
  newArmed: boolean;
  onQuit: () => void;
  onNew: () => void;
  onCollect: () => void;
}

export default function SoliHud(props: Props) {
  const t = useT();
  const { moves, barBest, clockRef, collectsLeft } = props;
  return (
    <header className="soli-hud" data-soli-ui>
      <div className="soli-hud-side soli-hud-pair">
        <ArcadeButton
          variant="primary"
          size="lg"
          fullWidth
          className="soli-pair-btn"
          aria-label={t('table.soli.collect', 'Ranger')}
          disabled={!props.canCollect}
          icon={<Sparkles className="h-6 w-6" />}
          onClick={props.onCollect}
        >
          <span className="soli-btn-label">{t('table.soli.collect', 'Ranger')}</span>
          <span className="soli-count">{collectsLeft}</span>
        </ArcadeButton>
        <ArcadeButton
          variant={props.newArmed ? 'danger' : 'accent'}
          size="lg"
          fullWidth
          className="soli-pair-btn"
          aria-label={t('table.soli.new', 'Nouvelle donne')}
          icon={<RefreshCw className="h-6 w-6" />}
          onClick={props.onNew}
        >
          <span className={props.newArmed ? undefined : 'soli-btn-label'}>
            {props.newArmed ? t('table.soli.newConfirm', 'Encore pour redonner') : t('table.soli.new', 'Nouvelle donne')}
          </span>
        </ArcadeButton>
      </div>

      <div className="soli-hud-center">
        <div className="soli-logo">
          SOLI <span>BAR</span>
        </div>
        <div className="soli-stat soli-stat-main">
          <b>{moves}</b>
          <small>{t('table.soli.moves', 'Coups')}</small>
        </div>
        <div className="soli-stat">
          <b ref={clockRef}>0:00</b>
          <small>{t('table.soli.time', 'Temps')}</small>
        </div>
        <div className="soli-stat">
          <b className="soli-stat-best">{barBest ? barBest.score : '-'}</b>
          <small>{barBest ? barBest.pseudo : t('table.soli.barBest', 'Record du bar')}</small>
        </div>
      </div>

      <div className="soli-hud-side soli-hud-right">
        <ArcadeButton
          variant={props.quitArmed ? 'danger' : 'ghost'}
          size="lg"
          aria-label={t('table.soli.quit', 'Quitter')}
          icon={<LogOut className="h-6 w-6" />}
          onClick={props.onQuit}
        >
          <span className={props.quitArmed ? undefined : 'soli-btn-label'}>
            {props.quitArmed ? t('table.soli.quitConfirm', 'Encore pour quitter') : t('table.soli.quit', 'Quitter')}
          </span>
        </ArcadeButton>
      </div>
    </header>
  );
}

/** rappel des touches, affiché dès qu'on joue au clavier ou au joystick */
export function SoliLegend({ collectsLeft }: { collectsLeft: number }) {
  const t = useT();
  const items: Array<[string, string]> = [
    ['← → ↑ ↓', t('table.soli.key.move', 'Curseur')],
    ['ENTRÉE / A', t('table.soli.key.select', 'Prendre / poser')],
    ['ÉCHAP / B', t('table.soli.key.cancel', 'Lâcher')],
    ['TAB / Y', t('table.soli.key.draw', 'Piocher')],
    ['F / SELECT', `${t('table.soli.key.collect', 'Ranger')} (${collectsLeft})`],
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
