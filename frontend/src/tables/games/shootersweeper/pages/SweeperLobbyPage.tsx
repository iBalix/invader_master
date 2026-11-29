/**
 * Lobby de Shooter Sweeper : /table/games/shootersweeper
 *
 * Le choix du verre (niveau) en trois grandes cartes, le record de la dalle
 * pour chacune, et le rappel des commandes (tactile, souris, clavier / borne,
 * manette). Jouable entièrement au clavier ou à la manette : gauche / droite
 * pour choisir, Entrée / A pour lancer, Échap / SELECT pour revenir aux jeux.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gamepad2, Keyboard, MousePointer2, Pointer, Trophy } from 'lucide-react';
import BackButton from '../../../components/layout/BackButton';
import HeaderBar from '../../../components/layout/HeaderBar';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { FlagIcon, ShotIcon } from '../components/SweeperIcons';
import { useSweeperInput, type SweeperAction } from '../hooks/useSweeperInput';
import { formatTime, getBestTime } from '../lib/bestTimes';
import { LEVEL_ORDER, LEVELS, type LevelId } from '../lib/levels';
import '../sweeper.css';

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

export default function SweeperLobbyPage() {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [selected, setSelected] = useState(0);

  const play = (id: LevelId) => navigate(`/table/games/shootersweeper/${id}`);

  useSweeperInput((action: SweeperAction) => {
    const n = LEVEL_ORDER.length;
    if (action === 'left' || action === 'up') setSelected((s) => (s + n - 1) % n);
    else if (action === 'right' || action === 'down') setSelected((s) => (s + 1) % n);
    else if (action === 'primary' || action === 'restart') play(LEVEL_ORDER[selected]);
    else if (action === 'back') navigate('/table/games');
  });

  const controls = [
    {
      icon: Pointer,
      title: t('table.sweeper.controls.touch.title', 'Tactile'),
      lines: [
        t('table.sweeper.controls.touch.dig', 'Toucher une case : creuser'),
        t('table.sweeper.controls.touch.flag', 'Appui long : drapeau'),
        t('table.sweeper.controls.touch.mode', 'Bouton « Creuser / Drapeau » : inverse les deux'),
      ],
    },
    {
      icon: MousePointer2,
      title: t('table.sweeper.controls.mouse.title', 'Souris'),
      lines: [
        t('table.sweeper.controls.mouse.dig', 'Clic gauche : creuser'),
        t('table.sweeper.controls.mouse.flag', 'Clic droit : drapeau'),
        t('table.sweeper.controls.mouse.chord', 'Clic sur un chiffre complet : ouvre autour'),
      ],
    },
    {
      icon: Keyboard,
      title: t('table.sweeper.controls.keys.title', 'Clavier / borne'),
      lines: [
        t('table.sweeper.controls.keys.move', 'Flèches ou ZQSD : bouger'),
        t('table.sweeper.controls.keys.dig', 'Entrée / Espace : creuser'),
        t('table.sweeper.controls.keys.flag', 'F / Shift / Ctrl : drapeau'),
        t('table.sweeper.controls.keys.restart', 'R : rejouer · Échap : niveaux'),
      ],
    },
    {
      icon: Gamepad2,
      title: t('table.sweeper.controls.pad.title', 'Manette'),
      lines: [
        t('table.sweeper.controls.pad.move', 'Croix ou stick : bouger'),
        t('table.sweeper.controls.pad.dig', 'A : creuser · B / X / Y : drapeau'),
        t('table.sweeper.controls.pad.restart', 'START : rejouer · SELECT : niveaux'),
      ],
    },
  ];

  return (
    <div className={`ss-root relative flex h-full w-full flex-col px-8 py-6 ${perf.reduced ? 'ss-reduced' : ''}`}>
      <HeaderBar
        title={<span className="ss-logo text-[44px] text-table-magenta">SHOOTER SWEEPER</span>}
        left={<BackButton to="/table/games" label={t('table.games.title')} />}
      />

      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <div className="flex items-center justify-center gap-4 text-[24px] text-table-ink-soft">
          <ShotIcon className="h-10 w-10" />
          {t('table.sweeper.tagline', 'Débusque tous les shots piégés sans en avaler un seul.')}
          <FlagIcon className="h-10 w-10" />
        </div>

        <h2 className="mt-8 text-center font-display text-[28px] uppercase tracking-[0.3em] text-table-cyan/85">
          {t('table.sweeper.chooseLevel', 'Choisis ton verre')}
        </h2>

        <div className="mt-5 grid grid-cols-3 gap-8 max-[1300px]:gap-4">
          {LEVEL_ORDER.map((id, index) => {
            const level = LEVELS[id];
            const best = getBestTime(id);
            const isSelected = index === selected;
            return (
              <button
                key={id}
                type="button"
                onClick={() => play(id)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setSelected(index)}
                className="flex flex-col items-center gap-4 rounded-3xl border-2 bg-[#0c0820]/90 px-6 py-7 text-center transition-transform duration-150 active:scale-[0.97]"
                style={{
                  borderColor: isSelected ? level.accent : 'rgba(255,255,255,0.12)',
                  boxShadow: isSelected && !perf.reduced ? `0 0 28px ${level.accent}55` : undefined,
                }}
              >
                <div className="ss-logo text-[34px]" style={{ color: level.accent }}>
                  {t(`table.sweeper.level.${id}`, id.toUpperCase())}
                </div>
                <div className="text-[20px] text-table-ink-muted">{t(`table.sweeper.level.${id}.sub`, LEVEL_SUBS[id])}</div>
                <div className="flex h-[170px] items-center">
                  <GridPreview cols={level.cols} rows={level.rows} accent={level.accent} />
                </div>
                <div className="font-display text-[30px] uppercase tracking-wider text-table-ink">
                  {level.cols} × {level.rows} · {level.mines} {t('table.sweeper.shots', 'shots')}
                </div>
                <div className="flex items-center gap-2 text-[20px] text-table-ink-soft">
                  <Trophy className="h-5 w-5 text-table-yellow" />
                  {best !== null
                    ? `${t('table.sweeper.best', 'Record de la table')} : ${formatTime(best)}`
                    : t('table.sweeper.noBest', 'Pas encore de record')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-4 gap-5 pt-6 max-[1300px]:grid-cols-2">
        {controls.map(({ icon: Icon, title, lines }) => (
          <div key={title} className="rounded-2xl border border-white/10 bg-table-bg-elev/70 px-5 py-4">
            <div className="mb-2 flex items-center gap-2 font-display text-[22px] uppercase tracking-wider text-table-ink">
              <Icon className="h-5 w-5 text-table-cyan" />
              {title}
            </div>
            {lines.map((line) => (
              <div key={line} className="text-[17px] leading-snug text-table-ink-soft">
                {line}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
