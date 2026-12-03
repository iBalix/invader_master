/**
 * Rendu Canvas 2D de Bar-Man sur la dalle 1920x1080 (toutes les dalles des
 * tables ont cette définition, cf. CLAUDE.md : pas de mise en page adaptative).
 *
 * Budget mini-PC : par image, on ne fait que des drawImage et quelques
 * fillText. Tout le reste est pré-rendu hors écran :
 *   - le décor (fond, murs néon, cave) : une fois par niveau ;
 *   - les verres : un calque dont on efface une case quand un verre est bu ;
 *   - le panneau des joueurs : redessiné seulement quand un score, une vie
 *     ou un état change ;
 *   - les sprites : cf. art/sprites.ts.
 */

import {
  PLAYER_SPAWNS,
  ITEM_BONUS,
  ITEM_GLASS,
  ITEM_PINT,
  MAZE_H,
  MAZE_W,
  TILE_CAVE,
  TILE_DOOR,
  TILE_WALL,
  tileAt,
} from '../sim/maze';
import {
  D_NONE,
  FPS,
  moverX,
  moverY,
  spiritLook,
  spiritPos,
  type BarMan,
  type SimState,
  type Spirit,
} from '../sim/barmanSim';
import {
  BM_COLORS,
  FONT_HUD,
  FONT_PIXEL,
  FONT_TITLE,
  PLAYER_COLORS,
  PLAYER_NAMES,
  SPIRIT_COLORS,
  SPIRIT_NAMES,
  WALL_COLORS,
} from '../art/palette';
import { GLASS_SIZE, PINT_SIZE, barManSprite, glassSprite, pintSprite, spiritSprite } from '../art/sprites';

export const VIEW_W = 1920;
export const VIEW_H = 1080;
export const TILE = 40;
export const MAZE_PX_W = MAZE_W * TILE;
export const MAZE_PX_H = MAZE_H * TILE;
export const MAZE_X = Math.round((VIEW_W - MAZE_PX_W) / 2);
export const MAZE_Y = 140;

const SIDE_W = MAZE_X - 24;
const DEATH_FRAMES = 70;
/** taille affichée des personnages : un peu plus large qu'un couloir, comme sur borne */
const CHAR_SIZE = Math.round(TILE * 1.45);
/** cycle de la bouche de Bar-Man : ouverte, mi-close, fermée, mi-close */
const MOUTH_CYCLE = [0, 1, 2, 1];

type Canvas = HTMLCanvasElement;

function makeCanvas(w: number, h: number): Canvas {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: Canvas): CanvasRenderingContext2D {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas 2D indisponible');
  return ctx;
}

/** libellés de l'écran, traduisibles */
export interface ViewTexts {
  ready: string;
  level: string;
  clear: string;
  glasses: string;
  out: string;
  noPad: string;
  quitHint: string;
  versus: string;
  coop: string;
  /** pendant la frayeur : « PINTE ! LES SPIRITUEUX ONT PEUR » */
  fright: string;
}

/** dessine les murs néon d'un niveau : tubes passant par le centre des cases murs */
function paintWalls(ctx: CanvasRenderingContext2D, color: string, flash: boolean): void {
  const half = TILE / 2;
  const path = new Path2D();
  for (let y = 0; y < MAZE_H; y += 1) {
    for (let x = 0; x < MAZE_W; x += 1) {
      if (tileAt(x, y) !== TILE_WALL) continue;
      const cx = x * TILE + half;
      const cy = y * TILE + half;
      let linked = false;
      if (x + 1 < MAZE_W && tileAt(x + 1, y) === TILE_WALL) {
        path.moveTo(cx, cy);
        path.lineTo(cx + TILE, cy);
        linked = true;
      }
      if (y + 1 < MAZE_H && tileAt(x, y + 1) === TILE_WALL) {
        path.moveTo(cx, cy);
        path.lineTo(cx, cy + TILE);
        linked = true;
      }
      const leftWall = x > 0 && tileAt(x - 1, y) === TILE_WALL;
      const upWall = y > 0 && tileAt(x, y - 1) === TILE_WALL;
      if (!linked && !leftWall && !upWall) {
        path.moveTo(cx + 0.1, cy);
        path.lineTo(cx, cy);
      }
    }
  }
  const neon = flash ? '#ffffff' : color;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = neon;
  ctx.shadowBlur = 22;
  ctx.strokeStyle = neon;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = TILE * 0.5;
  ctx.stroke(path);
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 10;
  ctx.lineWidth = TILE * 0.4;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#12051f';
  ctx.lineWidth = TILE * 0.24;
  ctx.stroke(path);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke(path);
  ctx.restore();
}

