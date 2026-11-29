/**
 * Lobby de Snake & Shots : /table/games/snakeshots
 *
 * Le choix du mode en deux grandes cartes (Comptoir / Sans fond), le record
 * de la dalle pour chacun, la légende des consommables et le rappel des
 * commandes. Se pilote au doigt, au clavier / joystick de borne (gauche /
 * droite pour choisir, Entrée ou Espace pour lancer) et à la manette.
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gamepad2, Keyboard, MousePointerClick, Pointer, Trophy, type LucideIcon } from 'lucide-react';
import BackButton from '../../../components/layout/BackButton';
import HeaderBar from '../../../components/layout/HeaderBar';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { spriteUrl } from '../art/sprites';
import { formatScore, getBestScore } from '../lib/bestScores';
import { isTypingTarget, keyToAction, keyToDir } from '../lib/keys';
import { MODE_ORDER, MODES, type ModeId } from '../lib/modes';
import { usePadInput } from '../lib/padInput';
import { GLASS, LEFT, LEMON, RIGHT, SHOT, type Dir } from '../lib/snakeEngine';
import '../snake.css';

const MODE_SUBS: Record<ModeId, string> = {
  comptoir: 'Les bords du comptoir sont mortels',
  sansfond: 'On traverse les bords, comme un verre sans fond',
};

/** aperçu du plateau : grille en CSS pur et un petit serpent */
function BoardPreview({ accent, wrap }: { accent: string; wrap: boolean }) {
  const cell = 14;
  const cols = 20;
  const rows = 11;
  // serpent qui sort par la droite et revient par la gauche en mode sans fond
  const body = wrap
    ? [[16, 5], [17, 5], [18, 5], [19, 5], [0, 5], [1, 5], [2, 5]]
    : [[7, 7], [8, 7], [9, 7], [10, 7], [10, 6], [10, 5], [11, 5], [12, 5]];
  return (
    <div
      className="relative rounded-lg p-1.5"
      style={{
        width: cols * cell + 12,
        height: rows * cell + 12,
        background: '#07040f',
        boxShadow: `0 0 0 2px ${accent}${wrap ? '44' : 'cc'}`,
      }}
    >
      <div
        className="relative h-full w-full rounded"
        style={{
          backgroundImage: 'linear-gradient(rgba(123,43,255,.22) 1px, transparent 1px), linear-gradient(90deg, rgba(123,43,255,.22) 1px, transparent 1px)',
          backgroundSize: `${cell}px ${cell}px`,
        }}
      >
        {body.map(([x, y], k) => (
          <div
            key={k}
            className="absolute rounded-[4px]"
            style={{
              left: x * cell + 1,
              top: y * cell + 1,
              width: cell - 2,
              height: cell - 2,
              background: k === body.length - 1 ? '#7DF0FF' : k % 2 ? '#28C4E6' : '#33E2FF',
            }}
          />
        ))}
        <img src={spriteUrl(GLASS)} alt="" className="absolute" style={{ left: 15 * cell, top: 2 * cell, width: cell, height: cell }} />
      </div>
    </div>
  );
}

