/**
 * Boucle et rendu de Snake & Shots (Canvas 2D, aucune dépendance).
 *
 * Boucle à PAS FIXE : requestAnimationFrame n'est qu'une horloge. Le moteur
 * n'avance que d'un pas tous les `stepInterval(game)` ms (accumulateur), donc
 * la logique tourne à la vitesse du serpent (7 à 15 pas/s), pas à celle de
 * l'écran. Entre deux pas, la frame ne fait que redessiner le serpent avec la
 * tête et la queue interpolées (glissé fluide) ; en mode réduit
 * (`smooth: false`, mini-PC faible), on ne redessine QUE quand un pas a eu
 * lieu.
 *
 * Zéro allocation dans la boucle : la fonction de frame est créée une fois
 * dans le constructeur, les couleurs sont des chaînes constantes, les
 * consommables sont des images pré-rastérisées à la taille de la case, et le
 * moteur ne mute que des tableaux typés. La grille de fond est peinte une
 * seule fois par redimensionnement, sur un canevas à part.
 *
 * Hors partie (prêt, pause, fin), la boucle est ARRÊTÉE : aucune frame.
 */

import { spriteUrl } from '../art/sprites';
import {
  DEAD,
  GLASS,
  ITEM_KINDS,
  PLAYING,
  segment,
  step,
  stepInterval,
  type SnakeGame,
} from '../lib/snakeEngine';

/** au plus N pas rattrapés par frame (onglet resté en arrière-plan, gel) */
const MAX_CATCH_UP = 3;
const BLINK_MS = 1500;

const C = {
  bg: '#07040f',
  grid: 'rgba(123, 43, 255, 0.14)',
  gridMajor: 'rgba(123, 43, 255, 0.28)',
  // serpent : normal (cyan), happy hour (magenta), écrasé (rouge)
  halo: ['rgba(51, 226, 255, 0.16)', 'rgba(255, 43, 214, 0.2)', 'rgba(255, 59, 92, 0.2)'],
  tube: ['#1C9FC4', '#B0109A', '#A3152F'],
  seg: ['#33E2FF', '#FF2BD6', '#FF3B5C'],
  segAlt: ['#28C4E6', '#E21FBC', '#E02A4A'],
  core: ['#C8F7FF', '#FFB0F0', '#FFC2CC'],
  head: ['#7DF0FF', '#FF7BE6', '#FF6E86'],
  eye: '#07040f',
  crash: '#FFE955',
} as const;

export interface RunnerOptions {
  /** interpolation entre deux pas (false : redessin au pas seulement) */
  smooth: boolean;
  /** appelé après chaque pas qui a produit des événements (EV_*) */
  onEvents: (events: number) => void;
}

export class SnakeRunner {
  private readonly bgCtx: CanvasRenderingContext2D;
  private readonly fgCtx: CanvasRenderingContext2D;
  private readonly sprites: HTMLCanvasElement[] = [];
  private readonly images: HTMLImageElement[] = [];
  private cell = 0;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private happy = false;
  private readonly frame: (now: number) => void;

  constructor(
    private readonly bg: HTMLCanvasElement,
    private readonly fg: HTMLCanvasElement,
    readonly game: SnakeGame,
    private readonly opts: RunnerOptions,
  ) {
    const bgCtx = bg.getContext('2d');
    const fgCtx = fg.getContext('2d');
    if (!bgCtx || !fgCtx) throw new Error('Canvas 2D indisponible');
    this.bgCtx = bgCtx;
    this.fgCtx = fgCtx;
    for (let k = 0; k < ITEM_KINDS; k += 1) {
      this.sprites.push(document.createElement('canvas'));
      const img = new Image();
      img.onload = () => {
        this.buildSprite(k);
        this.draw(1);
      };
      img.src = spriteUrl(k);
      this.images.push(img);
    }
    this.frame = (now: number) => this.tick(now);
  }

  // ---------------------------------------------------------------- taille