function paintCave(ctx: CanvasRenderingContext2D): void {
  // intérieur de la cave : lueur ambrée, et le comptoir rose en guise de porte
  for (let y = 0; y < MAZE_H; y += 1) {
    for (let x = 0; x < MAZE_W; x += 1) {
      const t = tileAt(x, y);
      if (t === TILE_CAVE) {
        ctx.fillStyle = 'rgba(255,181,46,0.07)';
        ctx.fillRect(x * TILE, y * TILE + 6, TILE, TILE - 12);
      } else if (t === TILE_DOOR) {
        ctx.save();
        ctx.shadowColor = BM_COLORS.magenta;
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#ff8ae8';
        ctx.fillRect(x * TILE - 8, y * TILE + TILE / 2 - 4, TILE + 16, 8);
        ctx.restore();
      }
    }
  }
}

export class BarManView {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly bg = makeCanvas(VIEW_W, VIEW_H);
  private readonly mazeLayers = new Map<string, Canvas>();
  private readonly itemsLayer = makeCanvas(MAZE_PX_W, MAZE_PX_H);
  private readonly hudLayer = makeCanvas(VIEW_W, VIEW_H);
  private shownItems: Uint8Array | null = null;
  private hudKey = '';
  private texts: ViewTexts;

  constructor(canvas: Canvas, texts: ViewTexts) {
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;
    this.ctx = ctx2d(canvas);
    this.texts = texts;
    this.paintBackground();
  }

  setTexts(texts: ViewTexts): void {
    this.texts = texts;
    this.hudKey = '';
  }

