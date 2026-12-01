/**
 * Bar-Man : chasse au verre néon de 1 à 4 joueurs, à la MANETTE uniquement.
 *
 * Tourne sur le PC MASTER de la table. Lancé depuis l'une ou l'autre des
 * dalles, il passe par l'ordre de lancement (comme un émulateur) : le master
 * ouvre cette page, et la dalle du slave bascule sur l'image du master
 * (duplication matérielle, cf. lib/mirror.ts et README). En sortant, la dalle
 * est rendue au slave et les deux écrans reviennent à l'accueil.
 *
 * Entrées :
 *   - manettes USB du master (jusqu'à 4), cf. engine/pads.ts ;
 *   - clavier, souris et tactile BLOQUÉS pendant toute la session (capture),
 *     sauf le clavier en démo et en développement (deux manettes virtuelles) ;
 *   - aucun bouton « Quitter » : START maintenu 3 s sur une manette.
 *
 * Mode démo local, sans ordre ni bascule d'écran : /table/games/barman?demo=1
 *   J1 : flèches, Entrée = A, Retour arrière = B, Échap = START
 *   J2 : ZQSD ou WASD, F = A, G = B, 1 = START
 * Options : ?mute=1 (sans son).
 */

import { useEffect, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useT, type TFunction } from '../../../i18n/useT';
import { leaveGameScreen, useLaunchOrder } from '../../../hooks/useLaunchOrder';
import { endOrder } from '../../../lib/gameLaunch';
import { isMirrorGamePath, releaseMirror } from '../../../lib/mirror';
import { useGames } from '../../../hooks/useGames';
import { BM_COLORS, PLAYER_COLORS, PLAYER_NAMES } from '../art/palette';
import { warmSprites } from '../art/sprites';
import { createSfx } from '../audio/sfx';
import { BarManGame, EXIT_HOLD_MS, type Snapshot } from '../engine/game';
import { PadReader, type VirtualPad } from '../engine/pads';
import { BarManView, VIEW_H, VIEW_W, type ViewTexts } from '../engine/render';
import { D_DOWN, D_LEFT, D_RIGHT, D_UP, type Dir } from '../sim/barmanSim';
import '../barman.css';

const FONTS = ['900 64px "Orbitron"', '20px "Silkscreen"', '20px "Press Start 2P"'];
const FOCUS_KEEP_MS = 2000;

function viewTexts(t: TFunction): ViewTexts {
  return {
    ready: t('table.barman.ready', 'PRÊTS ?'),
    level: t('table.barman.level', 'NIVEAU'),
    clear: t('table.barman.clear', 'VERRES VIDÉS !'),
    glasses: t('table.barman.glasses', 'VERRES'),
    out: t('table.barman.out', 'ÉLIMINÉ'),
    noPad: t('table.barman.noPad', 'MANETTE ?'),
    quitHint: t('table.barman.quitHint', 'START maintenu 3 s : quitter'),
    versus: t('table.barman.mode.versus', 'VERSUS'),
    coop: t('table.barman.mode.coop', 'COOP'),
  };
}

// ------------------------------------------------------------------ clavier (démo / dev)

const KEYMAP: Record<string, { pad: number; dir?: Dir; btn?: 'a' | 'b' | 'start' }> = {
  ArrowUp: { pad: 0, dir: D_UP },
  ArrowDown: { pad: 0, dir: D_DOWN },
  ArrowLeft: { pad: 0, dir: D_LEFT },
  ArrowRight: { pad: 0, dir: D_RIGHT },
  Enter: { pad: 0, btn: 'a' },
  Backspace: { pad: 0, btn: 'b' },
  Escape: { pad: 0, btn: 'start' },
  KeyW: { pad: 1, dir: D_UP },
  KeyS: { pad: 1, dir: D_DOWN },
  KeyA: { pad: 1, dir: D_LEFT },
  KeyD: { pad: 1, dir: D_RIGHT },
  KeyF: { pad: 1, btn: 'a' },
  KeyG: { pad: 1, btn: 'b' },
  Digit1: { pad: 1, btn: 'start' },
};

function newVirtual(): VirtualPad {
  return { dirs: new Set(), a: false, b: false, start: false, taps: new Set() };
}

// ------------------------------------------------------------------ page