  /** adapte la grille à la place disponible (px CSS) ; renvoie la taille CSS du plateau */
  resize(cssW: number, cssH: number): { width: number; height: number } {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cell = Math.max(4, Math.floor(Math.min((cssW * dpr) / this.game.cols, (cssH * dpr) / this.game.rows)));
    const w = cell * this.game.cols;
    const h = cell * this.game.rows;
    if (cell !== this.cell) {
      this.cell = cell;
      for (const c of [this.bg, this.fg]) {
        c.width = w;
        c.height = h;
      }
      this.paintGrid();
      for (let k = 0; k < ITEM_KINDS; k += 1) this.buildSprite(k);
      this.draw(1);
    }
    return { width: w / dpr, height: h / dpr };
  }

  private paintGrid(): void {
    const ctx = this.bgCtx;
    const { cols, rows } = this.game;
    const s = this.cell;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, cols * s, rows * s);
    for (let x = 1; x < cols; x += 1) {
      ctx.fillStyle = x % 4 === 0 ? C.gridMajor : C.grid;
      ctx.fillRect(x * s, 0, 1, rows * s);
    }
    for (let y = 1; y < rows; y += 1) {
      ctx.fillStyle = y % 4 === 0 ? C.gridMajor : C.grid;
      ctx.fillRect(0, y * s, cols * s, 1);
    }
  }

  private buildSprite(k: number): void {
    const img = this.images[k];
    const c = this.sprites[k];
    if (!img.complete || !img.naturalWidth || !this.cell) return;
    const size = Math.round(this.cell * 1.1);
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
  }

  // ---------------------------------------------------------------- boucle

  /** (re)démarre l'horloge si la partie est en cours */
  play(): void {
    if (this.raf || this.game.status !== PLAYING) return;
    this.last = performance.now();
    this.acc = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get running(): boolean {
    return this.raf !== 0;
  }

  setHappy(on: boolean): void {
    this.happy = on;
  }

  private tick(now: number): void {
    const g = this.game;
    let dt = now - this.last;
    this.last = now;
    if (dt > 250) dt = 250;
    this.acc += dt;
    let interval = stepInterval(g);
    let stepped = false;
    let n = 0;
    while (this.acc >= interval && n < MAX_CATCH_UP && g.status === PLAYING) {
      this.acc -= interval;
      n += 1;
      stepped = true;
      const ev = step(g);
      if (ev) this.opts.onEvents(ev);
      interval = stepInterval(g);
    }
    if (n === MAX_CATCH_UP && this.acc > interval) this.acc = 0;

    if (g.status !== PLAYING) {
      this.raf = 0;
      this.draw(1);
      return;
    }
    if (this.opts.smooth) this.draw(this.acc / interval);
    else if (stepped) this.draw(1);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------------------------------------------------------------- rendu

  /** dessine l'état courant ; `t` ∈ [0,1] = avancée vers le prochain pas */
  draw(t: number): void {
    const ctx = this.fgCtx;
    const g = this.game;
    const s = this.cell;
    if (!s) return;
    const { cols } = g;
    ctx.clearRect(0, 0, this.fg.width, this.fg.height);

    // consommables
    const pad = (s - this.sprites[0].width) / 2;
    for (let k = 0; k < ITEM_KINDS; k += 1) {
      const c = g.itemCell[k];
      if (c < 0 || !this.sprites[k].width) continue;
      if (k !== GLASS && g.itemTtl[k] < BLINK_MS && Math.floor(g.itemTtl[k] / 180) % 2 === 1) continue;
      ctx.drawImage(this.sprites[k], (c % cols) * s + pad, ((c / cols) | 0) * s + pad);
    }

    const tone = g.status === DEAD ? 2 : this.happy ? 1 : 0;
    const len = g.length;
    const a = g.status === PLAYING ? (t < 0 ? 0 : t > 1 ? 1 : t) : 1;
    const half = s / 2;

    // tracé du corps (halo + tube), de la queue à la tête
    for (let pass = 0; pass < 2; pass += 1) {
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = pass === 0 ? s * 1.05 : s * 0.5;
      ctx.strokeStyle = pass === 0 ? C.halo[tone] : C.tube[tone];
      let px = 0;
      let py = 0;
      for (let k = 0; k < len; k += 1) {
        const cell = segment(g, k);
        let x = (cell % cols) * s + half;
        let y = ((cell / cols) | 0) * s + half;
        const from = k === 0 ? g.prevTail : k === len - 1 ? g.prevHead : cell;
        if (from !== cell && this.adjacent(from, cell)) {
          x = this.lerp(from % cols, cell % cols, a);
          y = this.lerp((from / cols) | 0, (cell / cols) | 0, a);
        }
        const dx = x - px;
        const dy = y - py;
        if (k === 0 || dx > s * 1.5 || dx < -s * 1.5 || dy > s * 1.5 || dy < -s * 1.5) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        px = x;
        py = y;
        if (k === 0 && from !== cell) {
          // queue en glissé : on repasse par le centre de sa case pour ne pas couper le virage
          px = (cell % cols) * s + half;
          py = ((cell / cols) | 0) * s + half;
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
    }

    // segments (anneaux du serpent) + reflet
    const seg = s * 0.74;
    const core = s * 0.24;
    for (let k = 0; k < len; k += 1) {
      const cell = segment(g, k);
      let x = (cell % cols) * s + half;
      let y = ((cell / cols) | 0) * s + half;
      const from = k === 0 ? g.prevTail : k === len - 1 ? g.prevHead : cell;
      if (from !== cell && this.adjacent(from, cell)) {
        x = this.lerp(from % cols, cell % cols, a);
        y = this.lerp((from / cols) | 0, (cell / cols) | 0, a);
      }
      const isHead = k === len - 1;
      const size = isHead ? s * 0.9 : seg;
      ctx.fillStyle = isHead ? C.head[tone] : (len - k) % 2 === 0 ? C.segAlt[tone] : C.seg[tone];
      roundRect(ctx, x - size / 2, y - size / 2, size, size, size * 0.3);
      ctx.fill();
      if (isHead) {
        this.drawEyes(x, y, s);
      } else {
        ctx.fillStyle = C.core[tone];
        ctx.fillRect(x - seg * 0.28, y - seg * 0.28, core, core * 0.6);
      }
    }

    // point d'impact
    if (g.status === DEAD && g.crashCell >= 0) {
      const cx = (g.crashCell % cols) * s + half;
      const cy = ((g.crashCell / cols) | 0) * s + half;
      ctx.strokeStyle = C.crash;
      ctx.lineWidth = Math.max(2, s * 0.1);
      ctx.beginPath();
      ctx.moveTo(cx - half, cy - half);
      ctx.lineTo(cx + half, cy + half);
      ctx.moveTo(cx + half, cy - half);
      ctx.lineTo(cx - half, cy + half);
      ctx.stroke();
    }
  }

  private drawEyes(x: number, y: number, s: number): void {
    const ctx = this.fgCtx;
    const d = this.game.dir;
    const e = Math.max(2, Math.round(s * 0.16));
    // deux yeux côte à côte, vers l'avant de la tête
    const fx = d === 1 ? 1 : d === 3 ? -1 : 0;
    const fy = d === 2 ? 1 : d === 0 ? -1 : 0;
    const ox = fx * s * 0.16;
    const oy = fy * s * 0.16;
    const sx = fy !== 0 ? s * 0.18 : 0;
    const sy = fx !== 0 ? s * 0.18 : 0;
    ctx.fillStyle = C.eye;
    ctx.fillRect(x + ox - sx - e / 2, y + oy - sy - e / 2, e, e);
    ctx.fillRect(x + ox + sx - e / 2, y + oy + sy - e / 2, e, e);
  }

  /** deux cases voisines (pas d'interpolation à travers un bord, ni sur un citron) */
  private adjacent(a: number, b: number): boolean {
    const cols = this.game.cols;
    const dx = (a % cols) - (b % cols);
    const dy = ((a / cols) | 0) - ((b / cols) | 0);
    return (dx === 0 && (dy === 1 || dy === -1)) || (dy === 0 && (dx === 1 || dx === -1));
  }

  /** coordonnée de case interpolée -> centre en px */
  private lerp(from: number, to: number, a: number): number {
    return (from + (to - from) * a) * this.cell + this.cell / 2;
  }

  destroy(): void {
    this.stop();
    for (const img of this.images) img.onload = null;
  }
}

/** rectangle arrondi tracé à la main (aucun objet créé) */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

