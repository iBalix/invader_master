/**
 * Top 5 de la partie en cours (coin haut droit), bots compris. Mis à jour
 * par le HUD quelques fois par seconde, pas à chaque instantané.
 */

import { Crown } from 'lucide-react';
import { useT } from '../../../i18n/useT';
import { skinOf } from '../art/skins';
import { tableLabel } from '../lib/identity';
import type { RosterInfo } from '../engine/net';

interface Props {
  top: Array<[string, number]>;
  roster: Map<string, RosterInfo>;
  myId: string | null;
  myRank: number;
  myScore: number;
  alive: boolean;
}

export default function LiveTop({ top, roster, myId, myRank, myScore, alive }: Props) {
  const t = useT();
  const inTop = top.some(([id]) => id === myId);
  return (
    <div className="pointer-events-none w-[360px] rounded-3xl border border-white/12 bg-black/55 px-5 py-4 backdrop-blur-sm">
      <div className="mb-2 font-display text-[20px] uppercase tracking-[0.3em] text-table-cyan/85">
        {t('table.slither.top.title', 'Top 5 de l\'arène')}
      </div>
      <ol className="flex flex-col gap-1">
        {top.map(([id, score], i) => {
          const info = roster.get(id);
          const mine = id === myId;
          const table = info && !info.bot ? tableLabel(info.device) : null;
          return (
            <li
              key={id}
              className={`flex h-10 items-center gap-3 rounded-xl px-2 ${mine ? 'bg-white/12' : ''}`}
            >
              <span className="w-7 text-center font-display text-[24px] text-white/60">
                {i === 0 ? <Crown className="mx-auto h-6 w-6 text-[#FFD25E]" /> : i + 1}
              </span>
              <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: skinOf(info?.skin ?? 0).glow, boxShadow: `0 0 8px ${skinOf(info?.skin ?? 0).glow}` }} />
              <span className={`min-w-0 flex-1 truncate text-[22px] font-semibold ${mine ? 'text-white' : 'text-white/80'}`}>
                {info?.pseudo ?? '?'}
                {table && <span className="ml-2 text-[17px] font-normal text-white/45">{table}</span>}
              </span>
              <span className="font-display text-[24px] tabular-nums text-white">{score}</span>
            </li>
          );
        })}
      </ol>
      {alive && !inTop && myRank > 0 && (
        <div className="mt-1 flex h-10 items-center gap-3 rounded-xl border-t border-white/10 bg-white/12 px-2 pt-1">
          <span className="w-7 text-center font-display text-[22px] text-white/60">{myRank}</span>
          <span className="min-w-0 flex-1 truncate text-[22px] font-semibold text-white">{t('table.slither.top.you', 'Toi')}</span>
          <span className="font-display text-[24px] tabular-nums text-white">{myScore}</span>
        </div>
      )}
    </div>
  );
}