export default function BarManPage() {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const demo = params.get('demo') === '1';
  const muted = params.get('mute') === '1';
  const keyboard = import.meta.env.DEV || demo;
  const { order } = useLaunchOrder();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  // Option de la fiche du jeu (back-office) : bouton « Quitter » du lobby.
  // Masqué le temps du chargement, pour ne pas le montrer puis le retirer ;
  // catalogue injoignable ou jeu absent : affiché (on ne bloque personne).
  const games = useGames();
  const quitButton =
    !games.loading && (games.data?.games ?? []).find((g) => isMirrorGamePath(g.gameUrl))?.lobbyQuitButton !== false;
  // sortie hors manette (bouton du lobby), branchée sur la boucle de jeu
  const quitRef = useRef<() => void>(() => undefined);

  // l'ordre courant, lu par la sortie sans relancer la boucle
  const orderRef = useRef(order);
  orderRef.current = order;
  const tRef = useRef(t);
  tRef.current = t;

  // ----- blocage des entrées non manette
  useEffect(() => {
    const block = (e: Event) => {
      if (keyboard && e instanceof KeyboardEvent && KEYMAP[e.code]) return;
      // seul passe-droit : le bouton « Quitter » du lobby (data-barman-allow)
      const target = e.target as Element | null;
      if (!(e instanceof KeyboardEvent) && target?.closest?.('[data-barman-allow]')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const types = ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend'];
    for (const type of types) window.addEventListener(type, block, { capture: true, passive: false });
    return () => {
      for (const type of types) window.removeEventListener(type, block, { capture: true });
    };
  }, [keyboard]);

  // ----- boucle de jeu
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let alive = true;
    let lastKey = '';
    const pads = new PadReader();
    const sfx = createSfx(muted);
    let exiting = false;

    async function exit() {
      if (exiting) return;
      exiting = true;
      const current = orderRef.current;
      const fromOrder = !!current?.webPath && !current.endedAt;
      if (fromOrder && current) {
        try {
          await endOrder(current.id);
        } catch {
          /* le balayeur des 4 h et la relecture de l'ordre libéreront la table */
        }
      }
      // rend la dalle au slave ; la mémoire est gardée pour que la page neuve
      // retire le lien une seconde fois si le rechargement a coupé celui-ci
      const fired = releaseMirror({ keep: true });
      await new Promise((r) => setTimeout(r, fired ? 900 : 150));
      if (fromOrder || fired) leaveGameScreen(navigate);
      else navigate('/table/games', { replace: true });
    }

    const game = new BarManGame({
      onExit: () => void exit(),
      onJoin: () => sfx.jingle('join'),
      onStart: () => sfx.jingle('start'),
      onTick: () => sfx.jingle('tick'),
      onEvents: (ev) => sfx.play(ev),
    });
    quitRef.current = () => game.requestExit();

    // clavier : deux manettes virtuelles, démo et développement seulement
    const virtual = [newVirtual(), newVirtual()];
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const k = KEYMAP[e.code];
      if (!k) return;
      e.preventDefault();
      const v = virtual[k.pad];
      if (down && !e.repeat) v.taps.add(k.dir ?? (k.btn as 'a' | 'b' | 'start'));
      if (k.dir) {
        if (down) v.dirs.add(k.dir);
        else v.dirs.delete(k.dir);
      } else if (k.btn) v[k.btn] = down;
    };
    const kd = onKey(true);
    const ku = onKey(false);
    if (keyboard) {
      pads.virtual[0] = virtual[0];
      pads.virtual[1] = virtual[1];
      window.addEventListener('keydown', kd);
      window.addEventListener('keyup', ku);
    }

    // Edge doit garder le focus : sans lui, Chromium cesse de livrer les manettes
    const focusTimer = window.setInterval(() => {
      if (!document.hasFocus()) window.focus();
    }, FOCUS_KEEP_MS);

    let view: BarManView | null = null;
    let lastSim = game.sim;
    let lastLevel = game.sim.level;

    function frame(now: number) {
      if (!alive) return;
      const states = pads.poll(now);
      game.update(states, now);
      if (view) {
        if (game.sim !== lastSim || game.sim.level !== lastLevel) {
          lastSim = game.sim;
          lastLevel = game.sim.level;
          view.resetItems();
        }
        const inLobby = game.phase === 'lobby' || game.phase === 'countdown';
        view.draw(game.sim, now, {
          dim: inLobby || game.phase === 'results' || game.phase === 'exiting',
          pads: states.map((p) => p.connected),
        });
      }
      const s = game.snapshot(now);
      const key = JSON.stringify(s);
      if (key !== lastKey) {
        lastKey = key;
        setSnap(s);
      }
      raf = requestAnimationFrame(frame);
    }

    // polices chargées avant le premier dessin du décor (logo pré-rendu)
    const fontsReady = document.fonts
      ? Promise.race([Promise.all(FONTS.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))])
      : Promise.resolve();
    void fontsReady.then(() => {
      if (!alive) return;
      warmSprites(PLAYER_COLORS);
      view = new BarManView(canvas, viewTexts(tRef.current));
    });
    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.clearInterval(focusTimer);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      sfx.dispose();
    };
    // la boucle vit le temps de la page : navigate et muted sont stables
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="barman-root relative h-full w-full overflow-hidden bg-[#070512]">
      <canvas
        ref={canvasRef}
        width={VIEW_W}
        height={VIEW_H}
        className="absolute inset-0 h-full w-full"
      />
      {snap && (snap.phase === 'lobby' || snap.phase === 'countdown') && <Lobby snap={snap} t={t} demo={demo} onQuit={quitButton ? () => quitRef.current() : null} />}
      {snap && snap.phase === 'results' && <Results snap={snap} t={t} />}
      {snap && snap.phase === 'exiting' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="barman-title text-6xl">{t('table.barman.bye', 'À LA PROCHAINE !')}</div>
        </div>
      )}
      {snap && snap.exitLeft !== null && snap.phase !== 'exiting' && <ExitGauge snap={snap} t={t} />}
    </div>
  );
}

