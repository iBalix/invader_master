/**
 * Entrées clavier et manette de Shooter Sweeper, ramenées à une poignée
 * d'actions. Le tactile et la souris sont gérés par la grille elle-même.
 *
 * Clavier (e.code, donc la touche PHYSIQUE : ZQSD sur AZERTY = WASD) :
 *   flèches / ZQSD           déplacer le curseur
 *   Entrée / Espace          creuser (accord sur un chiffre ouvert)
 *   F / Shift / Ctrl / X     drapeau
 *   R / F2 / 1               recommencer (1 = START joueur 1 des encodeurs de borne)
 *   Échap                    retour au choix du niveau
 *   M                        couper / remettre le son
 * Les encodeurs de borne type I-PAC envoient Ctrl, Alt, Espace, Shift pour
 * les boutons du joueur 1 : Espace creuse, Ctrl et Shift posent le drapeau.
 *
 * Manette (mapping standard du navigateur) :
 *   croix / stick gauche     déplacer (répétition automatique si maintenu)
 *   A (0)                    creuser
 *   B (1), X (2), Y (3)      drapeau
 *   START (9)                recommencer
 *   SELECT (8)               retour au choix du niveau
 *
 * Sondage des manettes à 20 Hz (setInterval, même choix que
 * useGamepadActivity), et SEULEMENT quand une manette est branchée : sans
 * manette, aucune minuterie ne tourne. Axes et boutons sont lus par rapport à
 * leur position de REPOS relevée au branchement (cf. useGamepadActivity : le
 * repos n'est pas zéro sur une partie du parc).
 */

import { useEffect, useRef } from 'react';

export type SweeperAction = 'up' | 'down' | 'left' | 'right' | 'primary' | 'secondary' | 'restart' | 'back' | 'mute';

const KEYS: Record<string, SweeperAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  Enter: 'primary',
  NumpadEnter: 'primary',
  Space: 'primary',
  KeyF: 'secondary',
  KeyX: 'secondary',
  ShiftLeft: 'secondary',
  ShiftRight: 'secondary',
  ControlLeft: 'secondary',
  ControlRight: 'secondary',
  KeyR: 'restart',
  F2: 'restart',
  Digit1: 'restart',
  Escape: 'back',
  KeyM: 'mute',
};

const DIRECTIONS: ReadonlySet<SweeperAction> = new Set(['up', 'down', 'left', 'right']);

const POLL_MS = 50;
const REPEAT_DELAY_MS = 280;
const REPEAT_EVERY_MS = 90;
const AXIS_THRESHOLD = 0.5;

const BUTTONS: Record<number, SweeperAction> = {
  0: 'primary',
  1: 'secondary',
  2: 'secondary',
  3: 'secondary',
  8: 'back',
  9: 'restart',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

interface PadRef {
  axes: number[];
  suspect: Set<number>;
  held: Map<SweeperAction, number>;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

export function useSweeperInput(onAction: (action: SweeperAction) => void, enabled = true): void {
  const handler = useRef(onAction);
  handler.current = onAction;

  // ----- clavier
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const action = KEYS[e.code];
      if (!action || isTyping(e.target) || e.altKey || e.metaKey) return;
      e.preventDefault();
      // seuls les déplacements se répètent quand la touche reste enfoncée
      if (e.repeat && !DIRECTIONS.has(action)) return;
      handler.current(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);

  // ----- manettes
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = new Map<string, PadRef>();
    let timer: number | null = null;

    const poll = () => {
      const now = performance.now();
      let any = false;
      for (const pad of navigator.getGamepads()) {
        if (!pad || !pad.connected) continue;
        any = true;
        const key = `${pad.index}|${pad.id}`;
        let ref = pads.get(key);
        if (!ref) {
          ref = {
            axes: Array.from(pad.axes),
            suspect: new Set(pad.buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0)),
            held: new Map(),
          };
          pads.set(key, ref);
          continue;
        }
        const down = new Set<SweeperAction>();
        pad.buttons.forEach((b, i) => {
          if (!b.pressed) {
            ref!.suspect.delete(i);
            return;
          }
          const action = BUTTONS[i];
          if (action && !ref!.suspect.has(i)) down.add(action);
        });
        const dx = (pad.axes[0] ?? 0) - (ref.axes[0] ?? 0);
        const dy = (pad.axes[1] ?? 0) - (ref.axes[1] ?? 0);
        if (dx < -AXIS_THRESHOLD) down.add('left');
        if (dx > AXIS_THRESHOLD) down.add('right');
        if (dy < -AXIS_THRESHOLD) down.add('up');
        if (dy > AXIS_THRESHOLD) down.add('down');

        for (const action of Array.from(ref.held.keys())) {
          if (!down.has(action)) ref.held.delete(action);
        }
        for (const action of down) {
          const next = ref.held.get(action);
          if (next === undefined) {
            handler.current(action);
            // les boutons ne se répètent pas : échéance infinie
            ref.held.set(action, DIRECTIONS.has(action) ? now + REPEAT_DELAY_MS : Infinity);
          } else if (now >= next) {
            handler.current(action);
            ref.held.set(action, now + REPEAT_EVERY_MS);
          }
        }
      }
      if (!any) stop();
    };

    const start = () => {
      if (timer === null) timer = window.setInterval(poll, POLL_MS);
    };
    function stop() {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
    }

    // une manette déjà branchée n'émet gamepadconnected qu'au premier appui :
    // on regarde donc aussi l'état au montage
    if (Array.from(navigator.getGamepads()).some((p) => p && p.connected)) start();
    window.addEventListener('gamepadconnected', start);
    return () => {
      window.removeEventListener('gamepadconnected', start);
      stop();
    };
  }, [enabled]);
}
