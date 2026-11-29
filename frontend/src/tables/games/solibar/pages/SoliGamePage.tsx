/**
 * Soli Bar : le Solitaire (Klondike) de l'Invader Bar, en solo sur la dalle.
 *
 * Route : /table/games/solibar (plein écran, cf. TableLayout). Pas de lobby
 * ni de session : la partie se joue entièrement dans la page. Le serveur
 * n'intervient que deux fois (cf. backend/src/games/solibar/soliFlow.ts) :
 *   - au début, il fournit une donne signée (graine + ticket) ; injoignable,
 *     la dalle donne elle-même et la partie est simplement hors classement ;
 *   - à la fin d'une partie gagnée, il rejoue le journal des coups et inscrit
 *     le pseudo au classement du bar, au NOMBRE DE COUPS (le moins gagne).
 *
 * Règles du bar :
 *   - pioche d'une carte à la fois, pas d'annulation ;
 *   - aucun coup automatique au toucher : le joueur glisse la carte, ou la
 *     touche puis touche sa destination ;
 *   - « Ranger » (tout ce qui peut monter aux fondations) : 3 fois par partie.
 *     Seule la toute fin, quand plus aucune carte n'est cachée, se range seule.
 *
 * Paramètres d'URL (tests, recette) :
 *   ?seed=12345   rejoue une donne précise (hors classement)
 *   ?perf=lite    force le mode réduit (cf. usePerfMode)
 *
 * Coût au repos : nul. Le chrono écrit son texte une fois par seconde
 * directement dans le DOM, seulement pendant une partie entamée et tant que
 * l'onglet est visible ; le reste ne bouge que sur une action du joueur.
 *
 * Abandon : une partie oubliée retourne à la veille au bout de 5 minutes
 * sans aucun geste (le plein écran coupe la veille normale des tables).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useInactivity } from '../../../hooks/useInactivity';
import { usePerfMode } from '../../../hooks/usePerfMode';
import RetroLoader from '../../../components/ui/RetroLoader';
import SoliBoard, { type Held } from '../components/SoliBoard';
import SoliHud, { SoliLegend } from '../components/SoliHud';
import SoliEndScreen, { type SoliResult } from '../components/SoliEndScreen';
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
  type PileRef,
  type SoliState,
} from '../lib/soliRules';
import { START_CURSOR, clampCursor, cursorTarget, moveCursor, type Cursor } from '../lib/soliCursor';
import { formatClock } from '../lib/soliFormat';
import { soliApi } from '../lib/soliApi';
import '../soli.css';

const EXIT_PATH = '/table/games';
const IDLE_MS = 5 * 60_000;
const CONFIRM_MS = 3000;
const AUTO_STEP_MS = 110;
/** nombre d'utilisations de « Ranger » par partie */
const COLLECTS_PER_GAME = 3;

interface Deal {
  seed: number;
  /** null : donne locale, hors classement */
  ticket: string | null;
}

