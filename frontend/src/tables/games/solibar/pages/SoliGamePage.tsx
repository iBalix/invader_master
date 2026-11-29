/**
 * Soli Bar : le Solitaire (Klondike) de l'Invader Bar, en solo sur la dalle.
 *
 * Route : /table/games/solibar (plein écran, cf. TableLayout). Pas de lobby
 * ni de session serveur, contrairement aux jeux en réseau (échecs, blackjack,
 * Flappy Bar, Bar Invaders) : tout tourne dans la page, rien ne part en base.
 *
 * Règles du bar :
 *   - pioche d'une carte à la fois, pas d'annulation ;
 *   - aucun coup automatique au toucher : le joueur glisse la carte, ou la
 *     touche puis touche sa destination ;
 *   - « Ranger » (tout ce qui peut monter aux fondations) : 3 fois par partie.
 *     Seule la toute fin, quand plus aucune carte n'est cachée, se range seule.
 *
 * Paramètres d'URL (tests, recette) :
 *   ?seed=12345   rejoue une donne précise
 *   ?perf=lite    force le mode réduit (cf. usePerfMode)
 *
 * Coût au repos : nul. Le chrono écrit son texte une fois par seconde
 * directement dans le DOM, seulement pendant une partie entamée et tant que
 * l'onglet est visible ; le reste ne bouge que sur une action du joueur.
 *
 * Abandon : une partie oubliée retourne à la veille au bout de 5 minutes
 * sans aucun geste (le plein écran coupe la veille normale des tables).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useInactivity } from '../../../hooks/useInactivity';
import { usePerfMode } from '../../../hooks/usePerfMode';
import SoliBoard, { type Held } from '../components/SoliBoard';
import SoliHud, { SoliLegend } from '../components/SoliHud';
import SoliWinOverlay, { type SoliResult } from '../components/SoliWinOverlay';
import { createSoliSfx, type SoliSfx } from '../audio/soliSfx';
import { useSoliGame } from '../hooks/useSoliGame';
import { useSoliInput, type SoliAction } from '../hooks/useSoliInput';
import {
  canAutoComplete,
  canMove,
  nextFoundationMove,
  pickable,
  randomSeed,
  samePile,
  timeBonus,
  type PileRef,
  type SoliState,
} from '../lib/soliRules';
import { START_CURSOR, clampCursor, cursorTarget, moveCursor, type Cursor } from '../lib/soliCursor';
import { formatClock, readRecord, submitRecord } from '../lib/soliRecord';
import '../soli.css';

const EXIT_PATH = '/table/games';
const IDLE_MS = 5 * 60_000;
const CONFIRM_MS = 3000;
const AUTO_STEP_MS = 90;
/** nombre d'utilisations de « Ranger » par partie */
const COLLECTS_PER_GAME = 3;

function readSeed(param: string | null): number {
  const n = Number(param);
  return param && Number.isFinite(n) ? n >>> 0 : randomSeed();
}

