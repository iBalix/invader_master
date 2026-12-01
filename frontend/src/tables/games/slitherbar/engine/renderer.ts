/**
 * Moteur de rendu de Slither Bar (Canvas 2D, 1920x1080, ratio 1).
 *
 * Une image =
 *   1. fond : deux grilles néon en parallaxe (étoiles lointaines à 45 % de la
 *      caméra, quadrillage du sol verrouillé sur le monde) : la vitesse se
 *      ressent même au milieu de nulle part ;
 *   2. bord de l'arène (anneau rouge) et extérieur assombri ;
 *   3. orbes visibles uniquement (frustum culling), sprites pré-rendus ;
 *   4. serpents visibles, de la queue vers la tête, segments hors écran sautés ;
 *   5. pseudos au-dessus des têtes.
 *
 * Les serpents sont INTERPOLÉS entre deux instantanés serveur (rendu ~130 ms
 * dans le passé) : 10 instantanés par seconde suffisent pour un mouvement
 * fluide à 60 images par seconde. Aucun shadowBlur, aucune allocation par
 * segment : les tampons d'interpolation sont réutilisés d'une image à l'autre.
 */

import { ORB_SHOT, SL, zoomOf } from '../sim/slitherShared';
import { ORB_SPRITE, SEG_CORE_R, SEG_SPRITE, drawHead, orbRadius, orbSprite, segmentSprite, skinOf } from '../art/skins';
import type { Frame, SlitherNet, SnakeFrame } from './net';

export const VIEW_W = SL.VIEW_W;
export const VIEW_H = SL.VIEW_H;
/** retard de rendu en ticks serveur : un intervalle d'instantané + marge de gigue */
const RENDER_DELAY_TICKS = SL.SNAP_EVERY + 0.6;

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

interface InterpSnake {
  id: string;
  flags: number;
  r: number;
  stride: number;
  xs: Float32Array;
  ys: Float32Array;
  n: number;
}

// ---------------------------------------------------------------------------
// Dessin d'un serpent (partagé avec la vitrine du lobby)
// ---------------------------------------------------------------------------

/**
 * Dessine un serpent en coordonnées monde. `stride` : un point transmis vaut
 * `stride` points du corps (couleurs des anneaux stables malgré le
 * sous-échantillonnage). Les trous entre points sont comblés par des
 * segments intermédiaires.
 */