// ------------------------------------------------------------------ calques

function ExitGauge({ snap, t }: { snap: Snapshot; t: TFunction }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-4 z-30 w-[420px] -translate-x-1/2 rounded-full border border-white/20 bg-black/70 px-6 py-2">
      <div className="flex items-center justify-between font-display text-xl uppercase tracking-widest text-white/90">
        <span>{t('table.barman.exit.hold', 'Maintenir START pour quitter…')}</span>
        <span className="tabular-nums text-[#ff8ae8]">{snap.exitLeft}s</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
        <div
          key={snap.exitKey}
          className="barman-exit-fill h-full rounded-full"
          style={{ animationDuration: `${EXIT_HOLD_MS - 250}ms` }}
        />
      </div>
    </div>
  );
}

function Lobby({ snap, t, demo, onQuit }: { snap: Snapshot; t: TFunction; demo: boolean; onQuit: (() => void) | null }) {
  const blocker =
    snap.blocker === 'nobody'
      ? t('table.barman.lobby.nobody', 'Branchez jusqu’à 4 manettes sur l’écran principal')
      : snap.blocker === 'noBarman'
        ? t('table.barman.lobby.noBarman', 'Il faut au moins un Bar-Man')
        : snap.blocker === 'notReady'
          ? t('table.barman.lobby.notReady', 'Chacun appuie sur A quand il est prêt')
          : null;
  const barmen = snap.seats.filter((s) => s.joined && s.role === 'barman').length;
  const spirits = snap.seats.filter((s) => s.joined && s.role === 'spirit').length;
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center">
      {/* Sortie sans manette : lobby seulement, jamais pendant la partie,
          et seulement si l'option de la fiche du jeu est activée */}
      {onQuit && (
        <button
          type="button"
          data-barman-allow
          onClick={onQuit}
          className="absolute right-8 top-8 flex items-center gap-3 rounded-2xl border-2 border-white/25 bg-black/60 px-6 py-4 font-display text-3xl uppercase tracking-widest text-white transition active:scale-95"
        >
          <LogOut className="h-8 w-8" />
          {t('table.barman.lobby.quit', 'Quitter')}
        </button>
      )}
      <div className="barman-title text-[120px] leading-none">BAR-MAN</div>
      <div className="mt-3 font-display text-3xl uppercase tracking-[0.3em] text-[#ffd36b]">
        {t('table.barman.tagline', 'Vide les verres, fuis les Spiritueux')}
      </div>

      <div className="mt-14 grid grid-cols-4 gap-6">
        {snap.seats.map((seat, i) => (
          <SeatCard key={i} index={i} seat={seat} t={t} />
        ))}
      </div>

      <div className="mt-12 font-display text-4xl uppercase tracking-widest text-white">
        {snap.mode === 'versus'
          ? t('table.barman.lobby.versus', 'Versus : {b} Bar-Man contre {s} Fantôme')
              .replace('{b}', String(barmen))
              .replace('{s}', String(spirits))
          : t('table.barman.lobby.coop', 'Coopératif : videz le bar ensemble')}
      </div>
      <div className="mt-3 h-10 font-display text-2xl uppercase tracking-widest text-white/60">
        {snap.phase === 'countdown' ? (
          <span className="barman-count text-[#33e2ff]">
            {t('table.barman.lobby.go', 'Départ dans {n}').replace('{n}', String(snap.countdown))}
          </span>
        ) : (
          blocker
        )}
      </div>

      <div className="absolute bottom-8 left-0 right-0 text-center font-display text-xl uppercase tracking-[0.25em] text-white/40">
        {t('table.barman.lobby.help', 'A : rejoindre / prêt   ·   ◀ ▶ : Bar-Man ou Fantôme   ·   B : se retirer   ·   START maintenu 3 s : quitter')}
        {demo && <span className="ml-4 text-[#ffd36b]">DEMO</span>}
      </div>
    </div>
  );
}

