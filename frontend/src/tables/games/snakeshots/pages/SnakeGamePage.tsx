/**
 * Page de partie de Snake & Shots : /table/games/snakeshots/:mode
 *
 * Partie solo, 100 % locale (aucun appel réseau, aucune session serveur) :
 * bandeau en haut (retour, mode, logo, score, record, vitesse, pause,
 * rejouer, son), plateau au centre, légende des consommables en bas.
 *
 * TACTILE UNIQUEMENT (ni clavier ni manette, comme Bar Mined) : une croix
 * directionnelle façon Bar Invaders dans la colonne de côté (à droite par
 * défaut, déplaçable à gauche, choix gardé par la dalle), et le glissé sur
 * le plateau en complément. Sur un poste de développement, la souris fait
 * les mêmes gestes (événements pointer).
 *
 * Classement du bar (toutes tables) : chaque partie part d'une graine
 * signée par le serveur (POST /public/snakeshots/deal) ; les virages sont
 * journalisés et envoyés en fin de partie avec le pseudo (demandé avant
 * CHAQUE partie, prérempli avec celui de la partie précédente, jamais
 * enregistré sur la dalle), le serveur rejoue
 * la partie et recompte le score (cf. backend/src/games/snakeshots). Sans
 * réseau, la partie se joue quand même, hors classement.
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
import { ArrowLeft, ArrowLeftRight, Gauge, User, Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { spriteUrl } from '../art/sprites';
import { createSnakeSfx, type SnakeSfx } from '../audio/snakeSfx';
import DirPad from '../components/DirPad';
import { SnakeRunner } from '../engine/snakeRunner';
import { useBarRecords } from '../../../hooks/useBarRecords';
import { formatScore } from '../lib/format';
import PseudoModal from '../components/PseudoModal';
import { isValidPseudo } from '../lib/pseudo';
import { recordsKey, snakeApi, type SnakeDeal, type SnakeRecordResult } from '../lib/snakeApi';
import { isModeId, MODES, type Mode } from '../lib/modes';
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
  logEntry,
  randomSeed,
  READY,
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
/** colonne de côté (score, records, croix) et écart avec le plateau (px CSS) */
const ASIDE_W = 440;
const ASIDE_GAP = 24;
/** bandeau du nom du jeu au-dessus du plateau (px CSS) */
const TITLE_H = 64;
/** côté de la croix directionnelle, gardé par la dalle */
const PAD_SIDE_KEY = 'snakeshots:padSide';

