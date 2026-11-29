/**
 * Page de partie de Snake & Shots : /table/games/snakeshots/:mode
 *
 * Partie solo, 100 % locale (aucun appel réseau, aucune session serveur) :
 * bandeau en haut (retour, mode, logo, score, record, vitesse, pause,
 * rejouer, son), plateau au centre, légende des consommables en bas.
 *
 * Commandes :
 *   - clavier / joystick de borne : flèches, ZQSD ou WASD ; Entrée / Espace =
 *     départ, pause, reprise, rejouer ; P / Échap = pause ; R = recommencer ;
 *     Retour arrière = choix du mode ;
 *   - manette USB : croix ou stick, A = départ / pause / rejouer, Start = pause ;
 *   - tactile / souris : glisser sur le plateau (on peut enchaîner les
 *     virages sans lever le doigt), ou toucher / cliquer d'un côté de la tête.
 *
 * React ne se redessine que sur un ÉVÉNEMENT de jeu (verre bu, bonus, fin) :
 * le serpent lui-même est peint par SnakeRunner sur un canevas.
 *
 * La route est en « plein écran » dans TableLayout (pas de veille en pleine
 * partie) : une dalle abandonnée revient d'elle-même au choix du mode après
 * IDLE_MS sans aucune entrée. Options : ?mute=1 (sans son).
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Gauge, Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { spriteUrl } from '../art/sprites';
import { createSnakeSfx, type SnakeSfx } from '../audio/snakeSfx';
import { SnakeRunner } from '../engine/snakeRunner';
import { formatScore, getBestScore, submitScore } from '../lib/bestScores';
import { isTypingTarget, keyToAction, keyToDir } from '../lib/keys';
import { isModeId, MODES, type Mode } from '../lib/modes';
import { usePadInput, type PadButton } from '../lib/padInput';
import {
  DOWN,
  EV_DIE,
  EV_EXPIRE,
  EV_GLASS,
  EV_HAPPY_END,
  EV_LEMON,
  EV_SHOT,
  EV_SPAWN_BONUS,
  GLASS,
  LEFT,
  LEMON,
  PLAYING,
  RIGHT,
  RULES,
  SHOT,
  UP,
  createGame,
  headCell,
  queueDir,
  resetGame,
  speedLevel,
  start,
  type Dir,
  type SnakeGame,
} from '../lib/snakeEngine';
import '../snake.css';

const LOBBY_PATH = '/table/games/snakeshots';
/** sans aucune entrée pendant ce temps, retour au choix du mode */
const IDLE_MS = 5 * 60_000;
/** délai avant le panneau de fin : le joueur voit d'abord le serpent écrasé */
const END_PANEL_MS = 900;
/** le panneau de fin ignore les entrées un court instant (pas de « rejouer » involontaire) */
const END_PANEL_ARM_MS = 600;
/** distance de glissé (px) qui vaut un virage */
const SWIPE_PX = 28;
/** marge intérieure du cadre néon (px CSS), cf. .ss-frame */
const FRAME_PAD = 10;

type Phase = 'ready' | 'playing' | 'paused' | 'dead';

interface Hud {
  score: number;
  glasses: number;
  length: number;
  speed: number;
}

interface Result {
  score: number;
  glasses: number;
  record: boolean;
}

function hudOf(g: SnakeGame): Hud {
  return { score: g.score, glasses: g.glasses, length: g.length, speed: speedLevel(g) };
}

export default function SnakeGamePage() {
  const { mode } = useParams();
  if (!isModeId(mode)) return <Navigate to={LOBBY_PATH} replace />;
  return <SnakeShots key={mode} mode={MODES[mode]} />;
}

