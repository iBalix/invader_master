/**
 * Écran du SLAVE pendant une partie de Bar-Man : le miroir logiciel du master.
 *
 * Le master envoie ~20 fois par seconde ce qu'il dessine (net/frame.ts) par le
 * pont /ws/barman ; cette page le redessine avec le même moteur de rendu et les
 * mêmes calques (lobby, résultats, jauge START). Les positions sont
 * interpolées entre les deux dernières images : l'animation tourne à 60 i/s.
 *
 * Cette page ne joue pas : aucune manette lue, aucun son, clavier, souris et
 * tactile bloqués. Une seule exception : le bouton « Quitter » du lobby (si
 * l'option de la fiche du jeu le propose), qui envoie la demande au master.
 *
 * Si la bascule matérielle de la dalle fonctionne (WebCall.ps1), cette page est
 * de toute façon recouverte par l'image HDMI du master ; ses touchers arrivent
 * quand même ici, d'où le bouton « Quitter » aligné sur celui du master.
 */

import { useEffect, useRef, useState } from 'react';
import { useT } from '../../../i18n/useT';
import type { LaunchOrderView } from '../../../lib/gameLaunch';
import { getHostname, parseHostname } from '../../../lib/hostname';
import { PLAYER_COLORS } from '../art/palette';
import { warmSprites } from '../art/sprites';
import GameOverlays, { FONTS, useBlockInputs, viewTexts } from '../components/Overlays';
import type { Snapshot } from '../engine/game';
import { BarManView, VIEW_H, VIEW_W } from '../engine/render';
import { frameToSim, type MirrorFrame, type MirrorUi } from '../net/frame';
import { MirrorLink, mirrorWsUrl } from '../net/mirrorLink';
import '../barman.css';

/** au-delà, le master ne répond plus : message d'attente par-dessus l'image */
const STALE_MS = 3000;

export default function BarManMirror({ order }: { order: LaunchOrderView }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const linkRef = useRef<MirrorLink | null>(null);
  const [ui, setUi] = useState<{ snap: Snapshot; quit: boolean } | null>(null);
  const [stale, setStale] = useState(true);
  const tRef = useRef(t);
  tRef.current = t;
  // la phase courante, lue par la boucle de rendu sans la relancer
  const phaseRef = useRef<Snapshot['phase'] | null>(null);
  phaseRef.current = ui?.snap.phase ?? null;

  useBlockInputs(() => false);

  useEffect(() => {
    const identity = parseHostname(getHostname());
    const canvas = canvasRef.current;
    if (!identity || !canvas) return;
    let alive = true;
    let raf = 0;
    let view: BarManView | null = null;
    let cur: { frame: MirrorFrame; at: number } | null = null;
    let prev: { frame: MirrorFrame; at: number } | null = null;
    let lastLevel = -1;
    let lastUiKey = '';
    let wasStale = true;

    const link = new MirrorLink(mirrorWsUrl(identity.tableId, 'slave', order.id), (msg) => {
      const m = msg as MirrorFrame | MirrorUi;
      if (m.t === 'f') {
        prev = cur;
        cur = { frame: m, at: performance.now() };
      } else if (m.t === 'u') {
        const key = JSON.stringify(m);
        if (key !== lastUiKey) {
          lastUiKey = key;
          setUi({ snap: m.snap, quit: m.quit });
        }
      }
    });
    linkRef.current = link;

    function frame(now: number) {
      if (!alive) return;
      const isStale = !cur || now - cur.at > STALE_MS;
      if (isStale !== wasStale) {
        wasStale = isStale;
        setStale(isStale);
      }
      if (view && cur) {
        // interpolation entre les deux dernières images, sur leur intervalle réel
        const span = prev ? Math.max(16, cur.at - prev.at) : 50;
        const k = prev ? Math.min(1, (now - cur.at) / span) : 1;
        const sim = frameToSim(cur.frame, prev?.frame ?? null, k);
        if (sim.level !== lastLevel) {
          lastLevel = sim.level;
          view.resetItems();
        }
        const phase = phaseRef.current;
        view.draw(sim, now, {
          dim: phase === 'lobby' || phase === 'countdown' || phase === 'results' || phase === 'exiting',
          pads: cur.frame.pd.split('').map((c) => c === '1'),
        });
      }
      raf = requestAnimationFrame(frame);
    }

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
      link.close();
      linkRef.current = null;
    };
    // une connexion par ordre de lancement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  return (
    <div className="barman-root relative h-full w-full overflow-hidden bg-[#070512]">
      <canvas ref={canvasRef} width={VIEW_W} height={VIEW_H} className="absolute inset-0 h-full w-full" />
      {ui && (
        <GameOverlays
          snap={ui.snap}
          t={t}
          demo={false}
          onQuit={ui.quit ? () => linkRef.current?.send({ t: 'quit' }) : null}
        />
      )}
      {stale && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#070512]/85 text-center">
          <div className="barman-title text-6xl">BAR-MAN</div>
          <div className="mt-6 font-display text-3xl uppercase tracking-widest text-white/70">
            {t('table.barman.mirror.wait', 'Connexion à l’écran principal…')}
          </div>
        </div>
      )}
    </div>
  );
}
