/**
 * Panneau central quand on n'a pas de serpent en vie :
 *   - « prêt » : choix du skin, JOUER, inviter le bar, rappel des commandes ;
 *   - « mort » : score, éliminations, durée, tué par qui, verdict du
 *     classement du bar, puis REJOUER (skin modifiable) ;
 *   - « spectateur » : on regarde l'arène, bouton pour y entrer.
 * L'arène continue de tourner derrière (le panneau est translucide).
 */

import { Eye, Gamepad2, LogIn, Megaphone, Play, RotateCcw, Trophy } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useT } from '../../../i18n/useT';
import { SLITHER_ACCENT, SLITHER_GOLD, SLITHER_MAGENTA } from '../art/palette';
import type { WsDeath, WsRecord } from '../lib/slitherTypes';
import SkinPicker from './SkinPicker';

export type PanelMode = 'ready' | 'dead' | 'spectator';

interface Props {
  mode: PanelMode;
  skin: number;
  onSkin: (skin: number) => void;
  onPlay: () => void;
  canPlay: boolean;
  death: WsDeath | null;
  record: WsRecord | null;
  onInvite?: () => void;
  inviteDisabled?: boolean;
  onEnter?: () => void;
  canEnter?: boolean;
}

function formatTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-white/10 bg-black/40 px-6 py-3">
      <span className="font-display text-[46px] leading-none tabular-nums" style={{ color: color ?? '#FFFFFF' }}>
        {value}
      </span>
      <span className="mt-1 text-[18px] uppercase tracking-[0.2em] text-white/55">{label}</span>
    </div>
  );
}

export default function ArenaPanel(props: Props) {
  const t = useT();
  const { mode, skin, onSkin, onPlay, canPlay, death, record } = props;

  if (mode === 'spectator') {
    return (
      <div data-slither-ui className="pointer-events-auto flex w-[640px] flex-col items-center gap-5 rounded-[32px] border border-white/15 bg-black/70 px-10 py-8 text-center backdrop-blur-sm">
        <Eye className="h-14 w-14" style={{ color: SLITHER_ACCENT }} />
        <div className="font-display text-[44px] uppercase tracking-wide text-white">{t('table.slither.spectator.title', 'Tu regardes l\'arène')}</div>
        <div className="text-[22px] text-white/65">{t('table.slither.spectator.sub', 'La caméra suit le plus gros serpent du bar.')}</div>
        {props.canEnter && props.onEnter && (
          <ArcadeButton variant="accent" size="xl" className="min-h-[80px] px-12 text-[28px]" icon={<LogIn className="h-7 w-7" />} onClick={props.onEnter}>
            {t('table.slither.spectator.enter', 'Entrer dans l\'arène')}
          </ArcadeButton>
        )}
      </div>
    );
  }

  const dead = mode === 'dead' && death !== null;
  let verdict: { text: string; color: string } | null = null;
  if (dead && record) {
    if (record.barRecord) verdict = { text: t('table.slither.dead.barRecord', 'NOUVEAU RECORD DU BAR !'), color: SLITHER_GOLD };
    else if (record.improved && record.previous !== null) {
      verdict = { text: t('table.slither.dead.personalBest', 'Record perso battu · {rank}e du bar').replace('{rank}', String(record.rank)), color: SLITHER_ACCENT };
    } else if (record.improved) {
      verdict = { text: t('table.slither.dead.entered', 'Tu entres au classement : {rank}e du bar').replace('{rank}', String(record.rank)), color: SLITHER_ACCENT };
    } else {
      verdict = { text: t('table.slither.dead.rank', 'Cette partie vaut la {rank}e place du bar').replace('{rank}', String(record.rank)), color: 'rgba(255,255,255,0.7)' };
    }
  }

  return (
    <div data-slither-ui className="pointer-events-auto flex w-[860px] flex-col items-center gap-5 rounded-[32px] border border-white/15 bg-black/72 px-10 py-8 text-center backdrop-blur-sm">
      {dead ? (
        <>
          <div className="font-display text-[56px] uppercase leading-none tracking-wide" style={{ color: SLITHER_MAGENTA, textShadow: `0 0 26px ${SLITHER_MAGENTA}88` }}>
            {t('table.slither.dead.title', 'Fin de tournée !')}
          </div>
          <div className="text-[24px] text-white/75">
            {death.by
              ? t('table.slither.dead.by', 'Percuté par {pseudo}').replace('{pseudo}', death.by)
              : t('table.slither.dead.wall', 'Sorti de l\'arène')}
          </div>
          <div className="flex gap-4">
            <Stat label={t('table.slither.dead.score', 'points')} value={String(death.score)} color={SLITHER_GOLD} />
            <Stat label={t('table.slither.dead.kills', 'éliminations')} value={String(death.kills)} />
            <Stat label={t('table.slither.dead.time', 'survie')} value={formatTime(death.ms)} />
          </div>
          <div className="flex h-9 items-center gap-2 font-display text-[28px] uppercase tracking-wide" style={{ color: verdict?.color }}>
            {verdict && <Trophy className="h-7 w-7" />}
            {verdict?.text ?? ''}
          </div>
        </>
      ) : (
        <>
          <div className="font-display text-[56px] uppercase leading-none tracking-wide" style={{ color: SLITHER_ACCENT, textShadow: `0 0 26px ${SLITHER_ACCENT}88` }}>
            {t('table.slither.ready.title', 'Choisis ton serpent')}
          </div>
          <div className="flex items-center gap-3 text-[21px] text-white/65">
            <Gamepad2 className="h-6 w-6" />
            {t('table.slither.ready.controls', 'Doigt sur l\'arène pour diriger · BOOST pour accélérer')}
          </div>
        </>
      )}

      <div className="w-full">
        <SkinPicker value={skin} onChange={onSkin} compact />
      </div>

      <div className="flex w-full gap-4">
        {!dead && props.onInvite && (
          <ArcadeButton variant="cyan" size="xl" className="min-h-[80px] flex-1 text-[24px]" icon={<Megaphone className="h-7 w-7" />} disabled={props.inviteDisabled} onClick={props.onInvite}>
            {t('table.slither.invite', 'Inviter tout le bar')}
          </ArcadeButton>
        )}
        <ArcadeButton
          variant="accent"
          size="xl"
          className="min-h-[80px] flex-[2] text-[30px]"
          icon={dead ? <RotateCcw className="h-8 w-8" /> : <Play className="h-8 w-8" />}
          disabled={!canPlay}
          onClick={onPlay}
        >
          {dead ? t('table.slither.dead.again', 'Rejouer') : t('table.slither.ready.play', 'Jouer')}
        </ArcadeButton>
      </div>
    </div>
  );
}
