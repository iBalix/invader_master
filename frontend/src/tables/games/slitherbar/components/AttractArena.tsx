/**
 * Vitrine du lobby : quelques serpents de démonstration qui ondulent sur la
 * grille néon, dessinés avec le même moteur que la partie (drawSnake,
 * drawBackground). Simulation locale minuscule, 30 images par seconde au
 * plus ; en mode perf réduit, une seule image fixe.
 */

import { useEffect, useRef } from 'react';
import { SKINS } from '../art/skins';
import { drawBackground, drawSnake, type Camera } from '../engine/renderer';

interface Props {
  reduced: boolean;
  width?: number;
  height?: number;
}

interface DemoSnake {
  skin: number;
  xs: Float32Array;
  ys: Float32Array;
  n: number;
  angle: number;
  phase: number;
  speed: number;
}

const POINTS = 46;
const SPACING = 9;
const R = 13;
const FRAME_MS = 1000 / 30;

function makeSnakes(): DemoSnake[] {
  return SKINS.slice(0, 5).map((_, i) => {
    const xs = new Float32Array(POINTS);
    const ys = new Float32Array(POINTS);
    const angle = (i / 5) * Math.PI * 2;
    const x0 = Math.cos(angle) * 160;
    const y0 = Math.sin(angle) * 120;
    for (let p = 0; p < POINTS; p++) {
      xs[p] = x0 - Math.cos(angle) * SPACING * p;
      ys[p] = y0 - Math.sin(angle) * SPACING * p;
    }
    return { skin: [0, 1, 3, 4, 5][i], xs, ys, n: POINTS, angle, phase: i * 1.7, speed: 95 + i * 8 };
  });
}

function stepSnake(s: DemoSnake, dt: number, t: number, bound: number): void {
  // virage sinueux, et retour vers le centre quand on s'éloigne trop
  s.angle += Math.sin(t / 900 + s.phase) * 1.8 * dt;
  const d = Math.hypot(s.xs[0], s.ys[0]);
  if (d > bound) {
    const toCenter = Math.atan2(-s.ys[0], -s.xs[0]);
    let diff = toCenter - s.angle;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    s.angle += Math.sign(diff) * Math.min(Math.abs(diff), 2.6 * dt);
  }
  s.xs[0] += Math.cos(s.angle) * s.speed * dt;
  s.ys[0] += Math.sin(s.angle) * s.speed * dt;
  for (let i = 1; i < s.n; i++) {
    const dx = s.xs[i - 1] - s.xs[i];
    const dy = s.ys[i - 1] - s.ys[i];
    const dd = Math.sqrt(dx * dx + dy * dy);
    if (dd > SPACING) {
      const k = (dd - SPACING) / dd;
      s.xs[i] += dx * k;
      s.ys[i] += dy * k;
    }
  }
}

export default function AttractArena({ reduced, width = 472, height = 520 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const snakes = makeSnakes();
    const cam: Camera = { x: 0, y: 0, zoom: 0.9 };
    const bound = Math.min(width, height) * 0.5;
    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const draw = (now: number) => {
      // la caméra dérive doucement : la parallaxe de la grille se voit
      cam.x = Math.sin(now / 4000) * 120;
      cam.y = Math.cos(now / 5200) * 90;
      drawBackground(ctx, cam, 100_000, width, height);
      for (const s of snakes) drawSnake(ctx, cam, s.skin, s.xs, s.ys, s.n, R, 1, 0, now, width, height);
    };

    if (reduced) {
      for (let i = 0; i < 60; i++) for (const s of snakes) stepSnake(s, 1 / 30, i * 33, bound);
      draw(0);
      return;
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      acc += now - last;
      last = now;
      if (acc < FRAME_MS) return;
      const dt = Math.min(0.1, acc / 1000);
      acc = 0;
      for (const s of snakes) stepSnake(s, dt, now, bound);
      draw(now);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced, width, height]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className="rounded-3xl border border-white/10"
      style={{ width, height, boxShadow: '0 0 40px rgba(51,226,255,0.12)' }}
    />
  );
}
