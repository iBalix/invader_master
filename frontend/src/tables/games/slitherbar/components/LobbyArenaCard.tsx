/**
 * Carte d'une arène dans le lobby : tables présentes, remplissage, bots,
 * meneur en direct. Le CTA dépend de la dalle : reprendre sa place,
 * entrer, ou regarder quand l'arène est pleine.
 */

import { Bot, Crown, Eye, LogIn, Play, Users } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { useT } from '../../../i18n/useT';
import { SLITHER_ACCENT } from '../art/palette';
import type { SlitherLobbyItem } from '../lib/slitherTypes';

interface Props {
  item: SlitherLobbyItem;
  isMine: boolean;
  onJoin: () => void;
  onResume: () => void;
  onWatch: () => void;
}

function Pill({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'accent' | 'muted' | 'alert' | 'gold' }) {
  const style =
    tone === 'accent'
      ? { background: `${SLITHER_ACCENT}26`, color: SLITHER_ACCENT }
      : tone === 'gold'
        ? { background: '#FFD25E22', color: '#FFD25E' }
        : undefined;
  const cls = tone === 'alert' ? 'bg-table-red/15 text-table-red' : tone === 'muted' ? 'bg-white/8 text-table-ink-muted' : '';
  return (
    <span className={`inline-flex h-10 items-center gap-2 rounded-full px-4 font-display text-[20px] uppercase tracking-wider ${cls}`} style={style}>
      {children}
    </span>
  );
}

export default function LobbyArenaCard({ item, isMine, onJoin, onResume, onWatch }: Props) {
  const t = useT();
  const full = item.playerCount >= item.maxPlayers;

  return (
    <div className="flex items-center gap-6 rounded-3xl border border-white/12 bg-table-bg-elev/80 p-5">
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-3xl uppercase tracking-wide text-table-ink">
          {item.pseudos.length > 0 ? item.pseudos.join(' · ') : item.joinCode}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <Pill tone="accent">
            <Users className="h-5 w-5" />
            {t('table.slither.lobby.players', '{count} / {max} tables')
              .replace('{count}', String(item.playerCount))
              .replace('{max}', String(item.maxPlayers))}
          </Pill>
          {item.bots > 0 && (
            <Pill>
              <Bot className="h-5 w-5" />
              {t('table.slither.lobby.bots', '{count} bots').replace('{count}', String(item.bots))}
            </Pill>
          )}
          {item.leader && (
            <Pill tone="gold">
              <Crown className="h-5 w-5" />
              {item.leader.pseudo} · {item.leader.score}
            </Pill>
          )}
          {full && <Pill tone="alert">{t('table.slither.lobby.full', 'Complet')}</Pill>}
        </div>
      </div>

      {isMine ? (
        <ArcadeButton variant="primary" size="xl" className="min-h-[72px]" icon={<Play className="h-7 w-7" />} onClick={onResume}>
          {t('table.slither.lobby.resume', 'Reprendre')}
        </ArcadeButton>
      ) : item.joinable && !full ? (
        <div className="flex shrink-0 items-center gap-3">
          <ArcadeButton variant="cyan" size="xl" className="min-h-[72px] px-6" icon={<Eye className="h-7 w-7" />} onClick={onWatch} aria-label={t('table.slither.lobby.watch', 'Regarder')} />
          <ArcadeButton variant="accent" size="xl" className="min-h-[72px]" icon={<LogIn className="h-7 w-7" />} onClick={onJoin}>
            {t('table.slither.lobby.join', 'Entrer')}
          </ArcadeButton>
        </div>
      ) : (
        <ArcadeButton variant="cyan" size="xl" className="min-h-[72px]" icon={<Eye className="h-7 w-7" />} onClick={onWatch}>
          {t('table.slither.lobby.watch', 'Regarder')}
        </ArcadeButton>
      )}
    </div>
  );
}
