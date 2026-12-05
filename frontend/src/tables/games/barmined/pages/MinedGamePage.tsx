/**
 * Page de partie de Bar Mined : /table/games/barmined/:level
 *
 * Partie solo, 100 % locale (aucun appel réseau, aucune session serveur) :
 * bandeau en haut (retour, niveau, logo, shots restants, chrono, rejouer,
 * mode drapeau, son), grille au centre, rappel des gestes en bas.
 *
 * Tactile uniquement (décision du 29/11/2026) : ni clavier ni manette.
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Flag, Shovel, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import ArcadeButton from '../../../components/ui/ArcadeButton';
import { usePerfMode } from '../../../hooks/usePerfMode';
import { useT } from '../../../i18n/useT';
import { createMinedSfx, type MinedSfx } from '../audio/minedSfx';
import MinedBoard from '../components/MinedBoard';
import { ShotIcon } from '../components/MinedIcons';
import MinedTimer from '../components/MinedTimer';
import { formatTime, getBestTime, submitTime } from '../lib/bestTimes';
import { isLevelId, LEVELS, type Level } from '../lib/levels';
import { createBoard, reveal, toggleFlag, type Board } from '../lib/minedEngine';
import '../mined.css';

const LOBBY_PATH = '/table/games/barmined';
/** sans aucune entrée pendant ce temps, retour au choix du niveau */
const IDLE_MS = 5 * 60_000;
/** délai avant le panneau de fin : le joueur voit d'abord la grille dévoilée */
const END_PANEL_MS = { won: 1000, lost: 1200 } as const;
/** le panneau de fin ignore les touchers un court instant (pas de « rejouer » involontaire) */
const END_PANEL_ARM_MS = 600;

interface Result {
  won: boolean;
  ms: number;
  record: boolean;
}

export default function MinedGamePage() {
  const { level: levelParam } = useParams();
  if (!isLevelId(levelParam)) return <Navigate to={LOBBY_PATH} replace />;
  return <MinedGame key={levelParam} level={LEVELS[levelParam]} />;
}