export function drawSnake(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  skin: number,
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  n: number,
  r: number,
  stride: number,
  flags: number,
  time: number,
  screenW: number = VIEW_W,
  screenH: number = VIEW_H,
): void {
  if (n < 1) return;
  const zoom = cam.zoom;
  const halfW = screenW / 2;
  const halfH = screenH / 2;
  const rs = r * zoom;
  const size = (SEG_SPRITE * rs) / SEG_CORE_R;
  const half = size / 2;
  const boost = (flags & 1) !== 0;
  const guarded = (flags & 2) !== 0;
  const colors = skinOf(skin).colors.length;
  const step = Math.max(2, r * 0.5);

  if (guarded) ctx.globalAlpha = 0.45 + 0.25 * Math.sin(time / 90);

  // halo de boost : additif, un point sur trois
  if (boost) {
    ctx.globalCompositeOperation = 'lighter';
    const glow = segmentSprite(skin, 0, true);
    const g = size * 1.6;
    for (let i = n - 1; i >= 0; i -= 3) {
      const sx = (xs[i] - cam.x) * zoom + halfW;
      const sy = (ys[i] - cam.y) * zoom + halfH;
      if (sx < -g || sx > screenW + g || sy < -g || sy > screenH + g) continue;
      ctx.drawImage(glow, sx - g / 2, sy - g / 2, g, g);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  for (let i = n - 1; i >= 0; i--) {
    const x = xs[i];
    const y = ys[i];
    const sprite = segmentSprite(skin, Math.floor((i * stride) / 2) % colors, false);
    // segments intermédiaires vers le point suivant (vers la tête)
    if (i > 0) {
      const dx = xs[i - 1] - x;
      const dy = ys[i - 1] - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const parts = Math.min(8, Math.floor(d / step));
      for (let p = 0; p < parts; p++) {
        const t = p / (parts + 1);
        const sx = (x + dx * t - cam.x) * zoom + halfW;
        const sy = (y + dy * t - cam.y) * zoom + halfH;
        if (sx < -half || sx > screenW + half || sy < -half || sy > screenH + half) continue;
        ctx.drawImage(sprite, sx - half, sy - half, size, size);
      }
    }
    const sx = (x - cam.x) * zoom + halfW;
    const sy = (y - cam.y) * zoom + halfH;
    if (sx < -half || sx > screenW + half || sy < -half || sy > screenH + half) continue;
    ctx.drawImage(sprite, sx - half, sy - half, size, size);
  }

  const hx = (xs[0] - cam.x) * zoom + halfW;
  const hy = (ys[0] - cam.y) * zoom + halfH;
  if (hx > -size && hx < screenW + size && hy > -size && hy < screenH + size) {
    const angle = n > 1 ? Math.atan2(ys[0] - ys[1], xs[0] - xs[1]) : 0;
    drawHead(ctx, skin, hx, hy, rs, angle);
  }
  if (guarded) ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Fond
// ---------------------------------------------------------------------------

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  worldR: number,
  screenW: number = VIEW_W,
  screenH: number = VIEW_H,
): void {
  const zoom = cam.zoom;
  ctx.fillStyle = '#070512';
  ctx.fillRect(0, 0, screenW, screenH);

  // couche lointaine : points néon à 45 % de la caméra (parallaxe)
  const farSpacing = 150 * zoom;
  const fx = (-cam.x * 0.45 * zoom) % farSpacing;
  const fy = (-cam.y * 0.45 * zoom) % farSpacing;
  ctx.fillStyle = 'rgba(166,100,255,0.32)';
  for (let x = fx - farSpacing; x < screenW + farSpacing; x += farSpacing) {
    for (let y = fy - farSpacing; y < screenH + farSpacing; y += farSpacing) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // sol : quadrillage verrouillé sur le monde
  const spacing = 100 * zoom;
  const ox = (((-cam.x * zoom + screenW / 2) % spacing) + spacing) % spacing;
  const oy = (((-cam.y * zoom + screenH / 2) % spacing) + spacing) % spacing;
  ctx.strokeStyle = 'rgba(123,43,255,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox; x < screenW; x += spacing) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, screenH);
  }
  for (let y = oy; y < screenH; y += spacing) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(screenW, Math.round(y) + 0.5);
  }
  ctx.stroke();

  // bord de l'arène : extérieur assombri, anneau rouge néon
  const cx = -cam.x * zoom + screenW / 2;
  const cy = -cam.y * zoom + screenH / 2;
  const rr = worldR * zoom;
  const farthest = Math.hypot(Math.max(Math.abs(cx), Math.abs(screenW - cx)), Math.max(Math.abs(cy), Math.abs(screenH - cy)));
  if (farthest > rr) {
    ctx.fillStyle = 'rgba(40,0,14,0.62)';
    ctx.beginPath();
    ctx.rect(0, 0, screenW, screenH);
    ctx.arc(cx, cy, rr, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    for (const [w, a] of [[18, 0.08], [8, 0.22], [3, 0.9]] as const) {
      ctx.strokeStyle = `rgba(255,59,92,${a})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------
// Moteur
// ---------------------------------------------------------------------------

export class SlitherRenderer {
  readonly cam: Camera = { x: 0, y: 0, zoom: SL.ZOOM_MAX };
  private readonly interp = new Map<string, InterpSnake>();
  private readonly visible: InterpSnake[] = [];
  private lastTime = 0;
  /** score de mon serpent (zoom), lu dans le dernier instantané */
  private myScore: number = SL.START_SCORE;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly net: SlitherNet,
  ) {}

  /** mon serpent est-il affiché (interpolé) à cette image ? */
  myHeadVisible = false;

  render(now: number): void {
    const dt = this.lastTime ? Math.min(0.1, (now - this.lastTime) / 1000) : 0;
    this.lastTime = now;
    const net = this.net;
    const ctx = this.ctx;

    this.buildInterpolated(now);
    const latest = net.latest();
    const me = latest?.me ?? null;
    if (me?.alive) this.myScore = me.score;

    // caméra : sur ma tête si je suis en vie, sinon là où le serveur me montre
    const mine = net.myId ? this.visibleById(net.myId) : null;
    this.myHeadVisible = mine !== null && (me?.alive ?? false);
    if (this.myHeadVisible && mine) {
      this.cam.x = mine.xs[0];
      this.cam.y = mine.ys[0];
    } else if (latest) {
      const k = Math.min(1, dt * 4);
      this.cam.x += (latest.cx - this.cam.x) * k;
      this.cam.y += (latest.cy - this.cam.y) * k;
    }
    // dézoom progressif quand le serpent grossit
    const targetZoom = zoomOf(me?.alive ? this.myScore : SL.START_SCORE);
    this.cam.zoom += (targetZoom - this.cam.zoom) * Math.min(1, dt * 1.5);

    drawBackground(ctx, this.cam, net.worldR);
    this.drawOrbs(now);
    // les autres d'abord, mon serpent par-dessus
    for (const s of this.visible) {
      if (s.id === net.myId) continue;
      drawSnake(ctx, this.cam, net.roster.get(s.id)?.skin ?? 0, s.xs, s.ys, s.n, s.r, s.stride, s.flags, now);
    }
    if (mine) drawSnake(ctx, this.cam, net.roster.get(mine.id)?.skin ?? 0, mine.xs, mine.ys, mine.n, mine.r, mine.stride, mine.flags, now);
    this.drawNames();
  }

  private visibleById(id: string): InterpSnake | null {
    for (const s of this.visible) if (s.id === id) return s;
    return null;
  }

  /** instantanés a <= t < b, interpolation point à point quand la forme est la même */
  private buildInterpolated(now: number): void {
    this.visible.length = 0;
    const frames = this.net.frames;
    if (frames.length === 0) return;
    const tick = this.net.serverTick(now);
    const last: Frame = frames[frames.length - 1];
    if (tick === null) {
      this.fill(last, null, 0);
      return;
    }
    const t = tick - RENDER_DELAY_TICKS;
    // rendu rattrapé (instantané en retard) : le plus récent, sans extrapoler
    if (t >= last.n) {
      this.fill(last, null, 0);
      return;
    }
    if (t <= frames[0].n) {
      this.fill(frames[0], null, 0);
      return;
    }
    for (let i = frames.length - 1; i > 0; i--) {
      const a = frames[i - 1];
      if (a.n <= t) {
        const b = frames[i];
        this.fill(a, b, Math.max(0, Math.min(1, (t - a.n) / (b.n - a.n))));
        return;
      }
    }
    this.fill(last, null, 0);
  }

  private fill(a: Frame, b: Frame | null, alpha: number): void {
    const target = b ?? a;
    for (const sb of target.snakes.values()) {
      const sa: SnakeFrame | undefined = b ? a.snakes.get(sb.id) : undefined;
      let buf = this.interp.get(sb.id);
      if (!buf || buf.xs.length < sb.n) {
        buf = { id: sb.id, flags: 0, r: 0, stride: 1, xs: new Float32Array(Math.max(64, sb.n * 2)), ys: new Float32Array(Math.max(64, sb.n * 2)), n: 0 };
        this.interp.set(sb.id, buf);
      }
      buf.flags = sb.flags;
      buf.stride = sb.stride;
      buf.n = sb.n;
      if (sa && sa.n === sb.n && sa.stride === sb.stride) {
        buf.r = sa.r + (sb.r - sa.r) * alpha;
        for (let i = 0; i < sb.n; i++) {
          buf.xs[i] = sa.xs[i] + (sb.xs[i] - sa.xs[i]) * alpha;
          buf.ys[i] = sa.ys[i] + (sb.ys[i] - sa.ys[i]) * alpha;
        }
      } else if (sa && sa.stride === sb.stride) {
        // le serpent a grandi d'un cran : tête interpolée, le reste de b
        buf.r = sb.r;
        const common = Math.min(sa.n, sb.n);
        for (let i = 0; i < sb.n; i++) {
          if (i < common) {
            buf.xs[i] = sa.xs[i] + (sb.xs[i] - sa.xs[i]) * alpha;
            buf.ys[i] = sa.ys[i] + (sb.ys[i] - sa.ys[i]) * alpha;
          } else {
            buf.xs[i] = sb.xs[i];
            buf.ys[i] = sb.ys[i];
          }
        }
      } else {
        buf.r = sb.r;
        buf.xs.set(sb.xs.subarray(0, sb.n));
        buf.ys.set(sb.ys.subarray(0, sb.n));
      }
      this.visible.push(buf);
    }
    // oubli des tampons des serpents qui ne sont plus là
    if (this.interp.size > this.visible.length + 24) {
      const keep = new Set(this.visible.map((s) => s.id));
      for (const id of this.interp.keys()) if (!keep.has(id)) this.interp.delete(id);
    }
  }

  private drawOrbs(now: number): void {
    const ctx = this.ctx;
    const { x: camX, y: camY, zoom } = this.cam;
    const halfW = VIEW_W / 2;
    const halfH = VIEW_H / 2;
    const margin = 30;
    const minX = camX - halfW / zoom - margin;
    const maxX = camX + halfW / zoom + margin;
    const minY = camY - halfH / zoom - margin;
    const maxY = camY + halfH / zoom + margin;
    for (const orb of this.net.orbs.values()) {
      if (orb.x < minX || orb.x > maxX || orb.y < minY || orb.y > maxY) continue;
      const grow = orb.born > 0 ? Math.min(1, (now - orb.born) / 250) : 1;
      const pulse = 1 + 0.12 * Math.sin(now / (orb.k === ORB_SHOT ? 120 : 380) + orb.id);
      const radius = orbRadius(orb.k, orb.s) * pulse * grow;
      const size = (ORB_SPRITE * radius * zoom) / 10;
      const sx = (orb.x - camX) * zoom + halfW;
      const sy = (orb.y - camY) * zoom + halfH;
      ctx.drawImage(orbSprite(orb.k, orb.c), sx - size / 2, sy - size / 2, size, size);
    }
  }

  private drawNames(): void {
    const ctx = this.ctx;
    const { x: camX, y: camY, zoom } = this.cam;
    ctx.font = '600 22px "Bebas Neue", "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const s of this.visible) {
      const info = this.net.roster.get(s.id);
      if (!info) continue;
      const sx = (s.xs[0] - camX) * zoom + VIEW_W / 2;
      const sy = (s.ys[0] - camY) * zoom + VIEW_H / 2 - s.r * zoom - 10;
      if (sx < -100 || sx > VIEW_W + 100 || sy < -30 || sy > VIEW_H + 30) continue;
      const mine = s.id === this.net.myId;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(info.pseudo, sx + 1.5, sy + 1.5);
      ctx.fillStyle = mine ? '#FFFFFF' : 'rgba(255,255,255,0.78)';
      ctx.fillText(info.pseudo, sx, sy);
    }
  }
}

// ---------------------------------------------------------------------------
// Mini-carte (radar)
// ---------------------------------------------------------------------------

const HEAT_N = 24;

/**
 * Radar : densité d'orbes (zones riches) et position de tous les serpents.
 * Redessiné quelques fois par seconde seulement ; la densité est recalculée
 * moins souvent encore (une passe sur les orbes connues de la dalle).
 */
export class Minimap {
  private readonly heat = new Float32Array(HEAT_N * HEAT_N);
  private heatAt = 0;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly size: number,
  ) {}

  draw(net: SlitherNet, cam: Camera, now: number): void {
    const ctx = this.ctx;
    const size = this.size;
    const R = net.worldR;
    const scale = size / 2 / R;
    const mid = size / 2;
    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(7,5,18,0.82)';
    ctx.beginPath();
    ctx.arc(mid, mid, mid - 1, 0, Math.PI * 2);
    ctx.fill();

    if (now - this.heatAt > 1000) {
      this.heatAt = now;
      this.heat.fill(0);
      for (const orb of net.orbs.values()) {
        const hx = Math.floor(((orb.x + R) / (2 * R)) * HEAT_N);
        const hy = Math.floor(((orb.y + R) / (2 * R)) * HEAT_N);
        if (hx < 0 || hy < 0 || hx >= HEAT_N || hy >= HEAT_N) continue;
        this.heat[hy * HEAT_N + hx] += orb.k === 2 ? 6 : orb.k === 1 ? 2 : orb.k >= 3 ? 2 + orb.s * 3 : 1;
      }
    }
    let max = 1;
    for (let i = 0; i < this.heat.length; i++) if (this.heat[i] > max) max = this.heat[i];
    const cell = size / HEAT_N;
    ctx.save();
    ctx.beginPath();
    ctx.arc(mid, mid, mid - 2, 0, Math.PI * 2);
    ctx.clip();
    for (let y = 0; y < HEAT_N; y++) {
      for (let x = 0; x < HEAT_N; x++) {
        const v = this.heat[y * HEAT_N + x] / max;
        if (v < 0.25) continue;
        ctx.fillStyle = `rgba(51,226,255,${(v - 0.2) * 0.42})`;
        ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
      }
    }
    // champ de la caméra
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    const vw = (VIEW_W / cam.zoom) * scale;
    const vh = (VIEW_H / cam.zoom) * scale;
    ctx.strokeRect(mid + cam.x * scale - vw / 2, mid + cam.y * scale - vh / 2, vw, vh);
    ctx.restore();

    // serpents : le meneur en or, moi en blanc cerclé, les autres à la couleur de leur skin
    const leader = net.top[0]?.[0] ?? null;
    for (const [id, x, y, score] of net.minimap) {
      if (id === net.myId) continue;
      const info = net.roster.get(id);
      ctx.fillStyle = id === leader ? '#FFD25E' : skinOf(info?.skin ?? 0).glow;
      const r = 2 + Math.min(4, Math.sqrt(score) / 6);
      ctx.beginPath();
      ctx.arc(mid + x * scale, mid + y * scale, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const me = net.minimap.find(([id]) => id === net.myId);
    if (me) {
      const px = mid + me[1] * scale;
      const py = mid + me[2] * scale;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255,59,92,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mid, mid, mid - 1, 0, Math.PI * 2);
    ctx.stroke();
  }
}
