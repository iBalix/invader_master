/**
 * Lobby de Bar Mined : /table/games/barmined
 *
 * Le choix du verre (niveau) en trois grandes cartes, le record de la dalle
 * pour chacune, et le rappel des gestes. Tactile uniquement (décision du
 * 29/11/2026) : ni clavier ni manette.
 */

import { useNavigate } from 'react-router-dom';
import { Flag, Hand, Pointer, Sparkles, Trophy, type LucideIcon } from 'lucide-react';
import BackButton from '../../../components/layout/BackButton';
import HeaderBar from '../../../components/layout/HeaderBar';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { FlagIcon, ShotIcon } from '../components/MinedIcons';
import { formatTime, getBestTime } from '../lib/bestTimes';
import { LEVEL_ORDER, LEVELS, type LevelId } from '../lib/levels';
import '../mined.css';

const LEVEL_SUBS: Record<LevelId, string> = {
  demi: 'Pour s\'échauffer',
  pinte: 'La tournée classique',
  girafe: 'Pour les piliers de comptoir',
};

/** aperçu de la grille : des tuiles en CSS pur, aux proportions du niveau */
function GridPreview({ cols, rows, accent }: { cols: number; rows: number; accent: string }) {
  const cell = Math.floor(Math.min(300 / cols, 150 / rows));
  return (
    <div
      className="rounded-lg p-1.5"
      style={{
        width: cols * cell + 12,
        height: rows * cell + 12,
        background: '#0c0820',
        boxShadow: `0 0 0 2px ${accent}66`,
      }}
    >
      <div
        className="h-full w-full rounded"
        style={{
          backgroundImage: `linear-gradient(#070512 1px, transparent 1px), linear-gradient(90deg, #070512 1px, transparent 1px), linear-gradient(145deg, #3a2685, #1a0f40)`,
          backgroundSize: `${cell}px ${cell}px, ${cell}px ${cell}px, 100% 100%`,
        }}
      />
    </div>
  );
}

export default function MinedLobbyPage() {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();

  const play = (id: LevelId) => navigate(`/table/games/barmined/${id}`);

  const gestures: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Pointer,
      title: t('table.mined.gesture.tap.title', 'Toucher'),
      body: t('table.mined.gesture.tap.body', 'Creuse la case. Le chiffre dit combien de shots piégés l\'entourent.'),
    },
    {
      icon: Hand,
      title: t('table.mined.gesture.hold.title', 'Appui long'),
      body: t('table.mined.gesture.hold.body', 'Pose ou retire un drapeau sur un shot repéré.'),
    },
    {
      icon: Flag,
      title: t('table.mined.gesture.mode.title', 'Bouton Drapeau'),
      body: t('table.mined.gesture.mode.body', 'Inverse les deux gestes : un simple toucher pose le drapeau.'),
    },
    {
      icon: Sparkles,
      title: t('table.mined.gesture.chord.title', 'Chiffre complet'),
      body: t('table.mined.gesture.chord.body', 'Touche un chiffre entouré de ses drapeaux : le reste s\'ouvre d\'un coup.'),
    },
  ];

  return (
    <div className={`bm-root relative flex h-full w-full flex-col px-8 py-6 ${perf.reduced ? 'bm-reduced' : ''}`}>
      <HeaderBar
        title={<span className="bm-logo text-[44px] text-table-magenta">BAR MINED</span>}
        left={<BackButton to="/table/games" label={t('table.games.title')} />}
      />

      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <div className="flex items-center justify-center gap-4 text-[24px] text-table-ink-soft">
          <ShotIcon className="h-10 w-10" />
          {t('table.mined.tagline', 'Débusque tous les shots piégés sans en avaler un seul.')}
          <FlagIcon className="h-10 w-10" />
        </div>

        <h2 className="mt-8 text-center font-display text-[28px] uppercase tracking-[0.3em] text-table-cyan/85">
          {t('table.mined.chooseLevel', 'Choisis ton verre')}
        </h2>

        <div className="mt-5 grid grid-cols-3 gap-8 max-[1300px]:gap-4">
          {LEVEL_ORDER.map((id) => {
            const level = LEVELS[id];
            const best = getBestTime(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => play(id)}
                className="flex flex-col items-center gap-4 rounded-3xl border-2 bg-[#0c0820]/90 px-6 py-7 text-center transition-transform duration-150 active:scale-[0.97]"
                style={{
                  borderColor: `${level.accent}99`,
                  boxShadow: perf.reduced ? undefined : `0 0 24px ${level.accent}33`,
                }}
              >
                <div className="bm-logo text-[34px]" style={{ color: level.accent }}>
                  {t(`table.mined.level.${id}`, id.toUpperCase())}
                </div>
                <div className="text-[20px] text-table-ink-muted">{t(`table.mined.level.${id}.sub`, LEVEL_SUBS[id])}</div>
                <div className="flex h-[170px] items-center">
                  <GridPreview cols={level.cols} rows={level.rows} accent={level.accent} />
                </div>
                <div className="font-display text-[30px] uppercase tracking-wider text-table-ink">
                  {level.cols} × {level.rows} · {level.mines} {t('table.mined.shots', 'shots')}
                </div>
                <div className="flex items-center gap-2 text-[20px] text-table-ink-soft">
                  <Trophy className="h-5 w-5 text-table-yellow" />
                  {best !== null
                    ? `${t('table.mined.best', 'Record de la table')} : ${formatTime(best)}`
                    : t('table.mined.noBest', 'Pas encore de record')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-4 gap-5 pt-6 max-[1300px]:grid-cols-2">
        {gestures.map(({ icon: Icon, title, body }) => (
          <div key={title} className="rounded-2xl border border-white/10 bg-table-bg-elev/70 px-5 py-4">
            <div className="mb-1.5 flex items-center gap-2 font-display text-[22px] uppercase tracking-wider text-table-ink">
              <Icon className="h-5 w-5 text-table-cyan" />
              {title}
            </div>
            <div className="text-[17px] leading-snug text-table-ink-soft">{body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
