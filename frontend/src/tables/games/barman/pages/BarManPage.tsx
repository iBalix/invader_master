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
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useT } from '../../../i18n/useT';
import { leaveGameScreen, useLaunchOrder } from '../../../hooks/useLaunchOrder';
import { endOrder } from '../../../lib/gameLaunch';
import { isMirrorGamePath, releaseMirror } from '../../../lib/mirror';
import { useGames } from '../../../hooks/useGames';
import { PLAYER_COLORS } from '../art/palette';
import { getHostname, parseHostname } from '../../../lib/hostname';
import { encodeFrame, type MirrorUi } from '../net/frame';
import { MirrorLink, mirrorWsUrl } from '../net/mirrorLink';
import { warmSprites } from '../art/sprites';
import { createSfx } from '../audio/sfx';
import { BarManGame, type Snapshot } from '../engine/game';
import { PadReader, type VirtualPad } from '../engine/pads';
import { BarManView, VIEW_H, VIEW_W } from '../engine/render';
import GameOverlays, { FONTS, useBlockInputs, viewTexts } from '../components/Overlays';
import { D_DOWN, D_LEFT, D_RIGHT, D_UP, type Dir } from '../sim/barmanSim';
import '../barman.css';

const FOCUS_KEEP_MS = 2000;
/** cadence des images du miroir logiciel (20 par seconde) */
const MIRROR_FRAME_MS = 50;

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
  const quitAllowedRef = useRef(quitButton);
  quitAllowedRef.current = quitButton;

  // ----- miroir logiciel vers le slave (pont /ws/barman)
  // Seulement pour une partie lancée par ordre, sur le master : le slave de
  // la table redessine ce que ce master lui envoie (cf. net/frame.ts).
  const linkRef = useRef<MirrorLink | null>(null);
  const identity = parseHostname(getHostname());
  const mirrorOrderId =
    identity?.role === 'master' && order?.webPath && order.status === 'dispatched' && !order.endedAt ? order.id : null;
  useEffect(() => {
    if (!mirrorOrderId || !identity) return;
    const link = new MirrorLink(mirrorWsUrl(identity.tableId, 'master', mirrorOrderId), (msg) => {
      // « Quitter » touché sur la dalle du slave : même règle qu'ici
      if ((msg as { t?: string }).t === 'quit' && quitAllowedRef.current) quitRef.current();
    });
    linkRef.current = link;
    return () => {
      link.close();
      if (linkRef.current === link) linkRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirrorOrderId]);

  // l'ordre courant, lu par la sortie sans relancer la boucle
  const orderRef = useRef(order);
  orderRef.current = order;
  const tRef = useRef(t);
  tRef.current = t;

  // ----- blocage des entrées non manette (le clavier ne sert qu'en démo / dev)
  useBlockInputs((e) => keyboard && !!KEYMAP[e.code]);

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
    let lastFrameAt = 0;
    let lastUiAt = 0;
    let lastUiKey = '';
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
      // miroir : une image toutes les 50 ms, les calques à chaque changement
      const link = linkRef.current;
      if (link?.open) {
        if (now - lastFrameAt >= MIRROR_FRAME_MS) {
          lastFrameAt = now;
          link.send(encodeFrame(game.sim, states.map((p) => p.connected)));
        }
        const uiKey = `${key}|${quitAllowedRef.current ? 1 : 0}`;
        if (uiKey !== lastUiKey || now - lastUiAt > 1000) {
          lastUiKey = uiKey;
          lastUiAt = now;
          link.send({ t: 'u', snap: s, quit: quitAllowedRef.current } satisfies MirrorUi);
        }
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
      {snap && <GameOverlays snap={snap} t={t} demo={demo} onQuit={quitButton ? () => quitRef.current() : null} />}
    </div>
  );
}