function SnakeShots({ mode }: { mode: Mode }) {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [search] = useSearchParams();

  const [game] = useState(() => createGame(mode.wrap));
  const runnerRef = useRef<SnakeRunner | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const bgRef = useRef<HTMLCanvasElement | null>(null);
  const fgRef = useRef<HTMLCanvasElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [phase, setPhaseState] = useState<Phase>('ready');
  const phaseRef = useRef<Phase>('ready');
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [hud, setHud] = useState<Hud>(() => hudOf(game));
  const [best, setBest] = useState<number | null>(() => getBestScore(mode.id));
  const [happyKey, setHappyKey] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [panel, setPanel] = useState(false);
  const [boardSize, setBoardSize] = useState<{ width: number; height: number } | null>(null);
  const [muted, setMuted] = useState(search.get('mute') === '1');
  const panelArmedAt = useRef(0);
  const panelTimer = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);

  // ----- son
  const sfxRef = useRef<SnakeSfx | null>(null);
  useEffect(() => {
    const sfx = createSnakeSfx();
    sfxRef.current = sfx;
    return () => {
      sfx.dispose();
      sfxRef.current = null;
    };
  }, []);
  useEffect(() => {
    sfxRef.current?.setMuted(muted);
  }, [muted]);

  // ----- retour automatique d'une dalle abandonnée
  const backToLobby = useCallback(() => navigate(LOBBY_PATH), [navigate]);
  const bump = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(backToLobby, IDLE_MS);
  }, [backToLobby]);
  useEffect(() => {
    bump();
    return () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (panelTimer.current) window.clearTimeout(panelTimer.current);
    };
  }, [bump]);

  // ----- événements du moteur (appelés depuis la boucle, hors rendu React)
  const onEventsRef = useRef<(ev: number) => void>(() => {});
  onEventsRef.current = (ev: number) => {
    const sfx = sfxRef.current;
    const runner = runnerRef.current;
    if (ev & EV_DIE) {
      const record = submitScore(mode.id, game.score);
      if (record) setBest(game.score);
      setHud(hudOf(game));
      setResult({ score: game.score, glasses: game.glasses, record });
      setPhase('dead');
      setHappyKey(0);
      runner?.setHappy(false);
      sfx?.play('die');
      if (record) sfx?.play('record');
      panelTimer.current = window.setTimeout(() => {
        panelArmedAt.current = performance.now() + END_PANEL_ARM_MS;
        setPanel(true);
      }, END_PANEL_MS);
      return;
    }
    if (ev & EV_SHOT) {
      runner?.setHappy(true);
      setHappyKey((k) => k + 1);
      sfx?.play('shot');
    } else if (ev & EV_LEMON) sfx?.play('lemon');
    else if (ev & EV_GLASS) sfx?.play('glass');
    if (ev & EV_HAPPY_END) {
      runner?.setHappy(false);
      setHappyKey(0);
      sfx?.play('happyEnd');
    }
    if (ev & EV_SPAWN_BONUS && !(ev & (EV_SHOT | EV_LEMON))) sfx?.play('bonus');
    else if (ev & EV_EXPIRE && !(ev & (EV_GLASS | EV_SHOT | EV_LEMON))) sfx?.play('expire');
    if (ev & (EV_GLASS | EV_LEMON | EV_SHOT)) setHud(hudOf(game));
  };

  // ----- moteur de rendu
  useEffect(() => {
    if (!bgRef.current || !fgRef.current) return;
    const runner = new SnakeRunner(bgRef.current, fgRef.current, game, {
      smooth: !perf.reduced,
      onEvents: (ev) => onEventsRef.current(ev),
    });
    runnerRef.current = runner;
    const main = mainRef.current;
    let ro: ResizeObserver | null = null;
    if (main) {
      const fit = () => {
        const r = main.getBoundingClientRect();
        setBoardSize(runner.resize(r.width - FRAME_PAD * 2, r.height - FRAME_PAD * 2));
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(main);
    }
    return () => {
      ro?.disconnect();
      runner.destroy();
      runnerRef.current = null;
    };
  }, [game, perf.reduced]);

  // ----- déroulé de la partie
  const begin = () => {
    if (game.status !== PLAYING) return;
    setPhase('playing');
    sfxRef.current?.play('start');
    runnerRef.current?.play();
  };

  const pause = () => {
    if (phaseRef.current !== 'playing') return;
    runnerRef.current?.stop();
    setPhase('paused');
    sfxRef.current?.play('pause');
  };

  const resume = () => {
    if (phaseRef.current !== 'paused') return;
    setPhase('playing');
    runnerRef.current?.play();
  };

  const restart = () => {
    if (panelTimer.current) window.clearTimeout(panelTimer.current);
    runnerRef.current?.stop();
    resetGame(game);
    runnerRef.current?.setHappy(false);
    runnerRef.current?.draw(1);
    setHud(hudOf(game));
    setHappyKey(0);
    setResult(null);
    setPanel(false);
    setPhase('ready');
  };

  const armed = () => performance.now() >= panelArmedAt.current;

  const onDir = (d: Dir) => {
    const p = phaseRef.current;
    if (p === 'dead' || p === 'paused') return;
    queueDir(game, d);
    if (p === 'ready') {
      start(game); // même un appui à contre-sens lance la partie
      begin();
    }
  };

  const onConfirm = () => {
    switch (phaseRef.current) {
      case 'ready':
        start(game);
        begin();
        break;
      case 'playing':
        pause();
        break;
      case 'paused':
        resume();
        break;
      case 'dead':
        if (panel && armed()) restart();
        break;
    }
  };

  const onPause = () => {
    if (phaseRef.current === 'playing') pause();
    else if (phaseRef.current === 'paused') resume();
  };

  const onRestart = () => {
    if (phaseRef.current === 'dead' && !(panel && armed())) return;
    restart();
  };

  // ----- clavier / joystick de borne
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const d = keyToDir(e.code);
    if (d !== null) {
      e.preventDefault();
      if (e.repeat) return;
      bump();
      sfxRef.current?.unlock();
      onDir(d);
      return;
    }
    const action = keyToAction(e.code);
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    bump();
    sfxRef.current?.unlock();
    if (action === 'confirm') onConfirm();
    else if (action === 'pause') onPause();
    else if (action === 'restart') onRestart();
    else backToLobby();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ----- manette USB
  usePadInput({
    onDir: (d) => {
      bump();
      onDir(d);
    },
    onButton: (b: PadButton) => {
      bump();
      if (b === 'action') onConfirm();
      else if (b === 'start') onPause();
      else backToLobby();
    },
  });

  // ----- onglet masqué / fenêtre quittée : pause automatique
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) pauseRef.current();
    };
    const onBlur = () => pauseRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // ----- tactile / souris sur le plateau
  const swipe = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);

  const onBoardDown = (e: PointerEvent<HTMLDivElement>) => {
    if (swipe.current) return;
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onBoardMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) < SWIPE_PX && Math.abs(dy) < SWIPE_PX) return;
    s.moved = true;
    s.x = e.clientX;
    s.y = e.clientY;
    onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP);
  };

  const onBoardUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    if (s.moved) return;
    const p = phaseRef.current;
    if (p === 'paused') {
      resume();
      return;
    }
    if (p === 'dead' || !boardRef.current) return;
    // toucher / clic : direction donnée par la position par rapport à la tête
    const rect = boardRef.current.getBoundingClientRect();
    const head = headCell(game);
    const hx = rect.left + ((head % game.cols) + 0.5) * (rect.width / game.cols);
    const hy = rect.top + (Math.floor(head / game.cols) + 0.5) * (rect.height / game.rows);
    const dx = e.clientX - hx;
    const dy = e.clientY - hy;
    onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP);
  };

  const onBoardCancel = () => {
    swipe.current = null;
  };

  /** tout toucher sur la page : réveille le compte à rebours d'abandon et l'audio */
  const onAnyTouch = () => {
    bump();
    sfxRef.current?.unlock();
  };

  /** le panneau de fin vient d'apparaître : un toucher trop rapide est ignoré */
  const whenArmed = (fn: () => void) => () => {
    if (armed()) fn();
  };

  const modeName = t(`table.snake.mode.${mode.id}`, mode.id);
  const happy = happyKey > 0 && phase !== 'dead';

  const legend: { kind: number; label: string }[] = [
    { kind: GLASS, label: t('table.snake.item.glass', '+10 · grandit') },
    { kind: LEMON, label: t('table.snake.item.lemon', '+30 · raccourcit') },
    { kind: SHOT, label: t('table.snake.item.shot', '+50 · happy hour ×2') },
  ];

  return (
    <div
      className={`ss-root relative flex h-full w-full flex-col overflow-hidden px-8 py-5 ${perf.reduced ? 'ss-reduced' : ''}`}
      onPointerDownCapture={onAnyTouch}
    >
      {/* ----- bandeau */}
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={backToLobby}
            aria-label={t('table.snake.modes', 'Modes')}
            className="flex h-[64px] items-center gap-2.5 rounded-full border border-white/15 bg-table-bg-elev/85 px-6 font-display text-lg uppercase tracking-wider text-table-ink active:scale-95 max-[1300px]:px-5"
          >
            <ArrowLeft className="h-6 w-6" />
            <span className="max-[1300px]:hidden">{t('table.snake.modes', 'Modes')}</span>
          </button>
          <div
            className="whitespace-nowrap rounded-full border-2 px-5 py-2 font-display text-2xl uppercase tracking-wider"
            style={{ borderColor: mode.accent, color: mode.accent }}
          >
            {modeName}
          </div>
        </div>

        {happy ? (
          <div
            key={happyKey}
            className="ss-pop flex min-w-[360px] flex-col items-center gap-1.5 rounded-2xl border-2 border-table-magenta bg-black/60 px-6 py-2"
          >
            <div className="flex items-center gap-2 whitespace-nowrap font-display text-2xl uppercase tracking-[0.2em] text-table-magenta">
              <img src={spriteUrl(SHOT)} alt="" className="h-7 w-7" />
              {t('table.snake.happy', 'Happy hour · points ×2')}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="ss-happy-bar h-full w-full rounded-full bg-table-magenta"
                style={
                  {
                    '--ss-happy-ms': `${RULES.happyMs}ms`,
                    animationPlayState: phase === 'paused' ? 'paused' : 'running',
                  } as CSSProperties
                }
              />
            </div>
          </div>
        ) : (
          <h1 className="ss-logo whitespace-nowrap text-center text-[30px] text-table-cyan max-[1500px]:hidden">
            SNAKE <span className="text-table-magenta">&amp;</span> SHOTS
          </h1>
        )}

        <div className="flex items-center gap-3 text-[24px]">
          <div className="flex flex-col items-end leading-none" title={t('table.snake.score', 'Score')}>
            <span className="mb-1 text-[13px] uppercase tracking-[0.25em] text-table-ink-muted">{t('table.snake.score', 'Score')}</span>
            <span className="ss-led">{formatScore(hud.score)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[18px] text-table-ink-soft" title={t('table.snake.best', 'Record de la table')}>
            <Trophy className="h-5 w-5 text-table-yellow" />
            {best !== null ? formatScore(best) : '------'}
          </div>
          <div className="flex items-center gap-1.5 text-[18px] text-table-ink-soft" title={t('table.snake.speed', 'Vitesse')}>
            <Gauge className="h-5 w-5 text-table-cyan" />
            {hud.speed}
          </div>
          <button
            type="button"
            onClick={onPause}
            disabled={phase !== 'playing' && phase !== 'paused'}
            aria-label={t('table.snake.pause', 'Pause')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95 disabled:opacity-40"
          >
            {phase === 'paused' ? <Play className="h-7 w-7" /> : <Pause className="h-7 w-7" />}
          </button>
          <button
            type="button"
            onClick={onRestart}
            aria-label={t('table.snake.restart', 'Rejouer')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            <RotateCcw className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label="son"
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            {muted ? <VolumeX className="h-7 w-7" /> : <Volume2 className="h-7 w-7" />}
          </button>
        </div>
      </header>

      {/* ----- plateau */}
      <main ref={mainRef} className="relative mt-4 flex min-h-0 flex-1 items-center justify-center">
        <div
          className={`ss-frame ${happy ? 'ss-happy' : ''} ${phase === 'dead' ? 'ss-dead ss-shake' : ''}`}
          style={{ visibility: boardSize ? 'visible' : 'hidden' }}
        >
          <div
            ref={boardRef}
            className="ss-board"
            style={boardSize ?? undefined}
            onPointerDown={onBoardDown}
            onPointerMove={onBoardMove}
            onPointerUp={onBoardUp}
            onPointerCancel={onBoardCancel}
            onContextMenu={(e) => e.preventDefault()}
          >
            <canvas ref={bgRef} />
            <canvas ref={fgRef} />
          </div>
          {phase === 'dead' && <div className="ss-flash" />}

          {/* prêt : les touchers traversent l'encart et arrivent au plateau */}
          {phase === 'ready' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="ss-pop flex flex-col items-center gap-3 rounded-3xl border-2 border-table-cyan/70 bg-black/70 px-12 py-7 text-center">
                <div className="ss-logo text-[30px] text-table-cyan">{t('table.snake.ready', 'Prêt ?')}</div>
                <div className="text-[22px] text-table-ink-soft">
                  {t('table.snake.readyHint', 'Glisse le doigt, ou flèches / ZQSD pour partir')}
                </div>
                <div className="text-[18px] text-table-ink-muted">
                  {t('table.snake.readyKeys', 'Entrée / Espace : départ et pause')}
                </div>
              </div>
            </div>
          )}

          {/* pause */}
          {phase === 'paused' && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[18px] bg-black/55">
              <div className="ss-pop flex flex-col items-center gap-5 rounded-3xl border-2 border-table-yellow bg-[#0c0820]/95 px-14 py-9 text-center">
                <div className="ss-logo text-[40px] text-table-yellow">{t('table.snake.paused', 'Pause')}</div>
                <div className="flex gap-4">
                  <ArcadeButton variant="accent" size="xl" icon={<Play className="h-7 w-7" />} onClick={resume}>
                    {t('table.snake.resume', 'Reprendre')}
                  </ArcadeButton>
                  <ArcadeButton variant="ghost" size="xl" icon={<RotateCcw className="h-7 w-7" />} onClick={restart}>
                    {t('table.snake.restart', 'Rejouer')}
                  </ArcadeButton>
                </div>
              </div>
            </div>
          )}

          {/* fin de partie */}
          {panel && result && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[18px] bg-black/55">
              <div className="ss-pop flex min-w-[640px] flex-col items-center gap-5 rounded-3xl border-2 border-table-red bg-[#0c0820]/95 px-14 py-10 text-center">
                <div className="ss-logo text-[40px] text-table-red">{t('table.snake.over', 'Dernière tournée !')}</div>
                <div className="text-[26px] text-table-ink-soft">
                  {t('table.snake.overSub', '{score} points · {glasses} verres')
                    .replace('{score}', String(result.score))
                    .replace('{glasses}', String(result.glasses))}
                </div>
                {result.record ? (
                  <div className="ss-pop font-display text-3xl uppercase tracking-wider text-table-yellow">
                    {t('table.snake.newRecord', 'Nouveau record de la table !')}
                  </div>
                ) : best !== null ? (
                  <div className="text-xl text-table-ink-muted">
                    {t('table.snake.best', 'Record de la table')} : {best}
                  </div>
                ) : null}
                <div className="mt-2 flex gap-4">
                  <ArcadeButton variant="accent" size="xl" icon={<RotateCcw className="h-7 w-7" />} onClick={whenArmed(restart)}>
                    {t('table.snake.restart', 'Rejouer')}
                  </ArcadeButton>
                  <ArcadeButton variant="ghost" size="xl" onClick={whenArmed(backToLobby)}>
                    {t('table.snake.modes', 'Modes')}
                  </ArcadeButton>
                </div>
                <div className="text-[16px] text-table-ink-muted">{t('table.snake.overKeys', 'Entrée : rejouer · Retour arrière : modes')}</div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ----- légende */}
      <footer className="mt-3 flex shrink-0 items-center justify-center gap-8 whitespace-nowrap text-[18px] text-white/60 max-[1300px]:gap-5 max-[1300px]:text-[15px]">
        {legend.map(({ kind, label }) => (
          <span key={kind} className="flex items-center gap-2">
            <img src={spriteUrl(kind)} alt="" className="h-7 w-7" />
            {label}
          </span>
        ))}
        <span className="text-white/40 max-[1300px]:hidden">·</span>
        <span className="max-[1300px]:hidden">{t('table.snake.hint', 'Glisser ou toucher à côté de la tête pour tourner')}</span>
      </footer>
    </div>
  );
}