function MinedGame({ level }: { level: Level }) {
  const t = useT();
  const navigate = useNavigate();
  const perf = usePerfMode();
  const [search] = useSearchParams();

  const newBoard = useCallback(() => createBoard(level.cols, level.rows, level.mines), [level]);

  const [board, setBoard] = useState<Board>(newBoard);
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
  const sfxRef = useRef<MinedSfx | null>(null);
  useEffect(() => {
    const sfx = createMinedSfx();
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
    apply(board, reveal(board, i));
  };
  const flag = (i: number) => {
    apply(board, toggleFlag(board, i));
  };

  /** tout toucher sur la page : réveille le compte à rebours d'abandon et l'audio */
  const onAnyTouch = () => {
    bump();
    sfxRef.current?.unlock();
  };

  /** le panneau de fin vient d'apparaître : un toucher trop rapide est ignoré */
  const whenArmed = (fn: () => void) => () => {
    if (performance.now() >= panelArmedAt.current) fn();
  };

  const levelName = t(`table.mined.level.${level.id}`, level.id);
  const shotsLeft = level.mines - board.flags;

  return (
    <div
      className={`bm-root relative flex h-full w-full flex-col overflow-hidden px-8 py-5 ${perf.reduced ? 'bm-reduced' : ''}`}
      onPointerDownCapture={onAnyTouch}
    >
      {/* ----- bandeau */}
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={backToLobby}
            aria-label={t('table.mined.levels', 'Niveaux')}
            className="flex h-[64px] items-center gap-2.5 rounded-full border border-white/15 bg-table-bg-elev/85 px-6 font-display text-lg uppercase tracking-wider text-table-ink active:scale-95 max-[1300px]:px-5"
          >
            <ArrowLeft className="h-6 w-6" />
            <span className="max-[1300px]:hidden">{t('table.mined.levels', 'Niveaux')}</span>
          </button>
          <div
            className="whitespace-nowrap rounded-full border-2 px-5 py-2 font-display text-2xl uppercase tracking-wider"
            style={{ borderColor: level.accent, color: level.accent }}
          >
            {levelName} · {level.cols}×{level.rows}
          </div>
        </div>

        <h1 className="bm-logo whitespace-nowrap text-center text-[34px] text-table-magenta max-[1500px]:hidden">BAR MINED</h1>

        <div className="flex items-center gap-3 text-[26px]">
          <div className="flex items-center gap-2" title={t('table.mined.shotsLeft', 'Shots restants')}>
            <ShotIcon className="h-11 w-11" />
            <span className="bm-led">{String(Math.max(-99, shotsLeft)).padStart(3, '0')}</span>
          </div>
          <MinedTimer startedAt={startedAt} endedAt={endedAt} />
          <button
            type="button"
            onClick={restart}
            aria-label={t('table.mined.restart', 'Rejouer')}
            className="flex h-[64px] w-[64px] items-center justify-center rounded-2xl border border-white/15 bg-table-bg-elev/85 text-table-ink active:scale-95"
          >
            <RotateCcw className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={() => setFlagMode((f) => !f)}
            className="flex h-[64px] items-center gap-2 whitespace-nowrap rounded-2xl border-2 px-5 font-display text-xl uppercase tracking-wider active:scale-95"
            style={{
              borderColor: flagMode ? '#FF2BD6' : 'rgba(255,255,255,0.2)',
              color: flagMode ? '#FF2BD6' : 'rgba(255,255,255,0.8)',
              background: flagMode ? 'rgba(255,43,214,0.12)' : 'rgba(0,0,0,0.3)',
            }}
          >
            {flagMode ? <Flag className="h-6 w-6" /> : <Shovel className="h-6 w-6" />}
            {flagMode ? t('table.mined.flagMode', 'Drapeau') : t('table.mined.digMode', 'Creuser')}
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
        <MinedBoard board={board} flagMode={flagMode} onDig={dig} onFlag={flag} />

        {panel && result && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55">
            <div
              className="bm-pop flex min-w-[640px] flex-col items-center gap-5 rounded-3xl border-2 bg-[#0c0820]/95 px-14 py-10 text-center"
              style={{ borderColor: result.won ? '#5ED9A1' : '#FF3B5C' }}
            >
              <div className="bm-logo text-[44px]" style={{ color: result.won ? '#5ED9A1' : '#FF3B5C' }}>
                {result.won ? t('table.mined.won', 'Tournée gagnée !') : t('table.mined.lost', 'Cul sec !')}
              </div>
              <div className="text-[26px] text-table-ink-soft">
                {result.won
                  ? t('table.mined.wonSub', 'Tous les shots débusqués en {time}').replace('{time}', formatTime(result.ms))
                  : t('table.mined.lostSub', 'Tu es tombé sur un shot piégé.')}
              </div>
              {result.record ? (
                <div className="bm-pop font-display text-3xl uppercase tracking-wider text-table-yellow">
                  {t('table.mined.newRecord', 'Nouveau record de la table !')}
                </div>
              ) : best !== null ? (
                <div className="text-xl text-table-ink-muted">
                  {t('table.mined.best', 'Record de la table')} : {formatTime(best)}
                </div>
              ) : null}
              <div className="mt-2 flex gap-4">
                <ArcadeButton variant="accent" size="xl" icon={<RotateCcw className="h-7 w-7" />} onClick={whenArmed(restart)}>
                  {t('table.mined.restart', 'Rejouer')}
                </ArcadeButton>
                <ArcadeButton variant="ghost" size="xl" onClick={whenArmed(backToLobby)}>
                  {t('table.mined.levels', 'Niveaux')}
                </ArcadeButton>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ----- rappel des gestes */}
      <footer className="mt-3 shrink-0 text-center text-[18px] text-white/55">
        {flagMode
          ? t('table.mined.hint.touchFlag', 'Toucher : drapeau · Appui long : creuser')
          : t('table.mined.hint.touch', 'Toucher : creuser · Appui long : drapeau')}
        {' · '}
        {t('table.mined.hint.chord', 'Toucher un chiffre entouré de ses drapeaux ouvre le reste')}
      </footer>
    </div>
  );
}