function SeatCard({ index, seat, t }: { index: number; seat: Snapshot['seats'][number]; t: TFunction }) {
  const color = PLAYER_COLORS[index];
  if (!seat.joined) {
    return (
      <div
        className="flex h-[300px] w-[300px] flex-col items-center justify-center rounded-3xl border-2 border-dashed bg-white/[0.03] px-6 text-center"
        style={{ borderColor: `${color}55` }}
      >
        <div className="font-display text-5xl" style={{ color }}>
          {PLAYER_NAMES[index]}
        </div>
        <div className={['mt-6 font-display text-2xl uppercase leading-tight tracking-wider', seat.connected ? 'barman-blink text-white' : 'text-white/35'].join(' ')}>
          {seat.connected
            ? t('table.barman.seat.join', 'Appuyez sur A / START pour rejoindre')
            : t('table.barman.seat.noPad', 'Pas de manette')}
        </div>
      </div>
    );
  }
  const isBarman = seat.role === 'barman';
  return (
    <div
      className="flex h-[300px] w-[300px] flex-col items-center justify-center rounded-3xl border-2 px-6 text-center"
      style={{ borderColor: color, background: `${color}14`, boxShadow: `0 0 28px ${color}55` }}
    >
      <div className="font-display text-5xl" style={{ color }}>
        {PLAYER_NAMES[index]}
      </div>
      <div className="mt-6 flex items-center gap-3 font-display text-3xl uppercase tracking-wider text-white">
        <span className="text-white/50">◀</span>
        <span style={{ color: isBarman ? '#ffffff' : BM_COLORS.danger }}>
          {isBarman ? t('table.barman.role.barman', 'Bar-Man') : t('table.barman.role.spirit', 'Fantôme')}
        </span>
        <span className="text-white/50">▶</span>
      </div>
      <div
        className={['mt-8 rounded-full px-5 py-1.5 font-display text-2xl uppercase tracking-widest', seat.ready ? 'bg-[#3dff8a] text-black' : 'border border-white/30 text-white/70'].join(' ')}
      >
        {seat.ready ? t('table.barman.seat.ready', 'Prêt !') : t('table.barman.seat.pressA', 'A : prêt')}
      </div>
      {!seat.connected && <div className="mt-3 text-lg text-[#ff3d6e]">{t('table.barman.noPad', 'MANETTE ?')}</div>}
    </div>
  );
}

function Results({ snap, t }: { snap: Snapshot; t: TFunction }) {
  const title =
    snap.mode === 'versus'
      ? snap.winner === 'barmen'
        ? t('table.barman.win.barmen', 'Les Bar-Men gagnent !')
        : t('table.barman.win.spirits', 'Les Fantômes gagnent !')
      : t('table.barman.over', 'Fermeture du bar !');
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center">
      <div className="barman-title text-[96px] leading-none">{title}</div>
      {snap.mode === 'coop' && (
        <div className="mt-4 font-display text-3xl uppercase tracking-widest text-[#ffd36b]">
          {t('table.barman.reached', 'Niveau atteint : {n}').replace('{n}', String(snap.level))}
        </div>
      )}
      <div className="mt-12 w-[760px] space-y-3">
        {snap.results.map((r, rank) => (
          <div
            key={`${r.role}-${r.slot}`}
            className="flex items-center justify-between rounded-2xl border-2 px-8 py-4 font-display text-4xl uppercase tracking-wider"
            style={{ borderColor: PLAYER_COLORS[r.slot], background: `${PLAYER_COLORS[r.slot]}12` }}
          >
            <span className="w-12 text-white/50">{rank + 1}</span>
            <span className="flex-1" style={{ color: PLAYER_COLORS[r.slot] }}>
              {PLAYER_NAMES[r.slot]}{' '}
              <span className="text-2xl text-white/60">
                {r.role === 'barman'
                  ? t('table.barman.result.glasses', '{n} verres').replace('{n}', String(r.detail))
                  : t('table.barman.result.catches', '{n} prises').replace('{n}', String(r.detail))}
              </span>
            </span>
            <span className="tabular-nums text-white">{r.score}</span>
          </div>
        ))}
      </div>
      <div className="barman-blink mt-12 font-display text-3xl uppercase tracking-widest text-white/80">
        {t('table.barman.again', 'A : rejouer')}
      </div>
    </div>
  );
}
