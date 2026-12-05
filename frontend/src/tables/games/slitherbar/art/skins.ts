/**
 * Skins des serpents et sprites des orbes, 100 % Canvas 2D : aucune image à
 * charger. Chaque segment, chaque orbe est dessiné UNE fois dans un petit
 * canevas hors écran (halo néon compris), puis recopié par drawImage à la
 * taille voulue : le halo ne coûte rien à l'image (pas de shadowBlur par
 * frame, très cher sur les mini-PC des dalles).
 *
 * L'index du skin est le contrat avec le serveur (0..SKIN_COUNT-1) : ne
 * jamais réordonner cette liste, seulement ajouter à la fin (et monter
 * SKIN_COUNT dans les deux copies de slitherShared.ts).
 */

import { ORB_BUBBLE, ORB_DEATH, ORB_ICE, ORB_SHOT, ORB_TRAIL, SKIN_COUNT } from '../sim/slitherShared';

export type SkinShape = 'round' | 'square';
export type SkinHead = 'eyes' | 'horns' | 'pixel' | 'foam' | 'invader' | 'radio' | 'ice' | 'leaf';

export interface Skin {
  id: string;
  /** clé i18n du nom (fallback : name) */
  nameKey: string;
  name: string;
  /** anneaux de couleur, de la tête vers la queue, en boucle */
  colors: string[];
  glow: string;
  shape: SkinShape;
  head: SkinHead;
}

export const SKINS: readonly Skin[] = [
  { id: 'neon', nameKey: 'table.slither.skin.neon', name: 'Néon Cyan', colors: ['#33E2FF', '#33E2FF', '#1497C9'], glow: '#33E2FF', shape: 'round', head: 'eyes' },
  { id: 'diablo', nameKey: 'table.slither.skin.diablo', name: 'Cocktail Diablo', colors: ['#FF3B30', '#FF7A1A', '#FFC233', '#FF7A1A'], glow: '#FF4D2E', shape: 'round', head: 'horns' },
  { id: 'pixel', nameKey: 'table.slither.skin.pixel', name: 'Pixel Rétro', colors: ['#3DFF8A', '#1FBF5A'], glow: '#3DFF8A', shape: 'square', head: 'pixel' },
  { id: 'pinte', nameKey: 'table.slither.skin.pinte', name: 'Pinte Dorée', colors: ['#FFB627', '#FFD25E', '#E8901A'], glow: '#FFB627', shape: 'round', head: 'foam' },
  { id: 'invader', nameKey: 'table.slither.skin.invader', name: 'Space Invader', colors: ['#FF2BD6', '#A664FF'], glow: '#FF2BD6', shape: 'square', head: 'invader' },
  { id: 'radio', nameKey: 'table.slither.skin.radio', name: 'Radioactif', colors: ['#B6FF00', '#B6FF00', '#1C2405'], glow: '#B6FF00', shape: 'round', head: 'radio' },
  { id: 'glacon', nameKey: 'table.slither.skin.glacon', name: 'Glaçon', colors: ['#E8FBFF', '#9FE8FF', '#5CCBF5'], glow: '#9FE8FF', shape: 'square', head: 'ice' },
  { id: 'mojito', nameKey: 'table.slither.skin.mojito', name: 'Mojito', colors: ['#7CFF6B', '#E9FFE0', '#2FD15A'], glow: '#7CFF6B', shape: 'round', head: 'leaf' },
];

if (SKINS.length !== SKIN_COUNT) {
  // garde-fou de développement : la liste doit suivre le contrat serveur
  console.warn('[slitherbar] SKINS ne correspond pas à SKIN_COUNT');
}

export function skinOf(index: number): Skin {
  return SKINS[index] ?? SKINS[0];
}

/** couleurs des bulles naturelles (variante transmise par le serveur, 0..5) */
export const BUBBLE_COLORS = ['#33E2FF', '#FF2BD6', '#A664FF', '#3DFF8A', '#FFE955', '#FF7A1A'];

// ---------------------------------------------------------------------------
// Sprites des segments
// ---------------------------------------------------------------------------

