/**
 * Manettes de Bar-Man : jusqu'à 4, toutes branchées en USB sur le PC MASTER
 * de la table (c'est lui qui les reçoit déjà pour RetroArch). Le slave n'en a
 * aucune : il affiche l'image du master, il ne joue pas.
 *
 * Sondage de la Gamepad API à chaque image (requestAnimationFrame), sans
 * événement : Chromium ne garantit `gamepadconnected` qu'après un premier appui.
 *
 * LE REPOS N'EST PAS ZÉRO (cf. hooks/useGamepadActivity.ts, même leçon tirée
 * au bar) : les axes sont relevés à la première lecture de chaque manette et un
 * mouvement se mesure par rapport à ce repos ; un bouton déjà enfoncé au
 * branchement est ignoré jusqu'à son premier relâchement. Sans ça, une gâchette
 * qui repose à -1 ferait courir un Bar-Man tout seul, et un START coincé
 * fermerait le jeu.
 *
 * Mapping : celui de la Gamepad API « standard » (pads XInput, 8BitDo...).
 * Les encodeurs arcade sans mapping standard exposent souvent la croix sur un
 * axe « hat » (axe 9) : il est décodé aussi. Boutons :
 *   bouton 0 (ou 2)    rejoindre / prêt / passer : bouton du BAS, marqué B
 *                      sur les manettes du bar (disposition Nintendo), A sur
 *                      une manette Xbox
 *   bouton 1 (ou 3)    quitter sa place : bouton de DROITE, marqué A au bar
 * Les textes à l'écran suivent les manettes du bar : « B : prêt », « A : se
 * retirer ».
 *   START = 9          rejoindre ; MAINTENU 3 s = quitter Bar-Man
 */

import { D_DOWN, D_LEFT, D_NONE, D_RIGHT, D_UP, type Dir } from '../sim/barmanSim';

export const MAX_PADS = 4;

const BTN_A = [0, 2];
const BTN_B = [1, 3];
const BTN_START = 9;
const BTN_UP = 12;
const BTN_DOWN = 13;
const BTN_LEFT = 14;
const BTN_RIGHT = 15;
const AXIS_DEAD = 0.5;
const HAT_AXIS = 9;

export interface PadState {
  /** emplacement 0..3 (= index de la Gamepad API) */
  index: number;
  connected: boolean;
  /** direction demandée cette image */
  dir: Dir;
  /** fronts montants de cette image */
  aPressed: boolean;
  bPressed: boolean;
  startPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  /** START tenu depuis (performance.now()), null s'il est relâché */
  startHeldSince: number | null;
}

interface Calib {
  key: string;
  axes: number[];
  stuck: Set<number>;
}

interface Memory {
  calib: Calib | null;
  held: Set<number>;
  lastDirs: Dir[];
  dir: Dir;
  startSince: number | null;
}

/** clavier virtuel, en démo et en développement seulement */
export interface VirtualPad {
  dirs: Set<Dir>;
  a: boolean;
  b: boolean;
  start: boolean;
  /**
   * appuis vus depuis la dernière lecture : une touche enfoncée puis relâchée
   * entre deux images compte quand même (une manette, elle, tient ~80 ms)
   */
  taps: Set<'a' | 'b' | 'start' | Dir>;
}

function emptyMemory(): Memory {
  return { calib: null, held: new Set(), lastDirs: [], dir: D_NONE, startSince: null };
}

/** croix d'un encodeur arcade sur l'axe hat : -1 haut, puis sens horaire par pas de 2/7 */
function hatDirs(value: number): Dir[] {
  if (value < -1.05 || value > 1.05) return [];
  const step = Math.round((value + 1) / (2 / 7));
  switch (step) {
    case 0: return [D_UP];
    case 1: return [D_UP, D_RIGHT];
    case 2: return [D_RIGHT];
    case 3: return [D_DOWN, D_RIGHT];
    case 4: return [D_DOWN];
    case 5: return [D_DOWN, D_LEFT];
    case 6: return [D_LEFT];
    case 7: return [D_UP, D_LEFT];
    default: return [];
  }
}

export class PadReader {
  private readonly mem: Memory[] = Array.from({ length: MAX_PADS }, emptyMemory);
  private readonly out: PadState[] = Array.from({ length: MAX_PADS }, (_, index) => ({
    index,
    connected: false,
    dir: D_NONE,
    aPressed: false,
    bPressed: false,
    startPressed: false,
    leftPressed: false,
    rightPressed: false,
    startHeldSince: null,
  }));
  /** manettes clavier (démo / dev), prioritaires sur les emplacements vides */
  readonly virtual: Array<VirtualPad | null> = [null, null, null, null];

