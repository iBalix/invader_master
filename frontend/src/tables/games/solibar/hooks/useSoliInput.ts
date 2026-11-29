/**
 * Clavier, joystick de borne et manettes USB -> actions du curseur.
 *
 * Clavier : même mapping que Bar Invaders (flèches, ZQSD et WASD) et que
 * Flappy Bar (Espace = action), plus les touches par défaut de MAME qu'envoie
 * un encodeur de borne (Ctrl gauche = bouton 1, Alt gauche = bouton 2,
 * Maj gauche = bouton 4, 1 = start joueur 1). Voir README du jeu.
 *
 * Manettes : sondées UNIQUEMENT tant qu'une manette est branchée (boucle
 * requestAnimationFrame démarrée par `gamepadconnected`, arrêtée quand il n'y
 * en a plus). Sans manette, ce hook ne coûte rien entre deux touches. Les
 * boutons déjà enfoncés à l'apparition de la manette sont ignorés jusqu'à
 * leur relâchement (même prudence que gamepadFlap.ts : le repos n'est pas
 * zéro sur certaines manettes). Croix et stick se répètent quand on les
 * maintient, comme un curseur de menu.
 */

import { useEffect, useRef } from 'react';

export type SoliAction = 'up' | 'down' | 'left' | 'right' | 'select' | 'cancel' | 'undo' | 'draw' | 'new' | 'auto';

const KEYS: Record<string, SoliAction> = {
  ArrowUp: 'up',
  KeyW: 'up',
  KeyZ: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  KeyQ: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'select',
  NumpadEnter: 'select',
  Space: 'select',
  ControlLeft: 'select',
  Escape: 'cancel',
  AltLeft: 'cancel',
  Backspace: 'undo',
  KeyU: 'undo',
  Tab: 'draw',
  KeyT: 'draw',
  ShiftLeft: 'draw',
  KeyF: 'auto',
  KeyN: 'new',
  KeyR: 'new',
  Digit1: 'new',
};

const DIRECTIONS: ReadonlySet<SoliAction> = new Set(['up', 'down', 'left', 'right']);

/** manette standard (W3C) : croix 12-15, A 0, B 1, X 2, Y 3, Select 8, Start 9 */
const PAD_BUTTONS: Record<number, SoliAction> = {
  0: 'select',
  1: 'cancel',
  2: 'undo',
  3: 'draw',
  8: 'auto',
  9: 'new',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

const REPEAT_DELAY_MS = 320;
const REPEAT_EVERY_MS = 110;
const AXIS_THRESHOLD = 0.55;

interface PadState {
  pressed: Set<SoliAction>;
  suspect: Set<number>;
  heldDir: SoliAction | null;
  nextRepeat: number;
}

/** actions enfoncées sur une manette (boutons + stick gauche) */
function padActions(pad: Gamepad, suspect: Set<number>): Set<SoliAction> {
  const out = new Set<SoliAction>();
  pad.buttons.forEach((b, i) => {
    if (!b.pressed) {
      suspect.delete(i);
      return;
    }
    const action = PAD_BUTTONS[i];
    if (action && !suspect.has(i)) out.add(action);
  });
  const [ax = 0, ay = 0] = pad.axes;
  if (ax <= -AXIS_THRESHOLD) out.add('left');
  else if (ax >= AXIS_THRESHOLD) out.add('right');
  if (ay <= -AXIS_THRESHOLD) out.add('up');
  else if (ay >= AXIS_THRESHOLD) out.add('down');
  return out;
}

export function useSoliInput(onAction: (action: SoliAction) => void, enabled = true): void {
  const handler = useRef(onAction);
  handler.current = onAction;

  // ----- clavier
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const action = KEYS[e.code];
      if (!action) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      if (e.repeat && !DIRECTIONS.has(action)) return;
      handler.current(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);

  // ----- manettes
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = new Map<string, PadState>();
    let raf = 0;

    const connected = (): Gamepad[] => Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p && p.connected);

    const poll = () => {
      raf = 0;
      const list = connected();
      if (list.length === 0) {
        pads.clear();
        return; // plus de manette : on arrête de sonder
      }
      const now = performance.now();
      for (const pad of list) {
        const key = `${pad.index}|${pad.id}`;
        let st = pads.get(key);
        if (!st) {
          st = {
            pressed: new Set(),
            suspect: new Set(pad.buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0)),
            heldDir: null,
            nextRepeat: 0,
          };
          pads.set(key, st);
        }
        const down = padActions(pad, st.suspect);
        for (const action of down) {
          if (!st.pressed.has(action)) {
            handler.current(action);
            if (DIRECTIONS.has(action)) {
              st.heldDir = action;
              st.nextRepeat = now + REPEAT_DELAY_MS;
            }
          }
        }
        if (st.heldDir && !down.has(st.heldDir)) st.heldDir = null;
        if (st.heldDir && now >= st.nextRepeat) {
          handler.current(st.heldDir);
          st.nextRepeat = now + REPEAT_EVERY_MS;
        }
        st.pressed = down;
      }
      raf = requestAnimationFrame(poll);
    };

    const start = () => {
      if (!raf) raf = requestAnimationFrame(poll);
    };
    window.addEventListener('gamepadconnected', start);
    // une manette déjà branchée avant l'ouverture de la page
    if (connected().length > 0) start();
    return () => {
      window.removeEventListener('gamepadconnected', start);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enabled]);
}
