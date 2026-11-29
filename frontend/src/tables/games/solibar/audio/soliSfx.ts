/**
 * Effets sonores synthétisés (WebAudio, aucun fichier), sur le modèle de
 * games/flappybar/audio/flapSfx.ts : quelques oscillateurs avec enveloppe,
 * contexte audio créé au premier geste du joueur (politique d'autoplay).
 * Rien ne tourne entre deux sons : chaque note s'arrête d'elle-même.
 */

export type SoliCue = 'pick' | 'drop' | 'flip' | 'draw' | 'error' | 'foundation' | 'win';

export interface SoliSfx {
  unlock(): void;
  play(cue: SoliCue): void;
  dispose(): void;
}

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as typeof globalThis & { webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export function createSoliSfx(): SoliSfx {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let disposed = false;

  const ensure = (): AudioContext | null => {
    if (disposed) return null;
    if (ctx) return ctx;
    const Ctor = audioCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  };

  const tone = (type: OscillatorType, f0: number, f1: number, at: number, dur: number, gain: number) => {
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  return {
    unlock() {
      const ac = ensure();
      if (ac && ac.state === 'suspended') void ac.resume();
    },
    play(cue) {
      if (!ensure() || ctx?.state !== 'running') return;
      switch (cue) {
        case 'pick':
          tone('triangle', 520, 700, 0, 0.06, 0.18);
          break;
        case 'drop':
          tone('triangle', 330, 220, 0, 0.08, 0.22);
          break;
        case 'flip':
          tone('square', 900, 1300, 0, 0.04, 0.06);
          break;
        case 'draw':
          tone('triangle', 640, 480, 0, 0.05, 0.14);
          break;
        case 'error':
          tone('square', 160, 120, 0, 0.14, 0.12);
          break;
        case 'foundation':
          tone('square', 660, 660, 0, 0.06, 0.1);
          tone('square', 990, 990, 0.06, 0.09, 0.1);
          break;
        case 'win':
          [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone('square', f, f, i * 0.11, 0.16, 0.12));
          break;
      }
    },
    dispose() {
      disposed = true;
      void ctx?.close().catch(() => undefined);
      ctx = null;
      master = null;
    },
  };
}
