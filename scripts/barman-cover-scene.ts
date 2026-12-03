/**
 * Scène de la jaquette de Bar-Man, exécutée dans Chromium par
 * scripts/barman-cover.mjs. Elle réutilise le vrai moteur de rendu et les vrais
 * sprites du jeu : la jaquette ne peut pas diverger de ce que voient les joueurs.
 *
 * Composition : une partie en coop à 4, recadrée au centre du labyrinthe, J1
 * aux trousses de deux Spiritueux effrayés, le logo néon en bas.
 */

import { createSim, D_DOWN, D_LEFT, D_RIGHT, D_UP, type Dir } from '../frontend/src/tables/games/barman/sim/barmanSim';
import { ITEM_NONE, ITEM_PINT, MAZE_W } from '../frontend/src/tables/games/barman/sim/maze';
import { BarManView, MAZE_X, MAZE_Y, TILE } from '../frontend/src/tables/games/barman/engine/render';
import { warmSprites } from '../frontend/src/tables/games/barman/art/sprites';
import { PLAYER_COLORS } from '../frontend/src/tables/games/barman/art/palette';

export const COVER_W = 1280;
export const COVER_H = 720;

function place(m: { tx: number; ty: number; dir: Dir; t: number }, x: number, y: number, dir: Dir): void {
  m.tx = x;
  m.ty = y;
  m.dir = dir;
  m.t = 0;
}

export function paintCover(target: HTMLCanvasElement): void {
  warmSprites(PLAYER_COLORS);
  const stage = document.createElement('canvas');
  const view = new BarManView(stage, {
    ready: '', level: '', clear: '', glasses: '', out: '', noPad: '', quitHint: '', versus: '', coop: '', fright: '',
  });
  const s = createSim([0, 1, 2, 3].map((slot) => ({ slot, role: 'barman' as const })), 2026);
  s.attract = true; // pas de panneau de scores sur une jaquette
  s.phase = 'play';
  s.frame = 48; // bouche grande ouverte sur l'image figée

  const [j1, j2, j3, j4] = s.barmen;
  place(j1.m, 14, 9, D_RIGHT);
  j1.facing = D_RIGHT;
  place(j2.m, 16, 7, D_LEFT);
  j2.facing = D_LEFT;
  place(j3.m, 9, 5, D_RIGHT);
  j3.facing = D_RIGHT;
  place(j4.m, 27, 5, D_LEFT);
  j4.facing = D_LEFT;

  const [rhum, gin, absinthe, tequila] = s.spirits;
  for (const sp of s.spirits) sp.mode = 'active';
  place(rhum.m, 21, 7, D_LEFT);
  place(gin.m, 25, 5, D_RIGHT);
  place(absinthe.m, 17, 9, D_RIGHT);
  absinthe.frightened = true;
  place(tequila.m, 19, 9, D_RIGHT);
  tequila.frightened = true;
  s.frightUntil = s.frame + 600;

  // les verres déjà bus derrière les Bar-Men, et une pinte avalée
  const drink = (x: number, y: number) => {
    s.items[y * MAZE_W + x] = ITEM_NONE;
  };
  for (let x = 13; x <= 14; x += 1) drink(x, 9);
  for (let x = 16; x <= 21; x += 1) drink(x, 7);
  for (let x = 5; x <= 9; x += 1) drink(x, 5);
  for (let x = 27; x <= 31; x += 1) drink(x, 5);
  for (let i = 0; i < s.items.length; i += 1) if (s.items[i] === ITEM_PINT && i < MAZE_W * 5 && i % MAZE_W < 5) s.items[i] = ITEM_NONE;

  view.draw(s, 0);

  const ctx = target.getContext('2d');
  if (!ctx) return;
  target.width = COVER_W;
  target.height = COVER_H;
  // recadrage 16:9 au centre du labyrinthe, légèrement zoomé
  const cropW = 20 * TILE;
  const cropH = (cropW * COVER_H) / COVER_W;
  const cx = MAZE_X + 18.5 * TILE;
  const cy = MAZE_Y + 9 * TILE;
  ctx.drawImage(stage, cx - cropW / 2, cy - cropH / 2, cropW, cropH, 0, 0, COVER_W, COVER_H);

  // bandeau du logo, en bas : les personnages restent dégagés
  const band = ctx.createLinearGradient(0, COVER_H - 200, 0, COVER_H);
  band.addColorStop(0, 'rgba(7,5,18,0)');
  band.addColorStop(0.45, 'rgba(7,5,18,0.75)');
  band.addColorStop(1, 'rgba(7,5,18,0.95)');
  ctx.fillStyle = band;
  ctx.fillRect(0, COVER_H - 200, COVER_W, 200);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 112px "Orbitron", sans-serif';
  ctx.shadowColor = '#ff2bd6';
  for (const blur of [60, 30, 12]) {
    ctx.shadowBlur = blur;
    ctx.fillStyle = '#ff2bd6';
    ctx.fillText('BAR-MAN', COVER_W / 2, COVER_H - 86);
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe3fa';
  ctx.fillText('BAR-MAN', COVER_W / 2, COVER_H - 86);

  // liseré bas, rappel des 4 couleurs joueurs
  const w = COVER_W / 4;
  PLAYER_COLORS.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(i * w, COVER_H - 8, w, 8);
  });
}

(window as unknown as { paintCover: typeof paintCover }).paintCover = paintCover;
