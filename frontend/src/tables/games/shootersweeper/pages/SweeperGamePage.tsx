/**
 * Page de partie de Shooter Sweeper : /table/games/shootersweeper/:level
 *
 * Partie solo, 100 % locale (aucun appel réseau, aucune session serveur) :
 * bandeau en haut (retour, niveau, logo, shots restants, chrono, rejouer,
 * mode drapeau, son), grille au centre, rappel des commandes en bas.
 *
 * Rendu événementiel : rien ne se redessine entre deux coups, sauf le chrono
 * (1 fois par seconde, pendant la partie seulement).
 *
 * La route est en « plein écran » dans TableLayout (veille coupée pendant la
 * partie) : une dalle abandonnée revient d'elle-même au choix du niveau après
 * IDLE_MS sans aucune entrée, puis le lobby repasse en veille normalement.
 *
 * Options : ?mute=1 (sans son).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Flag, Shovel, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { createSweeperSfx, type SweeperSfx } from '../audio/sweeperSfx';
import SweeperBoard from '../components/SweeperBoard';
import { ShotIcon } from '../components/SweeperIcons';
import SweeperTimer from '../components/SweeperTimer';
import { useSweeperInput, type SweeperAction } from '../hooks/useSweeperInput';
import { formatTime, getBestTime, submitTime } from '../lib/bestTimes';
import { isLevelId, LEVELS, type Level } from '../lib/levels';
import { createBoard, reveal, toggleFlag, type Board } from '../lib/sweeperEngine';
import '../sweeper.css';

const LOBBY_PATH = '/table/games/shootersweeper';
/** sans aucune entrée pendant ce temps, retour au choix du niveau */
const IDLE_MS = 5 * 60_000;
/** délai avant le panneau de fin : le joueur voit d'abord la grille dévoilée */
const END_PANEL_MS = { won: 700, lost: 1200 } as const;
/** le panneau de fin ignore les entrées un court instant (pas de « rejouer » involontaire) */
const END_PANEL_ARM_MS = 600;

interface Result {
  won: boolean;
  ms: number;
  record: boolean;
}

export default function SweeperGamePage() {
  const { level: levelParam } = useParams();
  if (!isLevelId(levelParam)) return <Navigate to={LOBBY_PATH} replace />;
  return <SweeperGame key={levelParam} level={LEVELS[levelParam]} />;
}