/** second appui requis dans les 3 s ; renvoie true quand l'action doit partir */
function useArmed(): [boolean, (needsConfirm: boolean) => boolean] {
  const [armed, setArmed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const trigger = useCallback(
    (needsConfirm: boolean) => {
      window.clearTimeout(timer.current);
      if (!needsConfirm || armed) {
        setArmed(false);
        return true;
      }
      setArmed(true);
      timer.current = window.setTimeout(() => setArmed(false), CONFIRM_MS);
      return false;
    },
    [armed],
  );
  return [armed, trigger];
}

function hiddenCount(s: SoliState): number {
  return s.tableau.reduce((n, c) => n + c.down.length, 0);
}

function foundationCount(s: SoliState): number {
  return s.foundations.reduce((n, f) => n + f.length, 0);
}

export default function SoliGamePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { reduced } = usePerfMode();

  const game = useSoliGame(useMemo(() => readSeed(params.get('seed')), [params]));
  const { state } = game;

  const [dealKey, setDealKey] = useState(0);
  const [cursor, setCursor] = useState<Cursor>(START_CURSOR);
  const [usingKeys, setUsingKeys] = useState(false);
  const [held, setHeld] = useState<Held | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [collectsLeft, setCollectsLeft] = useState(COLLECTS_PER_GAME);
  const [result, setResult] = useState<SoliResult | null>(null);
  const [best, setBest] = useState(() => readRecord()?.score ?? null);
  const [quitArmed, armQuit] = useArmed();
  const [newArmed, armNew] = useArmed();

  const sfx = useRef<SoliSfx | null>(null);
  const clockRef = useRef<HTMLElement>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    sfx.current = createSoliSfx();
    return () => sfx.current?.dispose();
  }, []);

  useInactivity({ timeoutMs: IDLE_MS, onIdle: () => navigate('/table/screensaver', { replace: true }) });

  const inProgress = state.moves > 0 && !state.won;

  // ----- chrono : démarre au premier coup, texte écrit directement dans le DOM
  useEffect(() => {
    if (state.moves > 0 && startedAt.current === null) startedAt.current = performance.now();
    if (!inProgress) return undefined;
    const paint = () => {
      if (clockRef.current && startedAt.current !== null && document.visibilityState === 'visible') {
        clockRef.current.textContent = formatClock((performance.now() - startedAt.current) / 1000);
      }
    };
    paint();
    const id = window.setInterval(paint, 1000);
    return () => window.clearInterval(id);
  }, [inProgress, state.moves]);

  // ----- sons et suivi du curseur à chaque nouvel état
  const prevState = useRef(state);
  useEffect(() => {
    const prev = prevState.current;
    prevState.current = state;
    if (prev === state) return;
    setCursor((c) => clampCursor(state, c));
    if (prev.seed !== state.seed || state.moves === 0) return;
    if (state.won) return; // le son de victoire part avec l'écran de résultat
    if (foundationCount(state) > foundationCount(prev)) sfx.current?.play('foundation');
    else if (hiddenCount(state) < hiddenCount(prev)) sfx.current?.play('flip');
    else if (state.stock.length !== prev.stock.length) sfx.current?.play('draw');
    else sfx.current?.play('drop');
  }, [state]);

  // ----- victoire
  useEffect(() => {
    if (!state.won || result) return;
    const seconds = startedAt.current !== null ? Math.floor((performance.now() - startedAt.current) / 1000) : 0;
    const bonus = timeBonus(seconds);
    const total = state.score + bonus;
    const record = submitRecord({ score: total, seconds, moves: state.moves, at: new Date().toISOString() });
    if (record) setBest(total);
    setResult({ score: state.score, bonus, total, seconds, moves: state.moves, record });
    setHeld(null);
    setAutoRunning(false);
    sfx.current?.play('win');
  }, [state.won, state.score, state.moves, result]);

  // ----- rangement : un coup vers les fondations toutes les 90 ms.
  // Gratuit et automatique seulement pour la toute fin (plus rien de caché,
  // talon et défausse vides) : il n'y a alors plus rien à jouer.
  useEffect(() => {
    if (canAutoComplete(state)) setAutoRunning(true);
  }, [state]);

  useEffect(() => {
    if (!autoRunning || state.won) return undefined;
    const next = nextFoundationMove(state);
    if (!next) {
      setAutoRunning(false);
      return undefined;
    }
    const t = window.setTimeout(() => game.moveCards(next.from, next.idx, next.to), AUTO_STEP_MS);
    return () => window.clearTimeout(t);
  }, [autoRunning, state, game]);

  // ----- actions

  const startNew = useCallback(() => {
    game.newGame(randomSeed());
    setDealKey((k) => k + 1);
    setHeld(null);
    setResult(null);
    setAutoRunning(false);
    setCollectsLeft(COLLECTS_PER_GAME);
    setCursor(START_CURSOR);
    startedAt.current = null;
    if (clockRef.current) clockRef.current.textContent = '0:00';
  }, [game]);

  const requestNew = () => {
    if (armNew(inProgress)) startNew();
  };

  const requestQuit = () => {
    if (armQuit(inProgress)) navigate(EXIT_PATH);
  };

  const canCollect = !state.won && !autoRunning && collectsLeft > 0 && nextFoundationMove(state) !== null;

  /** « Ranger » : consomme une des 3 utilisations de la partie */
  const collect = () => {
    if (!canCollect) {
      sfx.current?.play('error');
      return;
    }
    setHeld(null);
    setCollectsLeft((n) => n - 1);
    setAutoRunning(true);
  };

  /** saisir une carte (elle se soulève) */
  const pick = (pile: PileRef, idx: number): boolean => {
    if (pickable(state, pile, idx).length === 0) {
      sfx.current?.play('error');
      setHeld(null);
      return false;
    }
    setHeld({ pile, idx });
    sfx.current?.play('pick');
    return true;
  };

  /** poser ce qu'on tient sur `to` ; false = refusé */
  const putOn = (to: PileRef): boolean => {
    if (!held) return false;
    if (!canMove(state, held.pile, held.idx, to)) return false;
    game.moveCards(held.pile, held.idx, to);
    setHeld(null);
    return true;
  };

  /**
   * Toucher une carte : la saisir, ou, si on tient déjà quelque chose, la
   * désigner comme destination. Toucher la carte tenue la repose. Toucher une
   * autre carte qui n'est pas une destination valable la saisit à la place.
   */
  const tapCard = (pile: PileRef, idx: number): boolean => {
    if (!held) return pick(pile, idx);
    if (samePile(pile, held.pile)) {
      setHeld(null);
      return true;
    }
    if (putOn(pile)) return true;
    if (pickable(state, pile, idx).length > 0) return pick(pile, idx);
    sfx.current?.play('error');
    setHeld(null);
    return false;
  };

  /** toucher un emplacement vide (fondation, colonne) : destination */
  const tapSlot = (pile: PileRef) => {
    if (!held) return;
    if (!putOn(pile)) {
      sfx.current?.play('error');
      setHeld(null);
    }
  };

  const tapStock = () => {
    setHeld(null);
    if (state.stock.length === 0 && state.waste.length === 0) return;
    game.drawCard();
  };

  const drop = (from: PileRef, idx: number, to: PileRef): boolean => {
    setHeld(null);
    if (!canMove(state, from, idx, to)) {
      sfx.current?.play('error');
      return false;
    }
    game.moveCards(from, idx, to);
    return true;
  };

  /** Entrée / bouton A : prendre la carte visée, ou poser ce qu'on tient */
  const select = () => {
    const { pile, idx } = cursorTarget(cursor);
    if (pile.kind === 'stock') {
      tapStock();
      return;
    }
    if (!held) {
      pick(pile, idx);
      return;
    }
    // reposer sur sa propre pile = lâcher
    if (samePile(pile, held.pile)) {
      setHeld(null);
      return;
    }
    if (!putOn(pile)) sfx.current?.play('error');
  };

  const onAction = (action: SoliAction) => {
    sfx.current?.unlock();
    setUsingKeys(true);
    if (result) {
      if (action === 'select' || action === 'new') startNew();
      else if (action === 'cancel') navigate(EXIT_PATH);
      return;
    }
    switch (action) {
      case 'up':
      case 'down':
      case 'left':
      case 'right':
        setCursor((c) => moveCursor(state, c, action));
        break;
      case 'select':
        select();
        break;
      case 'cancel':
        if (held) setHeld(null);
        else requestQuit();
        break;
      case 'draw':
        tapStock();
        break;
      case 'auto':
        collect();
        break;
      case 'new':
        requestNew();
        break;
    }
  };

  useSoliInput(onAction);

  const onPointer = useCallback(() => {
    sfx.current?.unlock();
    setUsingKeys(false);
  }, []);

  return (
    <div className={reduced ? 'soli-page soli-reduced' : 'soli-page'} onPointerDownCapture={onPointer}>
      <SoliHud
        score={state.score}
        moves={state.moves}
        best={best}
        clockRef={clockRef}
        collectsLeft={collectsLeft}
        canCollect={canCollect}
        quitArmed={quitArmed}
        newArmed={newArmed}
        onQuit={requestQuit}
        onNew={requestNew}
        onCollect={collect}
      />
      <SoliBoard
        state={state}
        dealKey={dealKey}
        reduced={reduced}
        cursor={usingKeys ? cursor : null}
        held={held}
        onTapCard={tapCard}
        onTapStock={tapStock}
        onTapSlot={tapSlot}
        onDrop={drop}
        onPointer={onPointer}
      />
      {usingKeys && <SoliLegend collectsLeft={collectsLeft} />}
      {result && (
        <SoliWinOverlay result={result} reduced={reduced} onReplay={startNew} onQuit={() => navigate(EXIT_PATH)} />
      )}
    </div>
  );
}
