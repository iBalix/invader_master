/**
 * Sprites de Bar-Man, dessinés en code (aucune image à charger) puis mis en
 * cache dans de petits canvas hors écran. Le halo néon (shadowBlur) coûte cher
 * en Canvas 2D : il n'est calculé QU'UNE fois par sprite, jamais à l'image.
 *
 *   - Bar-Man : une tête ronde de barman (toque, moustache, nœud papillon)
 *     dont la bouche s'ouvre et se ferme ;
 *   - Spiritueux : des bouteilles hantées (bouchon, étiquette, gouttes) ;
 *   - verre : un mini verre à shot ambré (la pac-gomme) ;
 *   - pinte : une chope mousseuse (la super pac-gomme).
 */

import { D_DOWN, D_LEFT, D_NONE, D_RIGHT, D_UP, type Dir } from '../sim/barmanSim';
import { BM_COLORS, SPIRIT_COLORS } from './palette';

export const SPRITE = 72;

type Canvas = HTMLCanvasElement;

function makeCanvas(w: number, h: number): Canvas {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function shade(hex: string, k: number): string {
  const v = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  const r = f((v >> 16) & 255);
  const g = f((v >> 8) & 255);
  const b = f(v & 255);
  return `rgb(${r},${g},${b})`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function lookOffset(dir: Dir): { x: number; y: number } {
  switch (dir) {
    case D_UP: return { x: 0, y: -2.2 };
    case D_DOWN: return { x: 0, y: 2.2 };
    case D_LEFT: return { x: -2.4, y: 0.4 };
    case D_RIGHT: return { x: 2.4, y: 0.4 };
    default: return { x: 0, y: 0.6 };
  }
}

function eyes(ctx: CanvasRenderingContext2D, cx: number, cy: number, gap: number, rx: number, ry: number, look: Dir): void {
  const o = lookOffset(look);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx + sx * gap, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#120a24';
    ctx.beginPath();
    ctx.arc(cx + sx * gap + o.x, cy + o.y, rx * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ------------------------------------------------------------------ Bar-Man

/** ouverture de la bouche selon l'image d'animation (0 = grande ouverte) */
export const BARMAN_FRAMES = 3;
const MOUTH_OPEN = [1, 0.5, 0.08];

/**
 * Bar-Man : une grosse tête ronde de barman, bien distincte des bouteilles des
 * Spiritueux. Liseré blanc lumineux, toque de barman, grands yeux qui
 * regardent où il va, moustache en guidon, nœud papillon, et une bouche qui
 * s'ouvre et se ferme quand il avance (il boit les verres).
 */
function paintBarMan(ctx: CanvasRenderingContext2D, color: string, facing: Dir, frame: number): void {
  const cx = SPRITE / 2;
  const cy = SPRITE / 2 + 2;
  const r = 23;
  const dx = facing === D_LEFT ? -1 : facing === D_RIGHT ? 1 : 0;
  const dy = facing === D_UP ? -1 : facing === D_DOWN ? 1 : 0;

  // tête : halo de la couleur du joueur + liseré blanc, lisible de loin
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  const grad = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, r);
  grad.addColorStop(0, shade(color, 1.35));
  grad.addColorStop(0.6, color);
  grad.addColorStop(1, shade(color, 0.6));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // toque de barman, penchée
  ctx.save();
  ctx.translate(cx + 3, cy - r + 2);
  ctx.rotate(0.18);
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, -12, -9, 24, 11, 4);
  ctx.fill();
  ctx.fillStyle = shade(color, 0.55);
  ctx.fillRect(-12, -1, 24, 3);
  ctx.restore();

  // yeux : ils regardent dans le sens de la marche
  eyes(ctx, cx + dx * 4, cy - 6 + dy * 2, 7.5, 5.2, 6.2, facing === D_NONE ? D_DOWN : facing);

  // bouche qui s'ouvre et se ferme
  const open = MOUTH_OPEN[frame % BARMAN_FRAMES];
  const mx = cx + dx * 6;
  const my = cy + 10 + dy * 1.5;
  const mw = 10;
  const mh = 1.5 + 8 * open;
  ctx.fillStyle = '#2a0614';
  ctx.beginPath();
  ctx.ellipse(mx, my, mw, mh, 0, 0, Math.PI * 2);
  ctx.fill();
  if (open > 0.3) {
    ctx.fillStyle = '#ff6f91';
    ctx.beginPath();
    ctx.ellipse(mx, my + mh * 0.45, mw * 0.6, mh * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx - mw * 0.6, my - mh + 0.5, mw * 1.2, 2.5);
  }

  // moustache en guidon, posée sur la bouche
  ctx.strokeStyle = '#3a1c0c';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  const ty = my - mh - 1;
  ctx.beginPath();
  ctx.moveTo(mx, ty);
  ctx.quadraticCurveTo(mx - 7, ty + 4, mx - 13, ty - 3);
  ctx.moveTo(mx, ty);
  ctx.quadraticCurveTo(mx + 7, ty + 4, mx + 13, ty - 3);
  ctx.stroke();

  // nœud papillon sous le menton
  const by = cy + r + 1;
  ctx.fillStyle = '#14061f';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, by);
  ctx.lineTo(cx - 10, by - 5);
  ctx.lineTo(cx - 10, by + 5);
  ctx.closePath();
  ctx.moveTo(cx, by);
  ctx.lineTo(cx + 10, by - 5);
  ctx.lineTo(cx + 10, by + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, by, 2.4, 0, Math.PI * 2);
  ctx.fill();
}

// ------------------------------------------------------------------ Spiritueux

export type SpiritLookKind = 'normal' | 'fright' | 'flash' | 'eyes';

function paintSpirit(ctx: CanvasRenderingContext2D, kind: number, look: Dir, variant: SpiritLookKind, frame: number): void {
  const cx = SPRITE / 2;
  const top = 8;
  if (variant === 'eyes') {
    // mangé : il ne reste que le regard et le bouchon, qui rentrent à la cave
    ctx.fillStyle = '#8a5a2b';
    roundRect(ctx, cx - 4, top + 8, 8, 8, 2);
    ctx.fill();
    eyes(ctx, cx, top + 30, 7, 5, 6, look);
    return;
  }
  const base = variant === 'normal' ? SPIRIT_COLORS[kind] : variant === 'fright' ? BM_COLORS.fright : '#f4f4ff';
  ctx.save();
  ctx.shadowColor = variant === 'normal' ? base : variant === 'fright' ? '#5b6bff' : '#ffffff';
  ctx.shadowBlur = 14;
  const grad = ctx.createLinearGradient(0, top, 0, top + 52);
  grad.addColorStop(0, shade(base, 1.1));
  grad.addColorStop(1, shade(base, 0.55));
  ctx.fillStyle = grad;
  // bouteille : goulot, épaules, corps arrondi
  ctx.beginPath();
  ctx.moveTo(cx - 5, top + 6);
  ctx.lineTo(cx + 5, top + 6);
  ctx.lineTo(cx + 5, top + 14);
  ctx.quadraticCurveTo(cx + 18, top + 18, cx + 17, top + 28);
  ctx.lineTo(cx + 17, top + 44);
  ctx.quadraticCurveTo(cx + 17, top + 50, cx + 11, top + 50);
  ctx.lineTo(cx - 11, top + 50);
  ctx.quadraticCurveTo(cx - 17, top + 50, cx - 17, top + 44);
  ctx.lineTo(cx - 17, top + 28);
  ctx.quadraticCurveTo(cx - 18, top + 18, cx - 5, top + 14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // bouchon de liège
  ctx.fillStyle = '#9b6a38';
  roundRect(ctx, cx - 5, top, 10, 8, 2);
  ctx.fill();

  // gouttes qui s'échappent (elles flottent : ce sont des esprits)
  ctx.fillStyle = shade(base, 0.8);
  const drip = frame === 0 ? 0 : 3;
  for (const [dx, len] of [[-8, 4 + drip], [6, 7 - drip]] as const) {
    ctx.beginPath();
    ctx.ellipse(cx + dx, top + 52 + len, 2.2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (variant === 'normal') {
    // étiquette
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    roundRect(ctx, cx - 13, top + 36, 26, 9, 2);
    ctx.fill();
    ctx.fillStyle = shade(base, 0.45);
    ctx.fillRect(cx - 9, top + 39, 18, 3);
    eyes(ctx, cx, top + 26, 6.5, 4.4, 5.2, look);
  } else {
    // effrayé : petits yeux et bouche en vague
    ctx.fillStyle = variant === 'fright' ? '#ffd6f0' : '#ff3d6e';
    ctx.beginPath();
    ctx.arc(cx - 6, top + 25, 2.6, 0, Math.PI * 2);
    ctx.arc(cx + 6, top + 25, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = variant === 'fright' ? '#ffd6f0' : '#ff3d6e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 6; i += 1) {
      const x = cx - 11 + i * (22 / 6);
      const y = top + 36 + (i % 2 === 0 ? 0 : 3);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// ------------------------------------------------------------------ objets

function paintGlass(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2;
  const cy = size / 2;
  // mini verre à shot : trapèze ambré, liseré blanc
  ctx.save();
  ctx.shadowColor = BM_COLORS.amber;
  ctx.shadowBlur = 6;
  ctx.fillStyle = BM_COLORS.amber;
  ctx.beginPath();
  ctx.moveTo(cx - 4.5, cy - 3);
  ctx.lineTo(cx + 4.5, cy - 3);
  ctx.lineTo(cx + 3.2, cy + 5);
  ctx.lineTo(cx - 3.2, cy + 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 5.5, cy - 5);
  ctx.lineTo(cx - 3.6, cy + 6);
  ctx.lineTo(cx + 3.6, cy + 6);
  ctx.lineTo(cx + 5.5, cy - 5);
  ctx.stroke();
}

function paintPint(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2;
  const top = size / 2 - 16;
  ctx.save();
  ctx.shadowColor = BM_COLORS.amber;
  ctx.shadowBlur = 16;
  const grad = ctx.createLinearGradient(0, top + 6, 0, top + 34);
  grad.addColorStop(0, '#ffd36b');
  grad.addColorStop(1, '#d9780f');
  ctx.fillStyle = grad;
  roundRect(ctx, cx - 11, top + 6, 22, 28, 3);
  ctx.fill();
  ctx.restore();
  // anse
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx + 11, top + 12);
  ctx.quadraticCurveTo(cx + 20, top + 14, cx + 18, top + 22);
  ctx.quadraticCurveTo(cx + 17, top + 28, cx + 11, top + 28);
  ctx.stroke();
  // verre
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  roundRect(ctx, cx - 11, top + 4, 22, 30, 3);
  ctx.stroke();
  // mousse qui déborde
  ctx.fillStyle = BM_COLORS.foam;
  ctx.beginPath();
  ctx.arc(cx - 7, top + 5, 5, 0, Math.PI * 2);
  ctx.arc(cx, top + 2, 6, 0, Math.PI * 2);
  ctx.arc(cx + 7, top + 5, 5, 0, Math.PI * 2);
  ctx.fill();
  // bulles
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const [x, y] of [[-4, 20], [3, 26], [5, 15]] as const) {
    ctx.beginPath();
    ctx.arc(cx + x, top + y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ------------------------------------------------------------------ cache

const cache = new Map<string, Canvas>();

function cached(key: string, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Canvas {
  let c = cache.get(key);
  if (!c) {
    c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    if (ctx) paint(ctx);
    cache.set(key, c);
  }
  return c;
}

export function barManSprite(color: string, facing: Dir, frame: number): Canvas {
  return cached(`b|${color}|${facing}|${frame}`, SPRITE, SPRITE, (ctx) => paintBarMan(ctx, color, facing, frame));
}

export function spiritSprite(kind: number, look: Dir, variant: SpiritLookKind, frame: number): Canvas {
  // les variantes effrayées ne dépendent ni du type ni du regard
  const k = variant === 'fright' || variant === 'flash' ? `s|${variant}|${frame}` : `s|${kind}|${look}|${variant}|${frame}`;
  return cached(k, SPRITE, SPRITE, (ctx) => paintSpirit(ctx, kind, look, variant, frame));
}

export const GLASS_SIZE = 20;
export const PINT_SIZE = 48;

export function glassSprite(): Canvas {
  return cached('glass', GLASS_SIZE, GLASS_SIZE, (ctx) => paintGlass(ctx, GLASS_SIZE));
}

export function pintSprite(): Canvas {
  return cached('pint', PINT_SIZE, PINT_SIZE, (ctx) => paintPint(ctx, PINT_SIZE));
}

/** tous les sprites d'un coup, au chargement : aucune création pendant la partie */
export function warmSprites(playerColors: readonly string[]): void {
  for (const color of playerColors) {
    for (const d of [D_NONE, D_UP, D_LEFT, D_DOWN, D_RIGHT] as Dir[]) {
      for (let f = 0; f < BARMAN_FRAMES; f += 1) barManSprite(color, d, f);
    }
  }
  for (let kind = 0; kind < 4; kind += 1) {
    for (const d of [D_NONE, D_UP, D_LEFT, D_DOWN, D_RIGHT] as Dir[]) {
      for (const f of [0, 1]) {
        spiritSprite(kind, d, 'normal', f);
        spiritSprite(kind, d, 'eyes', f);
      }
    }
  }
  for (const f of [0, 1]) {
    spiritSprite(0, D_NONE, 'fright', f);
    spiritSprite(0, D_NONE, 'flash', f);
  }
  glassSprite();
  pintSprite();
}