  poll(now: number): readonly PadState[] {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < MAX_PADS; i += 1) {
      const pad = pads[i] ?? null;
      const v = this.virtual[i];
      if (pad && pad.connected) this.readPad(i, pad, now);
      else if (v) this.readVirtual(i, v, now);
      else this.disconnect(i);
    }
    return this.out;
  }

  private disconnect(i: number): void {
    const o = this.out[i];
    if (o.connected) this.mem[i] = emptyMemory();
    o.connected = false;
    o.dir = D_NONE;
    o.aPressed = o.bPressed = o.startPressed = o.leftPressed = o.rightPressed = false;
    o.startHeldSince = null;
  }

  private readPad(i: number, pad: Gamepad, now: number): void {
    const m = this.mem[i];
    const key = `${pad.index}|${pad.id}`;
    if (!m.calib || m.calib.key !== key) {
      // nouvelle manette sur cet emplacement : relevé du repos
      this.mem[i] = emptyMemory();
      this.mem[i].calib = {
        key,
        axes: Array.from(pad.axes),
        stuck: new Set(pad.buttons.map((b, n) => (b.pressed ? n : -1)).filter((n) => n >= 0)),
      };
    }
    const mm = this.mem[i];
    const calib = mm.calib as Calib;
    const pressed = (n: number): boolean => {
      const b = pad.buttons[n];
      if (!b) return false;
      if (calib.stuck.has(n)) {
        if (!b.pressed) calib.stuck.delete(n);
        return false;
      }
      return b.pressed;
    };

    const dirs: Dir[] = [];
    if (pressed(BTN_UP)) dirs.push(D_UP);
    if (pressed(BTN_DOWN)) dirs.push(D_DOWN);
    if (pressed(BTN_LEFT)) dirs.push(D_LEFT);
    if (pressed(BTN_RIGHT)) dirs.push(D_RIGHT);
    const ax = (pad.axes[0] ?? 0) - (calib.axes[0] ?? 0);
    const ay = (pad.axes[1] ?? 0) - (calib.axes[1] ?? 0);
    if (Math.abs(ax) > AXIS_DEAD || Math.abs(ay) > AXIS_DEAD) {
      if (Math.abs(ax) >= Math.abs(ay)) dirs.push(ax < 0 ? D_LEFT : D_RIGHT);
      else dirs.push(ay < 0 ? D_UP : D_DOWN);
    }
    if (pad.mapping !== 'standard' && pad.axes.length > HAT_AXIS) {
      const rest = calib.axes[HAT_AXIS] ?? 0;
      const value = pad.axes[HAT_AXIS];
      // un hat au repos est hors de [-1, 1] (souvent 3,28) : sinon ce n'en est pas un
      if (Math.abs(rest) > 1.05) dirs.push(...hatDirs(value));
    }

    this.write(i, now, dirs, BTN_A.some(pressed), BTN_B.some(pressed), pressed(BTN_START));
  }

  private readVirtual(i: number, v: VirtualPad, now: number): void {
    const dirs = [...v.dirs];
    for (const tap of v.taps) if (typeof tap === 'number' && !dirs.includes(tap)) dirs.push(tap);
    this.write(i, now, dirs, v.a || v.taps.has('a'), v.b || v.taps.has('b'), v.start || v.taps.has('start'));
    v.taps.clear();
  }

  private write(i: number, now: number, dirs: Dir[], a: boolean, b: boolean, start: boolean): void {
    const m = this.mem[i];
    const o = this.out[i];
    o.connected = true;

    // une direction qui vient d'apparaître l'emporte (virage en diagonale)
    const fresh = dirs.find((d) => !m.lastDirs.includes(d));
    if (fresh !== undefined) m.dir = fresh;
    else if (!dirs.includes(m.dir)) m.dir = dirs[0] ?? D_NONE;
    o.leftPressed = dirs.includes(D_LEFT) && !m.lastDirs.includes(D_LEFT);
    o.rightPressed = dirs.includes(D_RIGHT) && !m.lastDirs.includes(D_RIGHT);
    m.lastDirs = dirs;
    o.dir = m.dir;

    o.aPressed = a && !m.held.has(0);
    o.bPressed = b && !m.held.has(1);
    o.startPressed = start && !m.held.has(9);
    if (a) m.held.add(0); else m.held.delete(0);
    if (b) m.held.add(1); else m.held.delete(1);
    if (start) m.held.add(9); else m.held.delete(9);

    if (start) m.startSince ??= now;
    else m.startSince = null;
    o.startHeldSince = m.startSince;
  }
}
