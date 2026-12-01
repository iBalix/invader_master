/**
 * Commandes de Slither Bar : un cap à 360° et un boost, quelle que soit la
 * source. Priorité à la dernière source utilisée.
 *
 *   - Tactile : le doigt posé sur l'arène DONNE LA DIRECTION (le serpent va
 *     vers le doigt, la tête étant au centre de l'écran). Un deuxième doigt
 *     n'importe où, ou le gros bouton BOOST, accélère.
 *   - Souris (poste de dev, borne avec souris) : le serpent suit le
 *     pointeur, clic maintenu = boost (comme le jeu d'origine).
 *   - Flèches / ZQSD / WASD : direction absolue sur 8 axes (haut + droite =
 *     diagonale), Espace ou Maj = boost.
 *   - Manette (stick analogique ou croix) : direction absolue, A / B / RB /
 *     RT = boost. Les manettes ne sont branchées que sur le master des
 *     tables : la dalle du slave joue au doigt.
 *
 * Aucune allocation dans la boucle : la manette est sondée par poll() une
 * fois par image, depuis le moteur de rendu.
 */

const STICK_DEADZONE = 0.32;

export interface InputState {
  /** cap voulu en radians (repère écran = repère monde), null tant qu'aucune entrée */
  angle: number | null;
  boost: boolean;
}

export class SlitherInput {
  readonly state: InputState = { angle: null, boost: false };
  /** appelé à l'appui « action » (A / Entrée) : renaissance depuis l'écran de mort */
  onAction: (() => void) | null = null;

  private readonly keys = new Set<string>();
  private steerPointer: number | null = null;
  private readonly boostPointers = new Set<number>();
  private mouseBoost = false;
  private keyBoost = false;
  private padBoost = false;
  private buttonBoost = false;
  private padActionHeld = false;
  private keyboardActive = false;
  private padActive = false;

  constructor(private readonly target: HTMLElement) {
    target.addEventListener('pointerdown', this.onPointerDown);
    target.addEventListener('pointermove', this.onPointerMove);
    target.addEventListener('pointerup', this.onPointerUp);
    target.addEventListener('pointercancel', this.onPointerUp);
    target.addEventListener('contextmenu', this.preventDefault);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    this.target.removeEventListener('pointerdown', this.onPointerDown);
    this.target.removeEventListener('pointermove', this.onPointerMove);
    this.target.removeEventListener('pointerup', this.onPointerUp);
    this.target.removeEventListener('pointercancel', this.onPointerUp);
    this.target.removeEventListener('contextmenu', this.preventDefault);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  /** bouton BOOST tactile (composant React) */
  setButtonBoost(on: boolean): void {
    this.buttonBoost = on;
    this.refreshBoost();
  }

  private readonly preventDefault = (e: Event) => e.preventDefault();

  private refreshBoost(): void {
    this.state.boost = this.boostPointers.size > 0 || this.mouseBoost || this.keyBoost || this.padBoost || this.buttonBoost;
  }

  private aimAt(clientX: number, clientY: number): void {
    // la caméra est centrée sur la tête : le cap se mesure depuis le centre
    // de l'arène affichée, quelle que soit sa mise à l'échelle
    const rect = this.target.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    if (dx * dx + dy * dy < 16) return;
    this.state.angle = Math.atan2(dy, dx);
    this.keyboardActive = false;
    this.padActive = false;
  }

  // ----- pointeurs

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.aimAt(e.clientX, e.clientY);
      this.mouseBoost = true;
      this.refreshBoost();
      return;
    }
    this.target.setPointerCapture?.(e.pointerId);
    if (this.steerPointer === null) {
      this.steerPointer = e.pointerId;
      this.aimAt(e.clientX, e.clientY);
    } else {
      // deuxième doigt : boost tant qu'il est posé
      this.boostPointers.add(e.pointerId);
      this.refreshBoost();
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      if (!this.keyboardActive && !this.padActive) this.aimAt(e.clientX, e.clientY);
      return;
    }
    if (e.pointerId === this.steerPointer) this.aimAt(e.clientX, e.clientY);
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.mouseBoost = false;
      this.refreshBoost();
      return;
    }
    if (e.pointerId === this.steerPointer) {
      // le cap reste le dernier visé : lever le doigt ne fait pas demi-tour
      this.steerPointer = null;
      // un doigt de boost encore posé devient le doigt de direction
      const next = this.boostPointers.values().next();
      if (!next.done) {
        this.boostPointers.delete(next.value);
        this.steerPointer = next.value;
      }
    } else {
      this.boostPointers.delete(e.pointerId);
    }
    this.refreshBoost();
  };

  // ----- clavier

  private keyAngle(): number | null {
    const up = this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.keys.has('KeyZ');
    const down = this.keys.has('ArrowDown') || this.keys.has('KeyS');
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.keys.has('KeyQ');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const dx = (right ? 1 : 0) - (left ? 1 : 0);
    const dy = (down ? 1 : 0) - (up ? 1 : 0);
    if (dx === 0 && dy === 0) return null;
    return Math.atan2(dy, dx);
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyBoost = true;
      this.refreshBoost();
      e.preventDefault();
      return;
    }
    if (e.code === 'Enter') {
      this.onAction?.();
      return;
    }
    this.keys.add(e.code);
    const a = this.keyAngle();
    if (a !== null) {
      this.state.angle = a;
      this.keyboardActive = true;
      e.preventDefault();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyBoost = false;
      this.refreshBoost();
      return;
    }
    this.keys.delete(e.code);
    // relâcher une des deux flèches d'une diagonale garde l'autre direction
    const a = this.keyAngle();
    if (a !== null) this.state.angle = a;
  };

  private readonly onBlur = () => {
    this.keys.clear();
    this.keyBoost = false;
    this.mouseBoost = false;
    this.boostPointers.clear();
    this.steerPointer = null;
    this.refreshBoost();
  };

  // ----- manette (sondée à chaque image)

  poll(): void {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : null;
    if (!pads) return;
    let boost = false;
    let action = false;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const btn = (i: number) => pad.buttons[i]?.pressed === true || (pad.buttons[i]?.value ?? 0) > 0.3;
      if (ax * ax + ay * ay > STICK_DEADZONE * STICK_DEADZONE) {
        this.state.angle = Math.atan2(ay, ax);
        this.padActive = true;
        this.keyboardActive = false;
      } else {
        const dx = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
        const dy = (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
        if (dx !== 0 || dy !== 0) {
          this.state.angle = Math.atan2(dy, dx);
          this.padActive = true;
          this.keyboardActive = false;
        }
      }
      if (btn(0) || btn(1) || btn(5) || btn(7)) boost = true;
      if (btn(0) || btn(9)) action = true;
    }
    if (boost !== this.padBoost) {
      this.padBoost = boost;
      this.refreshBoost();
    }
    if (action && !this.padActionHeld) this.onAction?.();
    this.padActionHeld = action;
  }
}
