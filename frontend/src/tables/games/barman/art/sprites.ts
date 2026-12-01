/**
 * Sprites de Bar-Man, dessinés en code (aucune image à charger) puis mis en
 * cache dans de petits canvas hors écran. Le halo néon (shadowBlur) coûte cher
 * en Canvas 2D : il n'est calculé QU'UNE fois par sprite, jamais à l'image.
 *
 *   - Bar-Man : un shaker de barman à moustache et nœud papillon ;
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

/** shaker de barman, `frame` 0/1 pour la moustache qui frétille */
function paintBarMan(ctx: CanvasRenderingContext2D, color: string, facing: Dir, frame: number): void {
  const cx = SPRITE / 2;
  const top = 14;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  // corps : un shaker qui s'évase vers le bas
  const grad = ctx.createLinearGradient(0, top, 0, top + 46);
  grad.addColorStop(0, shade(color, 1.15));
  grad.addColorStop(1, shade(color, 0.62));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 14, top + 10);
  ctx.lineTo(cx + 14, top + 10);
  ctx.quadraticCurveTo(cx + 20, top + 30, cx + 19, top + 44);
  ctx.quadraticCurveTo(cx, top + 48, cx - 19, top + 44);
  ctx.quadraticCurveTo(cx - 20, top + 30, cx - 14, top + 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // couvercle chromé et son bouchon
  ctx.fillStyle = '#dfe6ff';
  roundRect(ctx, cx - 13, top + 2, 26, 10, 4);
  ctx.fill();
  ctx.fillStyle = '#b8c2e8';
  roundRect(ctx, cx - 5, top - 4, 10, 7, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(cx - 10, top + 4, 6, 2);

  // reflet du métal
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - 10, top + 28, 2.5, 9, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // visage
  const faceY = top + 21;
  eyes(ctx, cx, faceY, 6, 4.2, 5, facing === D_NONE ? D_DOWN : facing);

  // moustache en guidon
  const tip = frame === 0 ? -3 : 1;
  ctx.strokeStyle = '#3a1c0c';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, faceY + 8);
  ctx.quadraticCurveTo(cx - 6, faceY + 13, cx - 11, faceY + 8 + tip);
  ctx.moveTo(cx, faceY + 8);
  ctx.quadraticCurveTo(cx + 6, faceY + 13, cx + 11, faceY + 8 + tip);
  ctx.stroke();

  // nœud papillon
  const by = top + 39;
  ctx.fillStyle = '#14061f';
  ctx.beginPath();
  ctx.moveTo(cx, by);
  ctx.lineTo(cx - 8, by - 4);
  ctx.lineTo(cx - 8, by + 4);
  ctx.closePath();
  ctx.moveTo(cx, by);
  ctx.lineTo(cx + 8, by - 4);
  ctx.lineTo(cx + 8, by + 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, by, 2, 0, Math.PI * 2);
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
      barManSprite(color, d, 0);
      barManSprite(color, d, 1);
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