  private paintBackground(): void {
    const ctx = ctx2d(this.bg);
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, '#0f0a24');
    grad.addColorStop(0.7, '#070512');
    grad.addColorStop(1, '#050310');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const halo = ctx.createRadialGradient(VIEW_W / 2, 0, 0, VIEW_W / 2, 0, 900);
    halo.addColorStop(0, 'rgba(123,43,255,0.22)');
    halo.addColorStop(1, 'rgba(123,43,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // logo, une fois pour toutes
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 64px ${FONT_TITLE}`;
    ctx.shadowColor = BM_COLORS.magenta;
    ctx.shadowBlur = 26;
    ctx.fillStyle = BM_COLORS.magenta;
    ctx.fillText('BAR-MAN', VIEW_W / 2, 56);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd6f6';
    ctx.fillText('BAR-MAN', VIEW_W / 2, 56);
    ctx.restore();
  }

  private mazeLayer(level: number, flash: boolean): Canvas {
    const color = WALL_COLORS[(level - 1) % WALL_COLORS.length];
    const key = `${color}|${flash ? 1 : 0}`;
    let c = this.mazeLayers.get(key);
    if (!c) {
      c = makeCanvas(MAZE_PX_W, MAZE_PX_H);
      const ctx = ctx2d(c);
      paintCave(ctx);
      paintWalls(ctx, color, flash);
      this.mazeLayers.set(key, c);
    }
    return c;
  }

  /** synchronise le calque des verres avec la sim (efface ce qui a été bu) */
  private syncItems(items: Uint8Array): void {
    const ctx = ctx2d(this.itemsLayer);
    const glass = glassSprite();
    const full = !this.shownItems;
    if (full) {
      ctx.clearRect(0, 0, MAZE_PX_W, MAZE_PX_H);
      this.shownItems = new Uint8Array(items.length);
    }
    const shown = this.shownItems as Uint8Array;
    for (let i = 0; i < items.length; i += 1) {
      if (shown[i] === items[i]) continue;
      const x = (i % MAZE_W) * TILE;
      const y = Math.floor(i / MAZE_W) * TILE;
      ctx.clearRect(x, y, TILE, TILE);
      // verre bonus (cercle d'une pinte bue) : même verre, il compte pareil pour le joueur
      if (items[i] === ITEM_GLASS || items[i] === ITEM_BONUS) ctx.drawImage(glass, x + (TILE - GLASS_SIZE) / 2, y + (TILE - GLASS_SIZE) / 2);
      shown[i] = items[i];
    }
  }

  /** nouveau labyrinthe (niveau suivant, nouvelle partie) : tout redessiner */
  resetItems(): void {
    this.shownItems = null;
  }

  draw(s: SimState, now: number, opts: { dim?: boolean; pads?: readonly boolean[] } = {}): void {
    const ctx = this.ctx;
    const f = s.frame;
    ctx.drawImage(this.bg, 0, 0);

    const flash = s.phase === 'clear' && Math.floor(f / 12) % 2 === 1;
    ctx.drawImage(this.mazeLayer(s.level, flash), MAZE_X, MAZE_Y);
    this.syncItems(s.items);
    ctx.drawImage(this.itemsLayer, MAZE_X, MAZE_Y);

    // pintes : elles respirent
    const pint = pintSprite();
    const pulse = 0.86 + 0.14 * Math.sin(now / 160);
    for (let i = 0; i < s.items.length; i += 1) {
      if (s.items[i] !== ITEM_PINT) continue;
      const cx = MAZE_X + (i % MAZE_W) * TILE + TILE / 2;
      const cy = MAZE_Y + Math.floor(i / MAZE_W) * TILE + TILE / 2;
      const size = PINT_SIZE * (TILE / 48) * pulse;
      ctx.drawImage(pint, cx - size / 2, cy - size / 2, size, size);
    }

    for (const sp of s.spirits) this.drawSpirit(s, sp);
    for (const b of s.barmen) this.drawBarMan(s, b);
    this.drawPopups(s);

    if (!s.attract) {
      this.drawHud(s, opts.pads ?? []);
      ctx.drawImage(this.hudLayer, 0, 0);
      this.drawBanner(s);
      this.drawFright(s);
    }
    if (opts.dim) {
      ctx.fillStyle = 'rgba(5,3,16,0.62)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  private drawBarMan(s: SimState, b: BarMan): void {
    if (b.state === 'out') return;
    const ctx = this.ctx;
    const color = PLAYER_COLORS[b.slot];
    const x = MAZE_X + moverX(b.m) * TILE + TILE / 2;
    const y = MAZE_Y + moverY(b.m) * TILE + TILE / 2;
    const moving = b.m.dir !== D_NONE;
    const frame = moving ? MOUTH_CYCLE[Math.floor(s.frame / 4) % MOUTH_CYCLE.length] : 0;
    const sprite = barManSprite(color, b.facing, frame);
    const size = CHAR_SIZE;
    ctx.save();
    ctx.translate(x, y - (moving ? Math.abs(Math.sin(s.frame / 5)) * 2 : 0));
    if (b.state === 'dead') {
      const p = Math.min(1, (s.frame - b.diedAt) / DEATH_FRAMES);
      if (p >= 1) {
        ctx.restore();
        return;
      }
      ctx.rotate(p * Math.PI * 3);
      ctx.scale(1 - p, 1 - p);
      ctx.globalAlpha = 1 - p * 0.6;
    } else {
      // il se penche dans le sens de la marche
      if (b.facing === 2) ctx.rotate(-0.1);
      else if (b.facing === 4) ctx.rotate(0.1);
      if (s.frame < b.invulnUntil && Math.floor(s.frame / 6) % 2 === 0) ctx.globalAlpha = 0.35;
    }
    ctx.drawImage(sprite, -size / 2, -size / 2 - 2, size, size);
    ctx.restore();
    if (b.state === 'alive' && !s.attract) {
      // étiquette du joueur : chacun repère SON Bar-Man d'un coup d'œil
      ctx.save();
      ctx.font = `12px ${FONT_PIXEL}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(5,3,16,0.75)';
      ctx.fillRect(x - 17, y - size / 2 - 19, 34, 17);
      ctx.fillStyle = color;
      ctx.fillText(PLAYER_NAMES[b.slot], x, y - size / 2 - 6);
      ctx.restore();
    }
  }

  private drawSpirit(s: SimState, sp: Spirit): void {
    const ctx = this.ctx;
    const p = spiritPos(sp);
    const x = MAZE_X + p.x * TILE + TILE / 2;
    const y = MAZE_Y + p.y * TILE + TILE / 2 + Math.sin((s.frame + sp.kind * 17) / 10) * 2;
    const frame = Math.floor(s.frame / 10) % 2;
    let variant: 'normal' | 'fright' | 'flash' | 'eyes' = 'normal';
    if (sp.mode === 'eyes' || sp.mode === 'entering') variant = 'eyes';
    else if (sp.frightened) {
      const left = s.frightUntil - s.frame;
      variant = left < 2 * FPS && Math.floor(s.frame / 10) % 2 === 0 ? 'flash' : 'fright';
    }
    const sprite = spiritSprite(sp.kind, spiritLook(sp), variant, frame);
    const size = CHAR_SIZE;
    ctx.drawImage(sprite, x - size / 2, y - size / 2 - 2, size, size);
    if (sp.pilot !== null && variant !== 'eyes') {
      // Spiritueux piloté : la couleur et le nom du joueur au-dessus
      ctx.save();
      ctx.font = `14px ${FONT_PIXEL}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PLAYER_COLORS[sp.pilot];
      ctx.fillText(PLAYER_NAMES[sp.pilot], x, y - size / 2 - 4);
      ctx.strokeStyle = PLAYER_COLORS[sp.pilot];
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + size / 2 - 4, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPopups(s: SimState): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `24px ${FONT_PIXEL}`;
    ctx.textAlign = 'center';
    ctx.shadowColor = BM_COLORS.amber;
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffe9a8';
    for (const sp of s.spirits) {
      if (!sp.popup) continue;
      const x = MAZE_X + sp.popup.x * TILE + TILE / 2;
      const y = MAZE_Y + sp.popup.y * TILE + TILE / 2 - (60 - (sp.popup.until - s.frame) / 2);
      ctx.fillText(String(sp.popup.value), x, y);
    }
    ctx.restore();
  }

  /**
   * Frayeur en cours : bandeau ambré à la place de la ligne d'état, avec le
   * décompte. Il clignote les 2 dernières secondes, comme les Spiritueux.
   */
  private drawFright(s: SimState): void {
    if (s.phase !== 'play' || s.frame >= s.frightUntil) return;
    const left = (s.frightUntil - s.frame) / FPS;
    if (left < 2 && Math.floor(s.frame / 10) % 2 === 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#0c0820';
    ctx.fillRect(VIEW_W / 2 - 430, 94, 860, 36);
    ctx.font = `20px ${FONT_PIXEL}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = BM_COLORS.amber;
    ctx.shadowBlur = 12;
    ctx.fillStyle = BM_COLORS.amber;
    ctx.fillText(`${this.texts.fright}  ${Math.ceil(left)}`, VIEW_W / 2, 113);
    ctx.restore();
  }

  private drawBanner(s: SimState): void {
    let text: string | null = null;
    let color: string = BM_COLORS.amber;
    if (s.phase === 'ready') {
      text = s.level > 1 ? `${this.texts.level} ${s.level}` : this.texts.ready;
    } else if (s.phase === 'clear') {
      text = this.texts.clear;
      color = BM_COLORS.cyan;
    }
    if (!text) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `32px ${FONT_PIXEL}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const x = MAZE_X + MAZE_PX_W / 2;
    const y = MAZE_Y + PLAYER_SPAWNS[0].y * TILE + TILE / 2;
    ctx.fillStyle = 'rgba(5,3,16,0.8)';
    ctx.fillRect(x - 330, y - 34, 660, 68);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 2);
    ctx.restore();
  }

  /** panneaux latéraux : J1/J3 à gauche, J2/J4 à droite ; redessinés sur changement */
  private drawHud(s: SimState, pads: readonly boolean[]): void {
    const rows = s.barmen.map((b) => `${b.slot}:${b.score}:${b.lives}:${b.state}`).join('|');
    const pilots = s.spirits.map((sp) => `${sp.pilot}:${sp.score}`).join('|');
    const key = `${rows}#${pilots}#${s.level}#${s.remaining}#${pads.map((p) => (p ? 1 : 0)).join('')}`;
    if (key === this.hudKey) return;
    this.hudKey = key;

    const ctx = ctx2d(this.hudLayer);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    ctx.textBaseline = 'middle';

    // ligne d'état sous le logo
    ctx.textAlign = 'center';
    ctx.font = `20px ${FONT_HUD}`;
    ctx.fillStyle = '#cdbdf5';
    const mode = s.mode === 'versus' ? this.texts.versus : this.texts.coop;
    ctx.fillText(`${mode}  ·  ${this.texts.level} ${s.level}  ·  ${s.remaining} ${this.texts.glasses}`, VIEW_W / 2, 112);

    // discret rappel de sortie, en haut à gauche
    ctx.textAlign = 'left';
    ctx.font = `13px ${FONT_HUD}`;
    ctx.fillStyle = 'rgba(205,189,245,0.45)';
    ctx.fillText(this.texts.quitHint, 24, 30);

    // cartes joueurs
    const cards: Array<{ slot: number; title: string; color: string; score: number; lives: number | null; out: boolean; tag: string }> = [];
    for (const b of s.barmen) {
      cards.push({
        slot: b.slot,
        title: PLAYER_NAMES[b.slot],
        color: PLAYER_COLORS[b.slot],
        score: b.score,
        lives: b.state === 'out' ? 0 : b.lives,
        out: b.state === 'out',
        tag: 'BAR-MAN',
      });
    }
    for (const sp of s.spirits) {
      if (sp.pilot === null) continue;
      cards.push({
        slot: sp.pilot,
        title: PLAYER_NAMES[sp.pilot],
        color: PLAYER_COLORS[sp.pilot],
        score: sp.score,
        lives: null,
        out: false,
        tag: SPIRIT_NAMES[sp.kind],
      });
    }
    for (const card of cards) {
      const left = card.slot % 2 === 0;
      const x = left ? 12 : VIEW_W - 12 - SIDE_W;
      const y = card.slot < 2 ? MAZE_Y : MAZE_Y + MAZE_PX_H / 2 + 8;
      const h = MAZE_PX_H / 2 - 8;
      ctx.globalAlpha = card.out ? 0.45 : 1;
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x, y, SIDE_W, h);
      ctx.strokeStyle = card.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, SIDE_W - 2, h - 2);
      const cx = x + SIDE_W / 2;
      ctx.textAlign = 'center';
      ctx.fillStyle = card.color;
      ctx.font = `28px ${FONT_PIXEL}`;
      ctx.fillText(card.title, cx, y + 40);
      ctx.font = `13px ${FONT_PIXEL}`;
      ctx.fillStyle = card.tag === 'BAR-MAN' ? '#ffffff' : SPIRIT_COLORS[SPIRIT_NAMES.indexOf(card.tag)];
      ctx.fillText(card.tag, cx, y + 78);
      const sprite = card.tag === 'BAR-MAN'
        ? barManSprite(card.color, 3, 0)
        : spiritSprite(SPIRIT_NAMES.indexOf(card.tag), 3, 'normal', 0);
      ctx.drawImage(sprite, cx - 40, y + 94, 80, 80);
      ctx.font = `22px ${FONT_PIXEL}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(card.score), cx, y + 206);
      if (card.lives !== null) {
        const mini = barManSprite(card.color, 0, 0);
        const n = Math.min(card.lives, 5);
        for (let i = 0; i < n; i += 1) ctx.drawImage(mini, cx - (n * 30) / 2 + i * 30, y + 232, 30, 30);
        if (card.out) {
          ctx.font = `16px ${FONT_PIXEL}`;
          ctx.fillStyle = BM_COLORS.danger;
          ctx.fillText(this.texts.out, cx, y + 252);
        }
      }
      if (pads.length && !pads[card.slot]) {
        ctx.font = `12px ${FONT_HUD}`;
        ctx.fillStyle = BM_COLORS.danger;
        ctx.fillText(this.texts.noPad, cx, y + h - 26);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
}