/** taille du sprite et rayon du corps dedans (le reste, c'est le halo) */
export const SEG_SPRITE = 64;
export const SEG_CORE_R = 20;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function hexA(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const segCache = new Map<string, HTMLCanvasElement>();

/** sprite d'un anneau : `boost` = halo renforcé */
export function segmentSprite(skinIndex: number, colorIndex: number, boost = false): HTMLCanvasElement {
  const key = `${skinIndex}:${colorIndex}:${boost ? 1 : 0}`;
  const hit = segCache.get(key);
  if (hit) return hit;
  const skin = skinOf(skinIndex);
  const color = skin.colors[colorIndex % skin.colors.length];
  const c = makeCanvas(SEG_SPRITE, SEG_SPRITE);
  const g = c.getContext('2d')!;
  const mid = SEG_SPRITE / 2;
  // halo
  const halo = g.createRadialGradient(mid, mid, SEG_CORE_R * 0.6, mid, mid, mid);
  halo.addColorStop(0, hexA(skin.glow, boost ? 0.55 : 0.28));
  halo.addColorStop(1, hexA(skin.glow, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, SEG_SPRITE, SEG_SPRITE);
  // corps
  if (skin.shape === 'square') {
    const s = SEG_CORE_R * 1.7;
    g.fillStyle = color;
    g.fillRect(mid - s / 2, mid - s / 2, s, s);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(mid - s / 2, mid - s / 2, s, s * 0.22);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(mid - s / 2, mid + s / 2 - s * 0.18, s, s * 0.18);
  } else {
    const body = g.createRadialGradient(mid - 6, mid - 7, 2, mid, mid, SEG_CORE_R);
    body.addColorStop(0, '#FFFFFF');
    body.addColorStop(0.25, color);
    body.addColorStop(1, hexA(color, 0.82));
    g.fillStyle = body;
    g.beginPath();
    g.arc(mid, mid, SEG_CORE_R, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineWidth = 2;
    g.stroke();
  }
  segCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------------------
// Têtes
// ---------------------------------------------------------------------------

function drawEyes(ctx: CanvasRenderingContext2D, r: number, pupil = '#0B0718'): void {
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(r * 0.35, side * r * 0.42, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pupil;
    ctx.beginPath();
    ctx.arc(r * 0.45, side * r * 0.42, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Décor de la tête, dessiné dans le repère de la tête (x vers l'avant).
 * Appelé une fois par serpent visible et par image : quelques arcs au plus.
 */
export function drawHead(
  ctx: CanvasRenderingContext2D,
  skinIndex: number,
  x: number,
  y: number,
  r: number,
  angle: number,
): void {
  const skin = skinOf(skinIndex);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  switch (skin.head) {
    case 'horns':
      ctx.fillStyle = '#FFE1C2';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.1, side * r * 0.55);
        ctx.lineTo(-r * 0.9, side * r * 1.25);
        ctx.lineTo(r * 0.25, side * r * 0.85);
        ctx.closePath();
        ctx.fill();
      }
      drawEyes(ctx, r, '#7A0000');
      break;
    case 'pixel': {
      const p = r * 0.32;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(r * 0.15, -r * 0.62, p * 1.4, p * 1.4);
      ctx.fillRect(r * 0.15, r * 0.18, p * 1.4, p * 1.4);
      ctx.fillStyle = '#062A12';
      ctx.fillRect(r * 0.15 + p * 0.7, -r * 0.62 + p * 0.35, p * 0.7, p * 0.7);
      ctx.fillRect(r * 0.15 + p * 0.7, r * 0.18 + p * 0.35, p * 0.7, p * 0.7);
      break;
    }
    case 'foam':
      ctx.fillStyle = '#FFF8E6';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(-r * 0.25, i * r * 0.32, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
      }
      drawEyes(ctx, r);
      break;
    case 'invader': {
      // petite tête d'envahisseur 8x8 en pixels, regard vers l'avant
      const rows = ['00100100', '00011000', '00111100', '01011010', '11111111', '10111101', '10100101', '00011000'];
      const px = (r * 1.5) / 8;
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#FFFFFF';
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          if (rows[row][col] === '1') ctx.fillRect(-r * 0.75 + col * px, -r * 0.75 + row * px, px + 0.5, px + 0.5);
        }
      }
      break;
    }
    case 'radio':
      ctx.fillStyle = '#1C2405';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r * 0.8, (i * Math.PI * 2) / 3 - 0.45, (i * Math.PI * 2) / 3 + 0.45);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#B6FF00';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      drawEyes(ctx, r * 1.05, '#2E3F00');
      break;
    case 'ice':
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(-r * 0.6, -r * 0.7, r * 0.5, r * 0.22);
      drawEyes(ctx, r, '#0A3A55');
      break;
    case 'leaf':
      ctx.fillStyle = '#1E9E3C';
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.2, r * 0.75, r * 0.32, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#B9FFAA';
      ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, r * 0.2);
      ctx.lineTo(r * 0.2, -r * 0.55);
      ctx.stroke();
      drawEyes(ctx, r);
      break;
    default:
      drawEyes(ctx, r);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Orbes
// ---------------------------------------------------------------------------

export const ORB_SPRITE = 48;
const orbCache = new Map<string, HTMLCanvasElement>();

/** rayon de collecte affiché d'une orbe (unités monde) */
export function orbRadius(kind: number, size: number): number {
  switch (kind) {
    case ORB_SHOT:
      return 9;
    case ORB_ICE:
      return 7;
    case ORB_DEATH:
      return 6 + size * 2.5;
    case ORB_TRAIL:
      return 5;
    default:
      return 5;
  }
}

/**
 * Sprite d'une orbe, centré dans ORB_SPRITE px, corps de rayon 10 :
 * bulle (rond lumineux), glaçon (cube translucide), shot (petit verre doré),
 * dépouille / traînée (boule aux couleurs du serpent).
 */
export function orbSprite(kind: number, color: number): HTMLCanvasElement {
  const key = `${kind}:${color}`;
  const hit = orbCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(ORB_SPRITE, ORB_SPRITE);
  const g = c.getContext('2d')!;
  const mid = ORB_SPRITE / 2;
  const base =
    kind === ORB_ICE ? '#BDF3FF' : kind === ORB_SHOT ? '#FFC233' : kind === ORB_BUBBLE ? BUBBLE_COLORS[color % BUBBLE_COLORS.length] : skinOf(color).glow;
  const halo = g.createRadialGradient(mid, mid, 4, mid, mid, mid);
  halo.addColorStop(0, hexA(base, kind === ORB_SHOT ? 0.7 : 0.45));
  halo.addColorStop(1, hexA(base, 0));
  g.fillStyle = halo;
  g.fillRect(0, 0, ORB_SPRITE, ORB_SPRITE);

  if (kind === ORB_ICE) {
    g.save();
    g.translate(mid, mid);
    g.rotate(0.35);
    g.fillStyle = 'rgba(200,245,255,0.85)';
    g.fillRect(-8, -8, 16, 16);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(-8, -8, 16, 4);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 1.5;
    g.strokeRect(-8, -8, 16, 16);
    g.restore();
  } else if (kind === ORB_SHOT) {
    // petit verre à shot : trapèze doré, liseré blanc
    g.fillStyle = '#FFC233';
    g.beginPath();
    g.moveTo(mid - 8, mid - 9);
    g.lineTo(mid + 8, mid - 9);
    g.lineTo(mid + 5, mid + 9);
    g.lineTo(mid - 5, mid + 9);
    g.closePath();
    g.fill();
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 1.6;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(mid - 6, mid - 8, 12, 3);
  } else {
    const body = g.createRadialGradient(mid - 3, mid - 3, 1, mid, mid, 10);
    body.addColorStop(0, '#FFFFFF');
    body.addColorStop(0.35, base);
    body.addColorStop(1, hexA(base, kind === ORB_BUBBLE ? 0.35 : 0.8));
    g.fillStyle = body;
    g.beginPath();
    g.arc(mid, mid, 10, 0, Math.PI * 2);
    g.fill();
    if (kind === ORB_BUBBLE) {
      g.strokeStyle = hexA(base, 0.95);
      g.lineWidth = 1.6;
      g.stroke();
    }
  }
  orbCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------------------
// Aperçu d'un skin (sélecteur du lobby)
// ---------------------------------------------------------------------------

/** dessine un petit serpent ondulant, une seule fois (canevas statique) */
export function drawSkinPreview(canvas: HTMLCanvasElement, skinIndex: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const r = h * 0.16;
  const n = 16;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push([w * 0.86 - t * w * 0.74, h / 2 + Math.sin(t * Math.PI * 2.2) * h * 0.2]);
  }
  const scale = (r * 2 * (SEG_SPRITE / (SEG_CORE_R * 2))) / SEG_SPRITE;
  const size = SEG_SPRITE * scale;
  for (let i = n - 1; i >= 0; i--) {
    const [x, y] = pts[i];
    ctx.drawImage(segmentSprite(skinIndex, Math.floor(i / 2)), x - size / 2, y - size / 2, size, size);
  }
  const angle = Math.atan2(pts[0][1] - pts[1][1], pts[0][0] - pts[1][0]);
  drawHead(ctx, skinIndex, pts[0][0], pts[0][1], r, angle);
}
