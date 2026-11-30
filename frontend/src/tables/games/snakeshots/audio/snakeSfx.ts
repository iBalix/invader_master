/**
 * Sons de Snake & Shots, synthétisés en WebAudio (aucun fichier à charger),
 * sur le modèle de Bar Mined (audio/minedSfx.ts).
 *
 * Bips de borne courts et discrets : dix tables jouent côte à côte, le volume
 * maître reste bas. Chaque son est un oscillateur ou un bruit de quelques
 * dizaines de millisecondes, détruit dès qu'il se termine. Le contexte audio
 * n'est créé qu'au premier geste (politique d'autoplay de Chrome).
 */

export type SnakeCue = 'start' | 'glass' | 'lemon' | 'shot' | 'bonus' | 'expire' | 'happyEnd' | 'pause' | 'die' | 'record';

export interface SnakeSfx {
  unlock(): void;
  play(cue: SnakeCue): void;
  setMuted(muted: boolean): void;
  dispose(): void;
}

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as typeof globalThis & { webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

const MASTER_GAIN = 0.3;

export function createSnakeSfx(): SnakeSfx {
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
    const len = Math.floor(ctx.sampleRate * 0.5);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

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

  function crash() {
    if (!ctx || !master || !noise) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3000, t0);
    filter.frequency.exponentialRampToValueAtTime(150, t0 + 0.45);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.7, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    src.connect(filter).connect(gain).connect(master);
    src.start(t0);
    src.stop(t0 + 0.5);
    tone(330, 0.5, 'square', 0.18, 0.05, 55);
  }

  return {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') void c.resume();
    },
    play(cue) {
      if (muted || !ensure()) return;
      switch (cue) {
        case 'start':
          [392, 523.25, 659.25].forEach((f, k) => tone(f, 0.08, 'square', 0.12, k * 0.07));
          break;
        case 'glass':
          // « glouglou » : deux bips montants
          tone(660, 0.05, 'square', 0.13, 0, 990);
          tone(990, 0.06, 'square', 0.1, 0.05, 1320);
          break;
        case 'lemon':
          tone(1200, 0.08, 'triangle', 0.22, 0, 600);
          tone(900, 0.08, 'triangle', 0.16, 0.06, 450);
          break;
        case 'shot':
          [784, 988, 1175, 1568].forEach((f, k) => tone(f, 0.07, 'square', 0.12, k * 0.05));
          break;
        case 'bonus':
          tone(1760, 0.05, 'triangle', 0.12);
          tone(2093, 0.06, 'triangle', 0.1, 0.06);
          break;
        case 'expire':
          tone(520, 0.08, 'triangle', 0.1, 0, 260);
          break;
        case 'happyEnd':
          tone(880, 0.08, 'square', 0.1, 0, 440);
          tone(660, 0.1, 'square', 0.08, 0.08, 330);
          break;
        case 'pause':
          tone(440, 0.06, 'triangle', 0.18);
          break;
        case 'die':
          crash();
          break;
        case 'record':
          [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, k) =>
            tone(f, k === 5 ? 0.4 : 0.12, 'square', 0.13, 0.5 + k * 0.11),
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
