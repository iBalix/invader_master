/**
 * Clavier / joystick de borne (les encodeurs arcade envoient des touches) :
 *   - flèches, ZQSD (AZERTY) et WASD (QWERTY) : direction ;
 *   - Entrée / Espace : démarrer, pause, reprendre, rejouer après la fin ;
 *   - P / Échap : pause ; R : recommencer ; Retour arrière : choix du mode.
 *
 * On lit `event.code` (position physique) pour les lettres, sauf Z/Q/W/A qu'on
 * accepte toutes : ZQSD et WASD marchent quelle que soit la disposition.
 */

import { DOWN, LEFT, RIGHT, UP, type Dir } from './snakeEngine';

export type KeyAction = 'confirm' | 'pause' | 'restart' | 'back';

export function keyToDir(code: string): Dir | null {
  switch (code) {
    case 'ArrowUp':
    case 'KeyW':
    case 'KeyZ':
      return UP;
    case 'ArrowDown':
    case 'KeyS':
      return DOWN;
    case 'ArrowLeft':
    case 'KeyA':
    case 'KeyQ':
      return LEFT;
    case 'ArrowRight':
    case 'KeyD':
      return RIGHT;
    default:
      return null;
  }
}

export function keyToAction(code: string): KeyAction | null {
  switch (code) {
    case 'Enter':
    case 'NumpadEnter':
    case 'Space':
      return 'confirm';
    case 'KeyP':
    case 'Escape':
      return 'pause';
    case 'KeyR':
      return 'restart';
    case 'Backspace':
      return 'back';
    default:
      return null;
  }
}

/** ne pas voler les touches d'un champ de saisie */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
