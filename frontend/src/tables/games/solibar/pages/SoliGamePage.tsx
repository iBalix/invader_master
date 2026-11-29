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
 * Jeu TACTILE uniquement (décision du bar, comme Bar Invaders) : ni clavier
 * ni joystick. La souris marche aussi, ce qui sert en développement.
 *
 * Règles du bar :
 *   - pioche d'une carte à la fois, pas d'annulation ;
 *   - aucun coup automatique au toucher : le joueur glisse la carte, ou la
 *     touche puis touche sa destination ;
 *   - « Indice » : montre un coup possible sans le jouer ; illimité, mais
 *     chaque indice coûte 5 coups (pénalité inscrite au journal) ;
 *   - la toute fin, quand plus aucune carte n'est cachée, se range seule ;
 *   - plus aucun coup possible (même en faisant défiler la pioche) : la partie
 *     est annoncée bloquée et une nouvelle donne part automatiquement.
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
import SoliHud from '../components/SoliHud';
import SoliEndScreen, { type SoliResult } from '../components/SoliEndScreen';
import SoliStuckScreen from '../components/SoliStuckScreen';
import { createSoliSfx, type SoliSfx } from '../audio/soliSfx';
import { useSoliGame } from '../hooks/useSoliGame';
import {
  canAutoComplete,
  canMove,
  findHint,
  findUnlock,
  isStuck,
  nextFoundationMove,
  pickable,
  randomSeed,
  samePile,
  HINT_COST,
  HINT_ENTRY,
  type CardId,
  type Hint,
  type PileRef,
  type SoliState,
} from '../lib/soliRules';
import { formatClock } from '../lib/soliFormat';
import { soliApi } from '../lib/soliApi';
import '../soli.css';

const EXIT_PATH = '/table/games';
const IDLE_MS = 5 * 60_000;
const CONFIRM_MS = 3000;
const AUTO_STEP_MS = 110;
/** durée d'affichage d'un indice (3 pulsations) */
const HINT_MS = 2600;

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
  const [held, setHeld] = useState<Held | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [hint, setHint] = useState<Hint | null>(null);
  const [result, setResult] = useState<SoliResult | null>(null);
  const [barBest, setBarBest] = useState<{ pseudo: string; score: number } | null>(null);
  const [quitArmed, armQuit] = useArmed();
  const [newArmed, armNew] = useArmed();

  const sfx = useRef<SoliSfx | null>(null);
  const clockRef = useRef<HTMLElement>(null);
  const startedAt = useRef<number | null>(null);
  const dealRequest = useRef(0);
  /** carte redescendue sur conseil de l'indice : l'indice suivant ne la remonte pas */
  const unlockedCard = useRef<CardId | undefined>(undefined);
  const hintTimer = useRef(0);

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
    setHint(null);
    unlockedCard.current = undefined;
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

  // ----- sons à chaque nouvel état
  const prevState = useRef(state);
  useEffect(() => {
    const prev = prevState.current;
    prevState.current = state;
    if (prev === state) return;
    if (prev.seed !== state.seed || state.moves === 0) return;
    if (state.won) return; // le son de victoire part avec l'écran de fin
    if (game.log[game.log.length - 1] === HINT_ENTRY) return; // l'indice a son propre son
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

  // ----- un indice s'efface au coup suivant (ou après HINT_MS) ; la pénalité
  // de l'indice change aussi l'état, elle ne doit pas l'effacer aussitôt
  useEffect(() => {
    if (game.log[game.log.length - 1] !== HINT_ENTRY) setHint(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  useEffect(() => () => window.clearTimeout(hintTimer.current), []);

  // ----- partie bloquée : plus aucun coup utile, même en faisant défiler la
  // pioche. Écran d'annonce, puis nouvelle donne automatique.
  const stuck = deal !== null && !autoRunning && result === null && isStuck(state);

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

  const canHint = deal !== null && !state.won && !autoRunning && !stuck;

  /**
   * « Indice » : montre un coup possible sans le jouer. Illimité, mais chaque
   * indice coûte HINT_COST coups (inscrit au journal : le serveur le recompte).
   */
  const showHint = () => {
    if (!canHint) {
      sfx.current?.play('error');
      return;
    }
    let h = findHint(state, unlockedCard.current);
    if (!h) {
      h = findUnlock(state);
      if (h?.kind === 'move') unlockedCard.current = pickable(state, h.from, h.idx)[0];
    }
    if (!h) {
      sfx.current?.play('error');
      return;
    }
    setHeld(null);
    setHint(h);
    game.chargeHint();
    sfx.current?.play('pick');
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(null), HINT_MS);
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

  // premier geste : débloque l'audio (politique d'autoplay du navigateur)
  const onPointer = useCallback(() => sfx.current?.unlock(), []);

  return (
    <div className={reduced ? 'soli-page soli-reduced' : 'soli-page'} onPointerDownCapture={onPointer}>
      <SoliHud
        moves={state.moves}
        barBest={barBest}
        clockRef={clockRef}
        hintCost={HINT_COST}
        canHint={canHint}
        quitArmed={quitArmed}
        newArmed={newArmed}
        onQuit={requestQuit}
        onNew={requestNew}
        onHint={showHint}
      />
      {deal ? (
        <SoliBoard
          state={state}
          dealKey={dealKey}
          reduced={reduced}
          held={held}
          hint={hint}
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
      {stuck && <SoliStuckScreen reduced={reduced} onNewDeal={startNew} />}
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
