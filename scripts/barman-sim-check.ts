/**
 * Bar-Man : contrôles de la simulation (frontend/src/tables/games/barman/sim).
 *
 *   npx tsx scripts/barman-sim-check.ts
 *
 * 1. Labyrinthe : toutes les cases praticables sont reliées, aucune impasse,
 *    AUCUN « pont » (couloir dont la coupure isolerait une zone : un recoin à
 *    une seule entrée, donc un cul-de-sac même sans case en bout de ligne),
 *    aucun pilier isolé, symétrie gauche/droite, verres et pintes.
 * 2. Coop à 4 : des bots (plus court chemin vers le verre le plus proche)
 *    jouent ; on vérifie qu'aucune entité ne sort des couloirs, que les
 *    niveaux se vident et que la partie finit proprement.
 * 3. Versus : 1 Bar-Man bot contre 1 Spiritueux piloté au hasard + 3 IA ; la
 *    partie doit désigner un vainqueur.
 * 4. Coût : nombre de pas de sim par milliseconde (budget : une frame de
 *    rendu ne doit jamais attendre la sim sur les mini-PC des tables).
 */

import {
  D_NONE,
  DX,
  DY,
  createSim,
  moverX,
  moverY,
  spiritPos,
  stepSim,
  type Dir,
  type SimState,
} from '../frontend/src/tables/games/barman/sim/barmanSim.js';
import {
  ITEM_GLASS,
  ITEM_NONE,
  ITEM_PINT,
  MAZE,
  MAZE_H,
  MAZE_W,
  TILE_PATH,
  openForGhost,
  openForPlayer,
  wrapX,
} from '../frontend/src/tables/games/barman/sim/maze.js';

let failures = 0;
function check(cond: boolean, label: string): void {
  if (cond) console.log(`  ok   ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL ${label}`);
  }
}

// ------------------------------------------------------------------ 1. labyrinthe

