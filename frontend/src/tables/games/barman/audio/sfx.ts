/**
 * Sons de Bar-Man : quelques bips synthétisés (WebAudio, oscillateurs), aucun
 * fichier à télécharger ni à décoder. Un seul AudioContext, créé à la demande.
 *
 * Les tables tournent avec --autoplay-policy=no-user-gesture-required (cf.
 * docs/agent-windows-tables-setup.md) : le son part sans geste préalable.
 */

import { EV } from '../sim/barmanSim';

type Wave = OscillatorType;

export interface BarManSfx {
  play(events: number): void;
  jingle(kind: 'join' | 'start' | 'tick'): void;
  dispose(): void;
}

export function createSfx(muted: boolean): BarManSfx {
  let ac: AudioContext | null = null;
  let master: GainNode | null = null;
  let glassFlip = false;
  let lastGlassAt = 0;

  function ctx(): AudioContext | null {
    if (muted) return null;
    if (!ac) {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ac = new Ctor();
        master = ac.createGain();
        master.gain.value = 0.18;
        master.connect(ac.destination);
      } catch {
        return null;
      }
    }
    if (ac.state === 'suspended') void ac.resume().catch(() => undefined);
    return ac;
  }

  function tone(freq: number, dur: number, wave: Wave = 'square', at = 0, to?: number, vol = 1): void {
    const a = ctx();
    if (!a || !master) return;
    const t0 = a.currentTime + at;
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  return {
    play(events) {
      if (!events || muted) return;
      if (events & EV.GLASS) {
        // tintement de verre, deux notes en alternance ; limité pour 4 joueurs
        const now = performance.now();
        if (now - lastGlassAt > 55) {
          lastGlassAt = now;
          glassFlip = !glassFlip;
          tone(glassFlip ? 1760 : 2093, 0.06, 'triangle', 0, undefined, 0.5);
        }
      }
      if (events & EV.PINT) {
        tone(220, 0.35, 'sawtooth', 0, 660, 0.6);
        tone(330, 0.35, 'square', 0.05, 990, 0.35);
      }
      if (events & EV.PINT_BACK) [659, 880, 1175].forEach((f, i) => tone(f, 0.12, 'triangle', i * 0.08, undefined, 0.5));
      if (events & EV.EAT_SPIRIT) tone(300, 0.28, 'square', 0, 1600, 0.6);
      if (events & EV.DEATH) {
        tone(660, 0.7, 'sawtooth', 0, 80, 0.7);
        tone(440, 0.6, 'triangle', 0.1, 60, 0.4);
      }
      if (events & EV.EXTRA_LIFE) [988, 1319, 1976].forEach((f, i) => tone(f, 0.12, 'square', i * 0.09, undefined, 0.5));
      if (events & EV.CLEAR) [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', i * 0.11, undefined, 0.5));
      if (events & EV.READY) [392, 523, 659, 784].forEach((f, i) => tone(f, 0.16, 'square', i * 0.14, undefined, 0.45));
      if (events & EV.OVER) [523, 440, 349, 262].forEach((f, i) => tone(f, 0.3, 'triangle', i * 0.22, undefined, 0.6));
    },
    jingle(kind) {
      if (kind === 'join') tone(880, 0.1, 'square', 0, 1320, 0.5);
      else if (kind === 'tick') tone(660, 0.08, 'square', 0, undefined, 0.45);
      else [523, 784, 1047].forEach((f, i) => tone(f, 0.15, 'square', i * 0.1, undefined, 0.5));
    },
    dispose() {
      void ac?.close().catch(() => undefined);
      ac = null;
      master = null;
    },
  };
}