function seedParam(param: string | null): number | null {
  const n = Number(param);
  return param && Number.isFinite(n) ? n >>> 0 : null;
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
  const fixedSeed = seedParam(params.get('seed'));

  // graine provisoire : la vraie donne arrive du serveur avant le premier rendu du tapis
  const game = useSoliGame(fixedSeed ?? 0);
  const { state } = game;

  const [deal, setDeal] = useState<Deal | null>(null);
  const [dealKey, setDealKey] = useState(0);
  const [cursor, setCursor] = useState<Cursor>(START_CURSOR);
  const [usingKeys, setUsingKeys] = useState(false);
  const [held, setHeld] = useState<Held | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [collectsLeft, setCollectsLeft] = useState(COLLECTS_PER_GAME);
  const [result, setResult] = useState<SoliResult | null>(null);
  const [barBest, setBarBest] = useState<{ pseudo: string; score: number } | null>(null);
  const [quitArmed, armQuit] = useArmed();
  const [newArmed, armNew] = useArmed();

  const sfx = useRef<SoliSfx | null>(null);
  const clockRef = useRef<HTMLElement>(null);
  const startedAt = useRef<number | null>(null);
  const dealRequest = useRef(0);

  useEffect(() => {
    sfx.current = createSoliSfx();
    return () => sfx.current?.dispose();
  }, []);

  useInactivity({ timeoutMs: IDLE_MS, onIdle: () => navigate('/table/screensaver', { replace: true }) });

  const refreshBarBest = useCallback(() => {
    soliApi
      .best()
      .then(setBarBest)
      .catch(() => undefined);
  }, []);

  useEffect(refreshBarBest, [refreshBarBest]);

  // ----- donne : signée par le serveur, sinon locale (hors classement)
  const startNew = useCallback(() => {
    const req = ++dealRequest.current;
    setDeal(null);
    setHeld(null);
    setResult(null);
    setAutoRunning(false);
    setCollectsLeft(COLLECTS_PER_GAME);
    setCursor(START_CURSOR);
    startedAt.current = null;
    if (clockRef.current) clockRef.current.textContent = '0:00';
    const apply = (d: Deal) => {
      if (req !== dealRequest.current) return;
      game.newGame(d.seed);
      setDeal(d);
      setDealKey((k) => k + 1);
    };
    if (fixedSeed !== null) {
      apply({ seed: fixedSeed, ticket: null });
      return;
    }
    soliApi
      .deal()
      .then((d) => apply(d))
      .catch(() => apply({ seed: randomSeed(), ticket: null }));
  }, [game, fixedSeed]);

  useEffect(() => {
    startNew();
    // une seule donne au montage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inProgress = deal !== null && state.moves > 0 && !state.won;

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
    if (state.won) return; // le son de victoire part avec l'écran de fin
    if (foundationCount(state) > foundationCount(prev)) sfx.current?.play('foundation');
    else if (hiddenCount(state) < hiddenCount(prev)) sfx.current?.play('flip');
    else if (state.stock.length !== prev.stock.length) sfx.current?.play('draw');
    else sfx.current?.play('drop');
  }, [state]);

  // ----- victoire : écran de fin (après la dernière carte posée)
  useEffect(() => {
    if (!state.won || result || !deal) return undefined;
    const seconds = startedAt.current !== null ? Math.floor((performance.now() - startedAt.current) / 1000) : 0;
    setHeld(null);
    setAutoRunning(false);
    const t = window.setTimeout(() => {
      setResult({ moves: state.moves, seconds, seed: deal.seed, ticket: deal.ticket, log: game.log });
      sfx.current?.play('win');
    }, reduced ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [state.won, state.moves, result, deal, game.log, reduced]);

  // ----- rangement : un coup vers les fondations toutes les 110 ms.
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

  const requestNew = () => {
    if (armNew(inProgress)) startNew();
  };

  const requestQuit = () => {
    if (armQuit(inProgress)) navigate(EXIT_PATH);
  };

  const canCollect =
    deal !== null && !state.won && !autoRunning && collectsLeft > 0 && nextFoundationMove(state) !== null;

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
      if (action === 'new') startNew();
      else if (action === 'cancel') navigate(EXIT_PATH);
      return;
    }
    if (!deal) return;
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
        moves={state.moves}
        barBest={barBest}
        clockRef={clockRef}
        collectsLeft={collectsLeft}
        canCollect={canCollect}
        quitArmed={quitArmed}
        newArmed={newArmed}
        onQuit={requestQuit}
        onNew={requestNew}
        onCollect={collect}
      />
      {deal ? (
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
      ) : (
        <div className="soli-loading">
          <RetroLoader />
        </div>
      )}
      {usingKeys && deal && <SoliLegend collectsLeft={collectsLeft} />}
      {result && (
        <SoliEndScreen
          result={result}
          reduced={reduced}
          onReplay={startNew}
          onQuit={() => navigate(EXIT_PATH)}
          onSaved={refreshBarBest}
        />
      )}
    </div>
  );
}