console.log('1. Labyrinthe');
{
  let total = 0;
  let start = -1;
  let dead = 0;
  let mirror = true;
  let glasses = 0;
  let pints = 0;
  for (let y = 0; y < MAZE_H; y += 1) {
    for (let x = 0; x < MAZE_W; x += 1) {
      const i = y * MAZE_W + x;
      if (MAZE.tiles[i] !== MAZE.tiles[y * MAZE_W + (MAZE_W - 1 - x)]) mirror = false;
      if (MAZE.items[i] === ITEM_GLASS) glasses += 1;
      if (MAZE.items[i] === ITEM_PINT) pints += 1;
      if (!openForPlayer(x, y)) continue;
      total += 1;
      if (start < 0) start = i;
      let n = 0;
      for (let d = 1; d <= 4; d += 1) if (openForPlayer(x + DX[d], y + DY[d])) n += 1;
      if (n < 2) dead += 1;
    }
  }
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const i = queue.pop() as number;
    const x = i % MAZE_W;
    const y = Math.floor(i / MAZE_W);
    for (let d = 1; d <= 4; d += 1) {
      const nx = wrapX(x + DX[d]);
      const ny = y + DY[d];
      if (!openForPlayer(nx, ny)) continue;
      const j = ny * MAZE_W + nx;
      if (!seen.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  check(seen.size === total, `cases reliées : ${seen.size}/${total}`);

  // ponts (Tarjan) : une arête dont la coupure déconnecte = recoin à une seule entrée
  const key = (x: number, y: number) => y * MAZE_W + wrapX(x);
  const disc = new Map<number, number>();
  const low = new Map<number, number>();
  let clock = 0;
  const bridges: string[] = [];
  const neighbours = (i: number): number[] => {
    const x = i % MAZE_W;
    const y = Math.floor(i / MAZE_W);
    const out: number[] = [];
    for (let d = 1; d <= 4; d += 1) if (openForPlayer(x + DX[d], y + DY[d])) out.push(key(x + DX[d], y + DY[d]));
    return [...new Set(out)];
  };
  const stack: Array<[number, number, number]> = [[start, -1, 0]];
  disc.set(start, clock);
  low.set(start, clock);
  clock += 1;
  while (stack.length) {
    const top = stack[stack.length - 1];
    const [u, parent, i] = top;
    const nb = neighbours(u);
    if (i < nb.length) {
      top[2] += 1;
      const v = nb[i];
      if (v === parent) continue;
      if (!disc.has(v)) {
        disc.set(v, clock);
        low.set(v, clock);
        clock += 1;
        stack.push([v, u, 0]);
      } else low.set(u, Math.min(low.get(u) as number, disc.get(v) as number));
    } else {
      stack.pop();
      if (parent >= 0) {
        low.set(parent, Math.min(low.get(parent) as number, low.get(u) as number));
        if ((low.get(u) as number) > (disc.get(parent) as number)) bridges.push(`(${parent % MAZE_W},${Math.floor(parent / MAZE_W)})`);
      }
    }
  }
  check(bridges.length === 0, `aucun recoin à une seule entrée (ponts : ${bridges.length}${bridges.length ? ' ' + bridges.slice(0, 5).join(' ') : ''})`);

  // pilier isolé : un mur seul au milieu des couloirs, disgracieux et source de mini-boucles
  let isolated = 0;
  for (let y = 1; y < MAZE_H - 1; y += 1) {
    for (let x = 1; x < MAZE_W - 1; x += 1) {
      if (MAZE.tiles[y * MAZE_W + x] !== 0) continue;
      let walls = 0;
      for (let d = 1; d <= 4; d += 1) if (MAZE.tiles[(y + DY[d]) * MAZE_W + x + DX[d]] === 0) walls += 1;
      if (walls === 0) isolated += 1;
    }
  }
  check(isolated === 0, `aucun pilier isolé (${isolated})`);
  check(dead === 0, `aucune impasse (${dead})`);
  check(mirror, 'symétrie gauche/droite');
  check(pints === 4, `4 pintes (${pints})`);
  check(glasses > 200, `verres : ${glasses}`);
  check(MAZE.itemCount === glasses + pints, 'compte des objets');
}

// ------------------------------------------------------------------ bots

/** direction du plus court chemin vers l'objet le plus proche (BFS) */
function botDir(s: SimState, slot: number): Dir {
  const b = s.barmen.find((x) => x.slot === slot);
  if (!b || b.state !== 'alive') return D_NONE;
  const sx = Math.round(moverX(b.m));
  const sy = Math.round(moverY(b.m));
  const startX = wrapX(sx);
  const prev = new Int16Array(MAZE_W * MAZE_H).fill(-1);
  const first = new Int8Array(MAZE_W * MAZE_H).fill(0);
  const start = sy * MAZE_W + startX;
  prev[start] = start;
  const queue = [start];
  // fuite élémentaire : les cases voisines d'un Spiritueux dangereux sont évitées
  const danger = new Set<number>();
  for (const sp of s.spirits) {
    if (sp.mode !== 'active' || sp.frightened) continue;
    const p = spiritPos(sp);
    const gx = wrapX(Math.round(p.x));
    const gy = Math.round(p.y);
    danger.add(gy * MAZE_W + gx);
    for (let d = 1; d <= 4; d += 1) danger.add((gy + DY[d]) * MAZE_W + wrapX(gx + DX[d]));
  }
  for (let q = 0; q < queue.length; q += 1) {
    const i = queue[q];
    const x = i % MAZE_W;
    const y = Math.floor(i / MAZE_W);
    if (i !== start && s.items[i] !== ITEM_NONE) return first[i] as Dir;
    for (let d = 1; d <= 4; d += 1) {
      const nx = wrapX(x + DX[d]);
      const ny = y + DY[d];
      if (!openForPlayer(nx, ny)) continue;
      const j = ny * MAZE_W + nx;
      if (prev[j] >= 0 || danger.has(j)) continue;
      prev[j] = i;
      first[j] = i === start ? d : first[i];
      queue.push(j);
    }
  }
  return ((s.frame >> 5) % 4) + 1 as Dir;
}

function assertOnTrack(s: SimState): string | null {
  for (const b of s.barmen) {
    if (b.state !== 'alive') continue;
    if (!openForPlayer(b.m.tx, b.m.ty)) return `Bar-Man ${b.slot} dans un mur (${b.m.tx},${b.m.ty})`;
    if (!Number.isFinite(moverX(b.m))) return 'position NaN';
  }
  for (const sp of s.spirits) {
    if (sp.mode !== 'active') continue;
    if (!openForGhost(sp.m.tx, sp.m.ty, false)) return `Spiritueux ${sp.kind} hors couloir (${sp.m.tx},${sp.m.ty})`;
  }
  return null;
}

// ------------------------------------------------------------------ 2. coop

console.log('2. Coop à 4 joueurs (bots)');
{
  const s = createSim(
    [0, 1, 2, 3].map((slot) => ({ slot, role: 'barman' as const })),
    42,
  );
  let error: string | null = null;
  let levelsCleared = 0;
  let maxFrames = 60 * 60 * 15;
  let eaten = 0;
  const wants: Dir[] = [0, 0, 0, 0];
  while (s.phase !== 'over' && maxFrames-- > 0) {
    for (let slot = 0; slot < 4; slot += 1) wants[slot] = botDir(s, slot);
    const level = s.level;
    stepSim(s, wants);
    if (s.level > level) levelsCleared += 1;
    if (s.events & 4) eaten += 1;
    error = assertOnTrack(s);
    if (error) break;
  }
  check(error === null, `toujours dans les couloirs${error ? ` : ${error}` : ''}`);
  check(levelsCleared >= 1, `niveaux vidés : ${levelsCleared}`);
  check(eaten >= 1, `Spiritueux mangés : ${eaten}`);
  console.log(
    `     fin : phase=${s.phase} niveau=${s.level} frames=${s.frame} (${(s.frame / 60 / 60).toFixed(1)} min) scores=${s.barmen
      .map((b) => b.score)
      .join('/')}`,
  );
}

// ------------------------------------------------------------------ 3. versus

console.log('3. Versus 1 Bar-Man contre 1 Spiritueux piloté');
{
  let winners = 0;
  for (let seed = 1; seed <= 5; seed += 1) {
    const s = createSim(
      [
        { slot: 0, role: 'barman' },
        { slot: 1, role: 'spirit' },
      ],
      seed,
    );
    check(s.mode === 'versus' && s.spirits[0].pilot === 1, `seed ${seed} : Rhum piloté par le joueur 2`);
    const wants: Dir[] = [0, 0, 0, 0];
    let guard = 60 * 60 * 20;
    let error: string | null = null;
    let pilotDir: Dir = 2;
    while (s.phase !== 'over' && guard-- > 0) {
      wants[0] = botDir(s, 0);
      if (s.frame % 40 === 0) pilotDir = (Math.floor(((seed * 7919 + s.frame) % 97) / 25) + 1) as Dir;
      wants[1] = pilotDir;
      stepSim(s, wants);
      error = assertOnTrack(s);
      if (error) break;
    }
    check(error === null, `seed ${seed} : couloirs respectés${error ? ` : ${error}` : ''}`);
    if (s.winner) winners += 1;
    console.log(`     seed ${seed} : vainqueur=${s.winner} en ${(s.frame / 60).toFixed(0)} s, prises du pilote=${s.spirits[0].catches}`);
  }
  check(winners === 5, `un vainqueur à chaque partie (${winners}/5)`);
}

// ------------------------------------------------------------------ 4. coût

console.log('4. Coût de la simulation');
{
  const s = createSim([0, 1, 2, 3].map((slot) => ({ slot, role: 'barman' as const })), 7);
  const wants: Dir[] = [4, 2, 1, 3];
  const n = 60 * 60 * 5;
  const t0 = performance.now();
  for (let i = 0; i < n; i += 1) {
    if (s.phase === 'over') break;
    stepSim(s, wants);
  }
  const ms = performance.now() - t0;
  const perMs = Math.round(s.frame / ms);
  console.log(`     ${s.frame} pas en ${ms.toFixed(1)} ms (${perMs} pas/ms)`);
  check(perMs > 50, 'au moins 50 pas par milliseconde');
}

// pour le lint : les constantes importées servent
void ITEM_PINT;
void TILE_PATH;

if (failures > 0) {
  console.log(`\n${failures} échec(s)`);
  process.exit(1);
}
console.log('\nBar-Man : simulation OK');
