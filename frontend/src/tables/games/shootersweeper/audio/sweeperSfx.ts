/**
 * Sons de Shooter Sweeper, synthétisés en WebAudio (aucun fichier à charger).
 *
 * Bips de borne courts et discrets : dix tables jouent côte à côte, le volume
 * maître reste bas. Chaque son est un oscillateur ou un bruit de quelques
 * dizaines de millisecondes, détruit dès qu'il se termine : rien ne tourne
 * entre deux coups. Le contexte audio n'est créé qu'au premier geste
 * (politique d'autoplay de Chrome).
 */

export type SweeperCue = 'move' | 'reveal' | 'cascade' | 'flag' | 'unflag' | 'boom' | 'win';

export interface SweeperSfx {
  unlock(): void;
  play(cue: SweeperCue): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as typeof globalThis & { webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

const MASTER_GAIN = 0.32;

export function createSweeperSfx(): SweeperSfx {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;

  function ensure(): AudioContext | null {
    if (ctx) return ctx;
    const Ctor = audioCtor();
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_GAIN;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.6);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** bip carré/triangle avec glissando optionnel */
  function tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number) {
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function boom() {
    if (!ctx || !master || !noise) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, t0);
    filter.frequency.exponentialRampToValueAtTime(120, t0 + 0.55);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.9, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
    src.stop(t0 + 0.6);
    tone(140, 0.45, 'square', 0.25, 0, 40);
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') void c.resume();
    },
    play(cue) {
      if (muted || !ensure()) return;
      switch (cue) {
        case 'move':
          tone(1400, 0.025, 'square', 0.04);
          break;
        case 'reveal':
          tone(880, 0.05, 'square', 0.12, 0, 660);
          break;
        case 'cascade':
          [660, 880, 1100, 1320].forEach((f, k) => tone(f, 0.06, 'square', 0.1, k * 0.035));
          break;
        case 'flag':
          tone(520, 0.05, 'triangle', 0.25);
          tone(1040, 0.07, 'triangle', 0.2, 0.05);
          break;
        case 'unflag':
          tone(1040, 0.05, 'triangle', 0.2);
          tone(520, 0.07, 'triangle', 0.18, 0.05);
          break;
        case 'boom':
          boom();
          break;
        case 'win':
          [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, k) =>
            tone(f, k === 5 ? 0.4 : 0.12, 'square', 0.14, k * 0.11),
          );
          break;
      }
    },
    setMuted(value) {
      muted = value;
      if (master && ctx) master.gain.setValueAtTime(value ? 0 : MASTER_GAIN, ctx.currentTime);
    },
    dispose() {
      if (ctx) void ctx.close();
      ctx = null;
      master = null;
      noise = null;
    },
  };
}
