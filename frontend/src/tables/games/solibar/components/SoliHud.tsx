/**
 * Barre du haut, dans la DA des tables (ArcadeButton, comme les lobbys), en
 * grille à trois colonnes (1fr | auto | 1fr) : le centre est au milieu de
 * l'écran quelle que soit la largeur des boutons de chaque côté.
 *   à gauche  Indice (3 par partie, violet) et Nouvelle donne (magenta),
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
 * entamée (même garde-fou que le bouton Quitter de Bar Invaders) : le bouton
 * passe au rouge et affiche « Confirmer ? », libellé court qui tient dans le
 * bouton même sur un écran 4:3.
 */

import type { RefObject } from 'react';
import { Lightbulb, LogOut, RefreshCw } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useT } from '../../../i18n/useT';

interface Props {
  moves: number;
  /** record du bar (le moins de coups), null si personne */
  barBest: { pseudo: string; score: number } | null;
  clockRef: RefObject<HTMLElement>;
  /** indices restants pour cette partie */
  hintsLeft: number;
  canHint: boolean;
  quitArmed: boolean;
  newArmed: boolean;
  onQuit: () => void;
  onNew: () => void;
  onHint: () => void;
}

export default function SoliHud(props: Props) {
  const t = useT();
  const { moves, barBest, clockRef, hintsLeft } = props;
  return (
    <header className="soli-hud" data-soli-ui>
      <div className="soli-hud-side soli-hud-pair">
        <ArcadeButton
          variant="primary"
          size="lg"
          fullWidth
          className="soli-pair-btn"
          aria-label={t('table.soli.hint', 'Indice')}
          disabled={!props.canHint}
          icon={<Lightbulb className="h-6 w-6" />}
          onClick={props.onHint}
        >
          <span className="soli-btn-label">{t('table.soli.hint', 'Indice')}</span>
          <span className="soli-count">{hintsLeft}</span>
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
            {props.newArmed ? t('table.soli.newConfirm', 'Confirmer ?') : t('table.soli.new', 'Nouvelle donne')}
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
            {props.quitArmed ? t('table.soli.quitConfirm', 'Confirmer ?') : t('table.soli.quit', 'Quitter')}
          </span>
        </ArcadeButton>
      </div>
    </header>
  );
}