export default function SnakeLobbyPage() {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [focus, setFocus] = useState(0);
  const focusRef = useRef(0);
  focusRef.current = focus;

  const play = (id: ModeId) => navigate(`/table/games/snakeshots/${id}`);

  const move = (d: Dir) => {
    if (d === LEFT) setFocus((f) => Math.max(0, f - 1));
    else if (d === RIGHT) setFocus((f) => Math.min(MODE_ORDER.length - 1, f + 1));
  };

  // clavier / joystick de borne
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target) || e.repeat) return;
    const d = keyToDir(e.code);
    if (d !== null) {
      e.preventDefault();
      move(d);
      return;
    }
    const action = keyToAction(e.code);
    if (action === 'confirm') {
      e.preventDefault();
      play(MODE_ORDER[focusRef.current]);
    } else if (action === 'back') {
      e.preventDefault();
      navigate('/table/games');
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // manette USB
  usePadInput({
    onDir: move,
    onButton: (b) => {
      if (b === 'back') navigate('/table/games');
      else play(MODE_ORDER[focusRef.current]);
    },
  });

  const controls: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Pointer,
      title: t('table.snake.ctl.swipe.title', 'Glisser'),
      body: t('table.snake.ctl.swipe.body', 'Glisse le doigt sur le plateau pour tourner, sans le lever pour enchaîner les virages.'),
    },
    {
      icon: MousePointerClick,
      title: t('table.snake.ctl.tap.title', 'Toucher / clic'),
      body: t('table.snake.ctl.tap.body', 'Touche (ou clique) à gauche, à droite, au-dessus ou au-dessous de la tête.'),
    },
    {
      icon: Keyboard,
      title: t('table.snake.ctl.keys.title', 'Borne / clavier'),
      body: t('table.snake.ctl.keys.body', 'Joystick, flèches ou ZQSD. Entrée / Espace : départ et pause. R : recommencer.'),
    },
    {
      icon: Gamepad2,
      title: t('table.snake.ctl.pad.title', 'Manette'),
      body: t('table.snake.ctl.pad.body', 'Croix ou stick pour tourner, A pour partir, Start pour la pause.'),
    },
  ];

  const items: { kind: number; title: string; body: string }[] = [
    { kind: GLASS, title: t('table.snake.legend.glass.title', 'Pinte'), body: t('table.snake.legend.glass.body', '+10 et un anneau de plus. Chaque pinte accélère le serpent.') },
    { kind: LEMON, title: t('table.snake.legend.lemon.title', 'Citron'), body: t('table.snake.legend.lemon.body', '+30 et deux anneaux de moins. Il ne reste que quelques secondes.') },
    { kind: SHOT, title: t('table.snake.legend.shot.title', 'Shot'), body: t('table.snake.legend.shot.body', '+50 et happy hour : tous les points comptent double pendant 8 s.') },
  ];

  return (
    <div className={`ss-root relative flex h-full w-full flex-col px-8 py-6 ${perf.reduced ? 'ss-reduced' : ''}`}>
      <HeaderBar
        title={
          <span className="ss-logo text-[40px] text-table-cyan">
            SNAKE <span className="text-table-magenta">&amp;</span> SHOTS
          </span>
        }
        left={<BackButton to="/table/games" label={t('table.games.title')} />}
      />

      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <div className="text-center text-[24px] text-table-ink-soft">
          {t('table.snake.tagline', 'Bois les pintes, évite ta propre queue, et ne rate pas les shots.')}
        </div>

        <h2 className="mt-6 text-center font-display text-[28px] uppercase tracking-[0.3em] text-table-cyan/85">
          {t('table.snake.chooseMode', 'Choisis ton comptoir')}
        </h2>

        <div className="mx-auto mt-5 grid w-full max-w-[1400px] grid-cols-2 gap-8 max-[1300px]:gap-4">
          {MODE_ORDER.map((id, idx) => {
            const mode = MODES[id];
            const best = getBestScore(id);
            const focused = idx === focus;
            return (
              <button
                key={id}
                type="button"
                onClick={() => play(id)}
                onPointerEnter={() => setFocus(idx)}
                className="flex flex-col items-center gap-4 rounded-3xl border-2 bg-[#0c0820]/90 px-6 py-6 text-center transition-transform duration-150 active:scale-[0.97]"
                style={{
                  borderColor: focused ? mode.accent : `${mode.accent}66`,
                  boxShadow: perf.reduced ? undefined : `0 0 ${focused ? 34 : 18}px ${mode.accent}${focused ? '55' : '22'}`,
                  transform: focused ? 'scale(1.02)' : undefined,
                }}
              >
                <div className="ss-logo text-[30px]" style={{ color: mode.accent }}>
                  {t(`table.snake.mode.${id}`, id.toUpperCase())}
                </div>
                <div className="text-[20px] text-table-ink-muted">{t(`table.snake.mode.${id}.sub`, MODE_SUBS[id])}</div>
                <BoardPreview accent={mode.accent} wrap={mode.wrap} />
                <div className="flex items-center gap-2 text-[22px] text-table-ink-soft">
                  <Trophy className="h-6 w-6 text-table-yellow" />
                  {best !== null
                    ? `${t('table.snake.best', 'Record de la table')} : ${formatScore(best)}`
                    : t('table.snake.noBest', 'Pas encore de record')}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mx-auto mt-6 grid w-full max-w-[1400px] grid-cols-3 gap-5">
          {items.map(({ kind, title, body }) => (
            <div key={kind} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-table-bg-elev/70 px-5 py-3">
              <img src={spriteUrl(kind)} alt="" className="h-12 w-12 shrink-0" />
              <div>
                <div className="font-display text-[22px] uppercase tracking-wider text-table-ink">{title}</div>
                <div className="text-[16px] leading-snug text-table-ink-soft">{body}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-4 gap-5 pt-5 max-[1300px]:grid-cols-2">
        {controls.map(({ icon: Icon, title, body }) => (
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
