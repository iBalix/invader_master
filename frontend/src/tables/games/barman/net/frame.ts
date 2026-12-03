/**
 * Images du miroir logiciel de Bar-Man : ce que le master envoie au slave.
 *
 * Seulement ce que le moteur de rendu dessine : positions déjà calculées
 * (arrondies au centième de case), états, scores, et les 851 cases de verres
 * en une chaîne de chiffres. ~2 Ko par image, ~20 images par seconde.
 *
 * Le slave reconstruit un SimState « de façade » que BarManView dessine comme
 * s'il venait de la vraie simulation, en interpolant les positions entre les
 * deux dernières images reçues : l'animation reste fluide à 60 i/s.
 */

import {
  D_NONE,
  type BarMan,
  type Dir,
  type GameMode,
  type Phase,
  type SimState,
  type Spirit,
  type SpiritMode,
  type Winner,
  moverX,
  moverY,
  spiritPos,
} from '../sim/barmanSim';
import type { Snapshot } from '../engine/game';

const BARMAN_STATES = ['alive', 'dead', 'out'] as const;
const SPIRIT_MODES: readonly SpiritMode[] = ['house', 'leaving', 'active', 'eyes', 'entering'];

/** [slot, x, y, dir, facing, état, diedAt, invulnUntil, vies, score] */
type BarManRow = [number, number, number, number, number, number, number, number, number, number];
/** [type, pilote|-1, mode, x, y, dir, effrayé, score, popup x, popup y, popup valeur, popup fin] */
type SpiritRow = [number, number, number, number, number, number, number, number, number, number, number, number];

export interface MirrorFrame {
  t: 'f';
  /** frame de la sim */
  f: number;
  ph: Phase;
  lv: number;
  md: GameMode;
  at: 0 | 1;
  fu: number;
  rm: number;
  w: Winner;
  it: string;
  /** cartes : manettes branchées (1/0) */
  pd: string;
  b: BarManRow[];
  s: SpiritRow[];
}

export interface MirrorUi {
  t: 'u';
  snap: Snapshot;
  /** le bouton « Quitter » du lobby est-il proposé (option de la fiche du jeu) */
  quit: boolean;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function encodeFrame(s: SimState, pads: readonly boolean[]): MirrorFrame {
  let items = '';
  for (let i = 0; i < s.items.length; i += 1) items += s.items[i];
  return {
    t: 'f',
    f: s.frame,
    ph: s.phase,
    lv: s.level,
    md: s.mode,
    at: s.attract ? 1 : 0,
    fu: s.frightUntil,
    rm: s.remaining,
    w: s.winner,
    it: items,
    pd: pads.map((p) => (p ? '1' : '0')).join(''),
    b: s.barmen.map((b) => [
      b.slot,
      r2(moverX(b.m)),
      r2(moverY(b.m)),
      b.m.dir,
      b.facing,
      BARMAN_STATES.indexOf(b.state),
      b.diedAt,
      b.invulnUntil,
      b.lives,
      b.score,
    ]),
    s: s.spirits.map((sp) => {
      const p = spiritPos(sp);
      const pop = sp.popup;
      return [
        sp.kind,
        sp.pilot ?? -1,
        SPIRIT_MODES.indexOf(sp.mode),
        r2(p.x),
        r2(p.y),
        sp.mode === 'active' || sp.mode === 'eyes' ? sp.m.dir : D_NONE,
        sp.frightened ? 1 : 0,
        sp.score,
        pop ? r2(pop.x) : 0,
        pop ? r2(pop.y) : 0,
        pop ? pop.value : 0,
        pop ? pop.until : 0,
      ];
    }),
  };
}

function lerp(a: number, b: number, k: number): number {
  // saut de plus de 2 cases (tunnel, réapparition) : pas d'interpolation
  return Math.abs(b - a) > 2 ? b : a + (b - a) * k;
}

/**
 * SimState de façade pour le rendu. `prev` et `k` (0..1) interpolent les
 * positions entre l'avant-dernière et la dernière image.
 */
export function frameToSim(cur: MirrorFrame, prev: MirrorFrame | null, k: number): SimState {
  const items = new Uint8Array(cur.it.length);
  for (let i = 0; i < cur.it.length; i += 1) items[i] = cur.it.charCodeAt(i) - 48;

  const barmen: BarMan[] = cur.b.map((row, i) => {
    const before = prev?.b[i];
    const x = before && before[0] === row[0] ? lerp(before[1], row[1], k) : row[1];
    const y = before && before[0] === row[0] ? lerp(before[2], row[2], k) : row[2];
    return {
      slot: row[0],
      m: { tx: x, ty: y, dir: row[3] as Dir, t: 0 },
      facing: row[4] as Dir,
      state: BARMAN_STATES[row[5]] ?? 'alive',
      diedAt: row[6],
      invulnUntil: row[7],
      lives: row[8],
      score: row[9],
      respawnAt: 0,
      combo: 0,
      nextLifeAt: 0,
      glasses: 0,
    };
  });

  const spirits: Spirit[] = cur.s.map((row, i) => {
    const before = prev?.s[i];
    const x = before ? lerp(before[3], row[3], k) : row[3];
    const y = before ? lerp(before[4], row[4], k) : row[4];
    return {
      kind: row[0],
      pilot: row[1] >= 0 ? row[1] : null,
      mode: SPIRIT_MODES[row[2]] ?? 'active',
      m: { tx: x, ty: y, dir: row[5] as Dir, t: 0 },
      fx: x,
      fy: y,
      releaseAt: 0,
      frightened: row[6] === 1,
      score: row[7],
      catches: 0,
      popup: row[11] ? { x: row[8], y: row[9], value: row[10], until: row[11] } : null,
      wander: null,
    };
  });

  return {
    frame: cur.f,
    mode: cur.md,
    level: cur.lv,
    phase: cur.ph,
    phaseUntil: 0,
    items,
    remaining: cur.rm,
    barmen,
    spirits,
    frightUntil: cur.fu,
    modeClock: 0,
    winner: cur.w,
    events: 0,
    attract: cur.at === 1,
    rng: () => 0,
    wobble: 0,
    pintQuarters: [],
  };
}