function readPadSide(): 'left' | 'right' {
  try {
    return window.localStorage.getItem(PAD_SIDE_KEY) === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

/** 'pseudo' : la fenêtre du pseudo est ouverte, avant chaque partie */
type Phase = 'pseudo' | 'ready' | 'playing' | 'paused' | 'dead';

interface Hud {
  score: number;
  glasses: number;
  length: number;
  speed: number;
}

interface Result {
  score: number;
  glasses: number;
}

/** envoi de la partie au classement du bar */
type Ranking =
  | { state: 'off'; reason: 'pseudo' | 'network' }
  | { state: 'sending' }
  | { state: 'done'; res: SnakeRecordResult }
  | { state: 'error' };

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

  const [phase, setPhaseState] = useState<Phase>('pseudo');
  const phaseRef = useRef<Phase>('pseudo');
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [hud, setHud] = useState<Hud>(() => hudOf(game));
  const [ranking, setRanking] = useState<Ranking | null>(null);
  // pseudo de cette visite seulement : jamais enregistré, effacé en quittant le jeu
  const [pseudo, setPseudo] = useState('');
  const ranked = isValidPseudo(pseudo);
  // classement du bar de ce mode : le premier, et la ligne du joueur s'il y figure
  const { items: barRecords, reload: reloadRecords } = useBarRecords(recordsKey(mode.id), 50);
  const barTop = barRecords[0] ?? null;
  const myRecord = ranked ? (barRecords.find((r) => r.pseudo.trim().toLowerCase() === pseudo.trim().toLowerCase()) ?? null) : null;
  /** graine signée de la partie en cours (null : partie hors classement) */
  const dealRef = useRef<SnakeDeal | null>(null);
  /** graine signée d'avance pour la partie suivante */
  const nextDealRef = useRef<SnakeDeal | null>(null);
  /** journal des virages acceptés (logEntry) */
  const logRef = useRef<number[]>([]);
  const [happyKey, setHappyKey] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [panel, setPanel] = useState(false);
  const [boardSize, setBoardSize] = useState<{ width: number; height: number } | null>(null);
  const [muted, setMuted] = useState(search.get('mute') === '1');
  const [padSide, setPadSide] = useState<'left' | 'right'>(readPadSide);
  const switchPadSide = () =>
    setPadSide((side) => {
      const next = side === 'left' ? 'right' : 'left';
      try {
        window.localStorage.setItem(PAD_SIDE_KEY, next);
      } catch {
        // stockage interdit : le choix vaut pour cette partie seulement
      }
      return next;
    });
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
      setHud(hudOf(game));
      setResult({ score: game.score, glasses: game.glasses });
      submitRun();
      setPhase('dead');
      setHappyKey(0);
      runner?.setHappy(false);
      sfx?.play('die');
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

  // ----- parties signées pour le classement du bar
  /** pose une graine sur la partie, tant qu'elle n'a pas commencé */
  const applyDeal = (deal: SnakeDeal | null, force = false) => {
    if (!force && (game.status !== READY || game.steps > 0)) return false;
    dealRef.current = deal;
    logRef.current = [];
    resetGame(game, deal ? deal.seed : randomSeed());
    runnerRef.current?.draw(1);
    return true;
  };

  /** demande une graine signée : posée sur la partie si elle attend, sinon gardée pour la suivante */
  const fetchDeal = () => {
    snakeApi
      .deal(mode.id)
      .then((deal) => {
        if (dealRef.current === null && (phaseRef.current === 'ready' || phaseRef.current === 'pseudo') && applyDeal(deal)) return;
        nextDealRef.current = deal;
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    fetchDeal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitRun = () => {
    const deal = dealRef.current;
    if (!ranked) {
      setRanking({ state: 'off', reason: 'pseudo' });
      return;
    }
    if (!deal) {
      setRanking({ state: 'off', reason: 'network' });
      return;
    }
    if (game.score <= 0) {
      setRanking(null);
      return;
    }
    setRanking({ state: 'sending' });
    snakeApi
      .submit({ mode: mode.id, seed: deal.seed, ticket: deal.ticket, log: logRef.current.slice(), pseudo })
      .then((res) => {
        setRanking({ state: 'done', res });
        if (res.improved && res.rank === 1) sfxRef.current?.play('record');
        void reloadRecords();
      })
      .catch(() => setRanking({ state: 'error' }));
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
        // taille de mise en page (insensible à un transform: scale d'un parent)
        setBoardSize(
          runner.resize(
            main.clientWidth - ASIDE_W - ASIDE_GAP - FRAME_PAD * 2,
            main.clientHeight - TITLE_H - FRAME_PAD * 2,
          ),
        );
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
    if (!nextDealRef.current) fetchDeal();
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
    const next = nextDealRef.current;
    nextDealRef.current = null;
    applyDeal(next, true);
    if (!next) fetchDeal();
    runnerRef.current?.setHappy(false);
    runnerRef.current?.draw(1);
    setHud(hudOf(game));
    setHappyKey(0);
    setResult(null);
    setRanking(null);
    setPanel(false);
    setPhase('pseudo');
  };

  /** pseudo validé : la partie attend le premier virage */
  const onPseudo = (value: string) => {
    setPseudo(value);
    setPhase('ready');
  };

  const armed = () => performance.now() >= panelArmedAt.current;

  const onDir = (d: Dir) => {
    const p = phaseRef.current;
    if (p === 'dead' || p === 'paused' || p === 'pseudo') return;
    const entry = logEntry(game, d);
    if (queueDir(game, d)) logRef.current.push(entry);
    if (p === 'ready') {
      start(game); // même un appui à contre-sens lance la partie
      begin();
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
    if (swipe.current?.id === e.pointerId) swipe.current = null;
  };

  const onBoardCancel = () => {
    swipe.current = null;
  };

  /** tout toucher sur la page : réveille le compte à rebours d'abandon et l'audio */
  const onAnyTouch = () => {
    bump();
    sfxRef.current?.unlock();
  };

  /**
   * Boutons de la partie déclenchés à l'APPUI (pointerdown), pas au clic :
   * juste après un glissé sur le plateau, Chrome avale le « click » d'un
   * toucher rapide (tap qui arrête un fling). Le joueur qui glisse puis
   * appuie aussitôt sur Pause serait ignoré.
   */
  const press = (fn: () => void) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    fn();
  };

  /** le panneau de fin vient d'apparaître : un toucher trop rapide est ignoré */
  const whenArmed = (fn: () => void) => () => {
    if (armed()) fn();
  };

  const modeName = t(`table.snake.mode.${mode.id}`, mode.id);
  const happy = happyKey > 0 && phase !== 'dead';
  const frameH = boardSize ? boardSize.height + FRAME_PAD * 2 : undefined;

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
      {/* ----- bandeau : retour, mode, réglages */}
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onPointerDown={press(backToLobby)}
            aria-label={t('table.snake.modes', 'Modes')}
            className="flex h-[64px] items-center gap-2.5 rounded-full border border-white/15 bg-table-bg-elev/85 px-6 font-display text-lg uppercase tracking-wider text-table-ink active:scale-95"
          >
            <ArrowLeft className="h-6 w-6" />
            {t('table.snake.modes', 'Modes')}
          </button>
          <div
            className="whitespace-nowrap rounded-full border-2 px-5 py-2 font-display text-2xl uppercase tracking-wider"
            style={{ borderColor: mode.accent, color: mode.accent }}
          >
            {modeName}
          </div>
          {ranked && (
            <div className="flex items-center gap-2 whitespace-nowrap px-2 text-[20px] text-table-ink-soft">
              <User className="h-5 w-5 text-table-cyan" />
              {pseudo}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onPointerDown={press(switchPadSide)}
            className="flex h-[64px] items-center gap-2.5 rounded-full border border-white/15 bg-table-bg-elev/85 px-6 font-display text-lg uppercase tracking-wider text-table-ink-soft active:scale-95"
          >
            <ArrowLeftRight className="h-5 w-5" />
            {padSide === 'right' ? t('table.snake.padLeft', 'Croix à gauche') : t('table.snake.padRight', 'Croix à droite')}
          </button>
          <button
            type="button"
            onPointerDown={press(onPause)}
            disabled={phase !== 'playing' && phase !== 'paused'}
            aria-label={t('table.snake.pause', 'Pause')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95 disabled:opacity-40"
          >
            {phase === 'paused' ? <Play className="h-7 w-7" /> : <Pause className="h-7 w-7" />}
          </button>
          <button
            type="button"
            onPointerDown={press(onRestart)}
            aria-label={t('table.snake.restart', 'Rejouer')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            <RotateCcw className="h-7 w-7" />
          </button>
          <button
            type="button"
            onPointerDown={press(() => setMuted((m) => !m))}
            aria-label="son"
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            {muted ? <VolumeX className="h-7 w-7" /> : <Volume2 className="h-7 w-7" />}
          </button>
        </div>
      </header>

      <main ref={mainRef} className="relative mt-3 flex min-h-0 flex-1 items-center justify-center">
        <div className={`flex items-start ${padSide === 'left' ? 'flex-row-reverse' : ''}`} style={{ gap: ASIDE_GAP }}>
          {/* ----- nom du jeu, puis le plateau */}
          <div className="flex flex-col items-center">
            <h1 className="ss-logo flex items-center whitespace-nowrap text-[34px] text-table-cyan" style={{ height: TITLE_H }}>
              SNAKE&nbsp;<span className="text-table-magenta">&amp;</span>&nbsp;SHOTS
            </h1>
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
                      {t('table.snake.readyHint', 'Appuie sur une flèche de la croix pour partir')}
                    </div>
                    <div className="text-[18px] text-table-ink-muted">
                      {t('table.snake.readySwipe', 'ou glisse le doigt sur le plateau')}
                    </div>
                  </div>
                </div>
              )}

              {/* pause */}
              {phase === 'paused' && (
                // toucher hors des boutons du panneau : reprise
                <div
                  className="absolute inset-0 z-10 flex items-center justify-center rounded-[18px] bg-black/55"
                  onPointerDown={(e) => {
                    if (!(e.target as HTMLElement).closest('button')) resume();
                  }}
                >
                  <div className="ss-pop flex flex-col items-center gap-5 rounded-3xl border-2 border-table-yellow bg-[#0c0820]/95 px-14 py-9 text-center">
                    <div className="ss-logo text-[40px] text-table-yellow">{t('table.snake.paused', 'Pause')}</div>
                    <div className="flex gap-4">
                      <ArcadeButton variant="accent" size="xl" icon={<Play className="h-7 w-7" />} onPointerDown={press(resume)}>
                        {t('table.snake.resume', 'Reprendre')}
                      </ArcadeButton>
                      <ArcadeButton variant="ghost" size="xl" icon={<RotateCcw className="h-7 w-7" />} onPointerDown={press(restart)}>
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
                    <RankingLine ranking={ranking} />
                    <div className="mt-2 flex gap-4">
                      <ArcadeButton variant="accent" size="xl" icon={<RotateCcw className="h-7 w-7" />} onPointerDown={press(whenArmed(restart))}>
                        {t('table.snake.restart', 'Rejouer')}
                      </ArcadeButton>
                      <ArcadeButton variant="ghost" size="xl" onPointerDown={press(whenArmed(backToLobby))}>
                        {t('table.snake.modes', 'Modes')}
                      </ArcadeButton>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ----- colonne de côté, alignée sur le plateau : score, records, bonus, croix */}
          <aside className="flex shrink-0 flex-col gap-3" style={{ width: ASIDE_W, height: frameH, marginTop: TITLE_H }}>
            <div className="rounded-2xl border border-white/10 bg-table-bg-elev/70 px-5 py-4">
              <div className="flex items-end justify-between">
                <div className="leading-none">
                  <div className="mb-2 text-[14px] uppercase tracking-[0.25em] text-table-ink-muted">{t('table.snake.score', 'Score')}</div>
                  <div className="ss-led text-[34px]">{formatScore(hud.score)}</div>
                </div>
                <div className="flex items-center gap-1.5 pb-1 text-[20px] text-table-ink-soft" title={t('table.snake.speed', 'Vitesse')}>
                  <Gauge className="h-6 w-6 text-table-cyan" />
                  {t('table.snake.speedShort', 'Vitesse')} {hud.speed}
                </div>
              </div>
              <div className="mt-3 flex flex-col gap-1.5 border-t border-white/10 pt-3 text-[19px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-table-ink-muted">
                    <Trophy className="h-5 w-5 text-table-yellow" />
                    {t('table.snake.barBest', 'Record du bar')}
                  </span>
                  <span className="truncate text-table-ink">
                    {barTop ? `${barTop.pseudo} · ${formatScore(barTop.score)}` : '------'}
                  </span>
                </div>
                {ranked && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-table-ink-muted">
                      <User className="h-5 w-5 text-table-cyan" />
                      {t('table.snake.myBest', 'Ton record')}
                    </span>
                    <span className="text-table-ink">
                      {myRecord ? `${formatScore(myRecord.score)} · ${myRecord.rank}${t('table.snake.rankSuffix', 'e')}` : '------'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {happy ? (
              <div key={happyKey} className="ss-pop flex flex-col gap-2 rounded-2xl border-2 border-table-magenta bg-black/60 px-5 py-3">
                <div className="flex items-center gap-2 whitespace-nowrap font-display text-[24px] uppercase tracking-[0.15em] text-table-magenta">
                  <img src={spriteUrl(SHOT)} alt="" className="h-8 w-8" />
                  {t('table.snake.happy', 'Happy hour · points ×2')}
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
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
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-table-bg-elev/70 px-3 py-3">
                {legend.map(({ kind, label }) => (
                  <span key={kind} className="flex flex-col items-center gap-1 text-center text-[15px] leading-tight text-table-ink-soft">
                    <img src={spriteUrl(kind)} alt="" className="h-9 w-9" />
                    {label}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-auto flex justify-center">
              <DirPad color={mode.accent} onDir={onDir} disabled={phase === 'dead' || phase === 'paused' || phase === 'pseudo'} />
            </div>
          </aside>
        </div>
      </main>

      {/* pseudo, avant chaque partie : c'est sous ce nom qu'elle entre au classement du bar.
          Rendue seulement pendant la saisie : retirée d'un coup à la validation, sans
          fondu qui intercepterait le premier toucher sur la croix. */}
      {phase === 'pseudo' && <PseudoModal open initial={pseudo} onSubmit={onPseudo} onClose={backToLobby} />}
    </div>
  );
}

/** ligne « classement du bar » du panneau de fin */
function RankingLine({ ranking }: { ranking: Ranking | null }) {
  const t = useT();
  if (!ranking) return null;
  const rank = (n: number) => `${n}${t('table.snake.rankSuffix', 'e')}`;
  switch (ranking.state) {
    case 'sending':
      return <div className="text-xl text-table-ink-muted">{t('table.snake.rank.sending', 'Envoi au classement du bar…')}</div>;
    case 'error':
      return <div className="text-xl text-table-ink-muted">{t('table.snake.rank.error', 'Classement indisponible : partie non classée')}</div>;
    case 'off':
      return (
        <div className="text-xl text-table-ink-muted">
          {ranking.reason === 'pseudo'
            ? t('table.snake.rank.noPseudo', 'Partie sans pseudo : hors classement du bar')
            : t('table.snake.rank.offline', 'Partie hors classement (serveur injoignable)')}
        </div>
      );
    case 'done': {
      const { res } = ranking;
      if (res.improved && res.rank === 1) {
        return (
          <div className="ss-pop font-display text-3xl uppercase tracking-wider text-table-yellow">
            {t('table.snake.rank.barRecord', 'Nouveau record du bar !')}
          </div>
        );
      }
      if (res.improved) {
        return (
          <div className="ss-pop font-display text-3xl uppercase tracking-wider text-table-yellow">
            {t('table.snake.rank.newBest', 'Nouveau record perso · {rank} du bar').replace('{rank}', rank(res.rank))}
          </div>
        );
      }
      return (
        <div className="text-xl text-table-ink-muted">
          {t('table.snake.rank.kept', 'Ton record : {best} · {rank} du bar')
            .replace('{best}', String(res.best))
            .replace('{rank}', rank(res.rank))}
        </div>
      );
    }
  }
}
