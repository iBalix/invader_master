/**
 * Manettes USB / joysticks de borne (Gamepad API) pour Snake & Shots.
 *
 *   - croix directionnelle (boutons 12-15) ou stick gauche (axes 0/1) :
 *     direction ;
 *   - A / B / X / Y (0-3) : action (démarrer, pause, rejouer) ;
 *   - Start (9) : pause ; Select / Back (8) : retour.
 *
 * Détection de FRONT (appui, pas maintien), comme gamepadFlap de Flappy Bar :
 * les boutons déjà enfoncés quand la manette apparaît sont ignorés jusqu'à
 * leur premier relâchement (le repos d'une manette n'est pas toujours zéro).
 *
 * État pré-alloué en tableaux typés (4 manettes × 17 boutons) : la lecture
 * ne crée rien, hormis le tableau que renvoie navigator.getGamepads()
 * lui-même. La boucle de sondage (usePadInput) ne tourne que si une manette
 * est branchée : sans manette, coût nul.
 */

import { useEffect, useRef } from 'react';
import type { Dir } from './snakeEngine';

export type PadButton = 'action' | 'start' | 'back';

export interface PadHandlers {
  onDir(d: Dir): void;
  onButton(b: PadButton): void;
}

const MAX_PADS = 4;
const BTN = 17;
const AXIS_ON = 0.6;
const AXIS_OFF = 0.35;
/** bouton -> direction (croix) ; -1 sinon */
const DPAD: readonly number[] = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 2, 3, 1, -1];

export function createPadReader(handlers: { current: PadHandlers }) {
  const seen = new Uint8Array(MAX_PADS);
  const pressed = new Uint8Array(MAX_PADS * BTN);
  const suspect = new Uint8Array(MAX_PADS * BTN);
  /** direction actuelle du stick par manette (-1 au centre) */
  const stick = new Int8Array(MAX_PADS).fill(-1);

  function press(b: number) {
    const h = handlers.current;
    const d = DPAD[b];
    if (d >= 0) h.onDir(d as Dir);
    else if (b <= 3) h.onButton('action');
    else if (b === 9) h.onButton('start');
    else if (b === 8) h.onButton('back');
  }

  return {
    poll(): void {
      if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      for (let p = 0; p < pads.length && p < MAX_PADS; p += 1) {
        const pad = pads[p];
        if (!pad || !pad.connected) {
          seen[p] = 0;
          continue;
        }
        const base = p * BTN;
        const n = pad.buttons.length < BTN ? pad.buttons.length : BTN;
        if (!seen[p]) {
          seen[p] = 1;
          for (let i = 0; i < BTN; i += 1) {
            const down = i < n && pad.buttons[i].pressed ? 1 : 0;
            pressed[base + i] = down;
            suspect[base + i] = down;
          }
          stick[p] = -1;
          continue;
        }
        for (let i = 0; i < n; i += 1) {
          const down = pad.buttons[i].pressed ? 1 : 0;
          if (down && !pressed[base + i] && !suspect[base + i]) press(i);
          if (!down) suspect[base + i] = 0;
          pressed[base + i] = down;
        }
        // stick : une direction par franchissement de seuil (hystérésis)
        if (pad.axes.length >= 2) {
          const ax = pad.axes[0];
          const ay = pad.axes[1];
          const mx = ax < 0 ? -ax : ax;
          const my = ay < 0 ? -ay : ay;
          let d = -1;
          if (mx >= AXIS_ON || my >= AXIS_ON) d = mx > my ? (ax > 0 ? 1 : 3) : ay > 0 ? 2 : 0;
          else if (mx > AXIS_OFF || my > AXIS_OFF) d = stick[p];
          if (d !== stick[p]) {
            stick[p] = d;
            if (d >= 0) handlers.current.onDir(d as Dir);
          }
        }
      }
    },
  };
}

/**
 * Sonde les manettes à chaque frame, mais seulement tant qu'au moins une est
 * branchée (événements gamepadconnected / gamepaddisconnected).
 */
export function usePadInput(handlers: PadHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const reader = createPadReader(ref);
    let raf = 0;
    const loop = () => {
      reader.poll();
      raf = window.requestAnimationFrame(loop);
    };
    const anyPad = () => {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i += 1) if (pads[i]?.connected) return true;
      return false;
    };
    const sync = () => {
      if (anyPad()) {
        if (!raf) raf = window.requestAnimationFrame(loop);
      } else if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    sync();
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    return () => {
      window.removeEventListener('gamepadconnected', sync);
      window.removeEventListener('gamepaddisconnected', sync);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);
}