function SweeperGame({ level }: { level: Level }) {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [search] = useSearchParams();

  const newBoard = useCallback(() => createBoard(level.cols, level.rows, level.mines), [level]);
  const center = Math.floor(level.rows / 2) * level.cols + Math.floor(level.cols / 2);

  const [board, setBoard] = useState<Board>(newBoard);
  const [cursor, setCursor] = useState(center);
  const [showCursor, setShowCursor] = useState(false);
  const [flagMode, setFlagMode] = useState(false);
  const [muted, setMuted] = useState(search.get('mute') === '1');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [endedAt, setEndedAt] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [panel, setPanel] = useState(false);
  const panelArmedAt = useRef(0);
  const panelTimer = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);
  const [best, setBest] = useState<number | null>(() => getBestTime(level.id));

  // ----- son
  const sfxRef = useRef<SweeperSfx | null>(null);
  useEffect(() => {
    const sfx = createSweeperSfx();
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

  // ----- partie
  const restart = useCallback(() => {
    if (panelTimer.current) window.clearTimeout(panelTimer.current);
    setBoard(newBoard());
    setStartedAt(null);
    setEndedAt(null);
    setResult(null);
    setPanel(false);
  }, [newBoard]);

  /** applique un nouveau plateau : sons, chrono, fin de partie */
  function apply(prev: Board, next: Board) {
    if (next === prev) return;
    const now = performance.now();
    const sfx = sfxRef.current;
    const start = startedAt ?? (next.placed ? now : null);
    if (startedAt === null && start !== null) setStartedAt(start);
    setBoard(next);

    if (next.status === 'won' || next.status === 'lost') {
      const won = next.status === 'won';
      const ms = start === null ? 0 : now - start;
      const record = won ? submitTime(level.id, ms) : false;
      if (record) setBest(ms);
      setEndedAt(now);
      setResult({ won, ms, record });
      sfx?.play(won ? 'win' : 'boom');
      panelTimer.current = window.setTimeout(() => {
        panelArmedAt.current = performance.now() + END_PANEL_ARM_MS;
        setPanel(true);
      }, won ? END_PANEL_MS.won : END_PANEL_MS.lost);
      return;
    }
    if (next.cell !== prev.cell) {
      if (next.flags !== prev.flags && next.opened === prev.opened) sfx?.play(next.flags > prev.flags ? 'flag' : 'unflag');
      else sfx?.play(next.opened - prev.opened > 1 ? 'cascade' : 'reveal');
    }
  }

  const dig = (i: number) => {
    bump();
    setCursor(i);
    apply(board, reveal(board, i));
  };
  const flag = (i: number) => {
    bump();
    setCursor(i);
    apply(board, toggleFlag(board, i));
  };

  // ----- clavier / manette
  const onAction = (action: SweeperAction) => {
    bump();
    sfxRef.current?.unlock();
    if (action === 'mute') {
      setMuted((m) => !m);
      return;
    }
    if (action === 'back') {
      backToLobby();
      return;
    }
    if (result) {
      // fin de partie : rejouer (une fois le panneau affiché et armé), ou rien
      if ((action === 'restart' || action === 'primary') && panel && performance.now() >= panelArmedAt.current) restart();
      else if (action === 'restart' && !panel) restart();
      return;
    }
    if (action === 'restart') {
      restart();
      return;
    }
    if (!showCursor) {
      // premier appui clavier / manette : on montre le curseur sans bouger
      setShowCursor(true);
      if (action !== 'primary' && action !== 'secondary') return;
    }
    const { cols, rows } = level;
    const x = cursor % cols;
    const y = Math.floor(cursor / cols);
    switch (action) {
      case 'up':
        setCursor(((y + rows - 1) % rows) * cols + x);
        sfxRef.current?.play('move');
        break;
      case 'down':
        setCursor(((y + 1) % rows) * cols + x);
        sfxRef.current?.play('move');
        break;
      case 'left':
        setCursor(y * cols + ((x + cols - 1) % cols));
        sfxRef.current?.play('move');
        break;
      case 'right':
        setCursor(y * cols + ((x + 1) % cols));
        sfxRef.current?.play('move');
        break;
      case 'primary':
        dig(cursor);
        break;
      case 'secondary':
        flag(cursor);
        break;
    }
  };
  useSweeperInput(onAction);

  const onGesture = () => {
    bump();
    sfxRef.current?.unlock();
    // le tactile reprend la main : le curseur lumineux s'efface
    if (showCursor) setShowCursor(false);
  };

  const levelName = t(`table.sweeper.level.${level.id}`, level.id);
  const shotsLeft = level.mines - board.flags;
  const keyHints = useMemo(
    () => [
      { keys: ['↑↓←→'], label: t('table.sweeper.hint.move', 'Bouger'), plain: true },
      { keys: ['Entrée', 'Espace'], label: t('table.sweeper.hint.dig', 'Creuser') },
      { keys: ['F', 'Shift', 'Ctrl'], label: t('table.sweeper.hint.flag', 'Drapeau') },
      { keys: ['R'], label: t('table.sweeper.hint.restart', 'Rejouer') },
      { keys: ['Esc'], label: t('table.sweeper.hint.back', 'Niveaux') },
    ],
    [t],
  );

  return (
    <div className={`ss-root relative flex h-full w-full flex-col overflow-hidden px-8 py-5 ${perf.reduced ? 'ss-reduced' : ''}`}>
      {/* ----- bandeau */}
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={backToLobby}
            aria-label={t('table.sweeper.levels', 'Niveaux')}
            className="flex h-[64px] items-center gap-2.5 rounded-full border border-white/15 bg-table-bg-elev/85 px-6 font-display text-lg uppercase tracking-wider text-table-ink active:scale-95 max-[1300px]:px-5"
          >
            <ArrowLeft className="h-6 w-6" />
            <span className="max-[1300px]:hidden">{t('table.sweeper.levels', 'Niveaux')}</span>
          </button>
          <div
            className="whitespace-nowrap rounded-full border-2 px-5 py-2 font-display text-2xl uppercase tracking-wider"
            style={{ borderColor: level.accent, color: level.accent }}
          >
            {levelName} · {level.cols}×{level.rows}
          </div>
        </div>

        <h1 className="ss-logo whitespace-nowrap text-center text-[34px] text-table-magenta max-[1500px]:hidden">SHOOTER SWEEPER</h1>

        <div className="flex items-center gap-3 text-[26px]">
          <div className="flex items-center gap-2" title={t('table.sweeper.shotsLeft', 'Shots restants')}>
            <ShotIcon className="h-11 w-11" />
            <span className="ss-led">{String(Math.max(-99, shotsLeft)).padStart(3, '0')}</span>
          </div>
          <SweeperTimer startedAt={startedAt} endedAt={endedAt} />
          <button
            type="button"
            onClick={() => {
              bump();
              restart();
            }}
            aria-label={t('table.sweeper.restart', 'Rejouer')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            <RotateCcw className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={() => {
              bump();
              setFlagMode((f) => !f);
            }}
            className="flex h-[64px] items-center gap-2 whitespace-nowrap rounded-2xl border-2 px-5 font-display text-xl uppercase tracking-wider active:scale-95"
            style={{
              borderColor: flagMode ? '#FF2BD6' : 'rgba(255,255,255,0.2)',
              color: flagMode ? '#FF2BD6' : 'rgba(255,255,255,0.8)',
              background: flagMode ? 'rgba(255,43,214,0.12)' : 'rgba(0,0,0,0.3)',
            }}
          >
            {flagMode ? <Flag className="h-6 w-6" /> : <Shovel className="h-6 w-6" />}
            {flagMode ? t('table.sweeper.flagMode', 'Drapeau') : t('table.sweeper.digMode', 'Creuser')}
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

      {/* ----- grille */}
      <main className="relative mt-4 min-h-0 flex-1">
        <SweeperBoard
          board={board}
          cursor={cursor}
          showCursor={showCursor}
          flagMode={flagMode}
          onPrimary={dig}
          onSecondary={flag}
          onGesture={onGesture}
        />

        {panel && result && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55">
            <div
              className="ss-pop flex min-w-[640px] flex-col items-center gap-5 rounded-3xl border-2 bg-[#0c0820]/95 px-14 py-10 text-center"
              style={{ borderColor: result.won ? '#5ED9A1' : '#FF3B5C' }}
            >
              <div className="ss-logo text-[44px]" style={{ color: result.won ? '#5ED9A1' : '#FF3B5C' }}>
                {result.won ? t('table.sweeper.won', 'Tournée gagnée !') : t('table.sweeper.lost', 'Cul sec !')}
              </div>
              <div className="text-[26px] text-table-ink-soft">
                {result.won
                  ? t('table.sweeper.wonSub', 'Tous les shots débusqués en {time}').replace('{time}', formatTime(result.ms))
                  : t('table.sweeper.lostSub', 'Tu es tombé sur un shot piégé.')}
              </div>
              {result.record ? (
                <div className="ss-pop font-display text-3xl uppercase tracking-wider text-table-yellow">
                  {t('table.sweeper.newRecord', 'Nouveau record de la table !')}
                </div>
              ) : best !== null ? (
                <div className="text-xl text-table-ink-muted">
                  {t('table.sweeper.best', 'Record de la table')} : {formatTime(best)}
                </div>
              ) : null}
              <div className="mt-2 flex gap-4">
                <ArcadeButton variant="accent" size="xl" icon={<RotateCcw className="h-7 w-7" />} onClick={restart}>
                  {t('table.sweeper.restart', 'Rejouer')}
                </ArcadeButton>
                <ArcadeButton variant="ghost" size="xl" onClick={backToLobby}>
                  {t('table.sweeper.levels', 'Niveaux')}
                </ArcadeButton>
              </div>
              <div className="text-base text-white/45">
                <span className="ss-key">Entrée</span> {t('table.sweeper.restart', 'Rejouer')} ·{' '}
                <span className="ss-key">Esc</span> {t('table.sweeper.levels', 'Niveaux')}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ----- rappel des commandes */}
      <footer className="mt-3 flex shrink-0 flex-wrap items-center justify-center gap-x-7 gap-y-1 text-[17px] text-white/55">
        <span>
          {flagMode
            ? t('table.sweeper.hint.touchFlag', 'Toucher : drapeau · Appui long : creuser')
            : t('table.sweeper.hint.touch', 'Toucher : creuser · Appui long : drapeau')}
        </span>
        {keyHints.map((h) => (
          <span key={h.label} className="flex items-center gap-1.5 max-[1300px]:hidden">
            {h.keys.map((k) => (
              <span key={k} className={h.plain ? 'ss-key ss-key-plain' : 'ss-key'}>
                {k}
              </span>
            ))}
            {h.label}
          </span>
        ))}
      </footer>
    </div>
  );
}
