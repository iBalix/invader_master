/**
 * Bar-Man : contrôles de la simulation (frontend/src/tables/games/barman/sim).
 *
 *   npx tsx scripts/barman-sim-check.ts
 *
 * 1. Labyrinthe : toutes les cases praticables sont reliées, aucune impasse,
 *    AUCUN « pont » (couloir dont la coupure isolerait une zone : un recoin à
 *    une seule entrée, donc un cul-de-sac même sans case en bout de ligne),
 *    aucun pilier isolé, symétrie gauche/droite, verres et pintes.
 * 3 bis. Règles : poursuite (un Bar-Man immobile est attrapé), pintes au hasard
 *    (une par quart), frayeur et barème, et réapparition d'une pinte bue
 *    seulement quand tous les verres de son quart sont bus.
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
  EV,
  SCORE,
  DX,
  DY,
  createSim,
  moverX,
  quarterOf,
  moverY,
  spiritPos,
  stepSim,
  type Dir,
  type SimState,
} from '../frontend/src/tables/games/barman/sim/barmanSim.js';
import {
  ITEM_BONUS,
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
  check(pints === 0, `aucune pinte fixe dans le tracé (${pints})`);
  check(glasses > 200, `verres : ${glasses}`);
  check(MAZE.itemCount === glasses + pints, 'compte des objets');
}

// ------------------------------------------------------------------ bots

/**
 * Direction du plus court chemin vers l'objet OBLIGATOIRE le plus proche (BFS).
 * Les verres bonus du cercle d'une pinte sont ignorés : facultatifs, ils
 * entourent le bot à égale distance et ce bot simpliste y piétinait (il
 * changeait d'avis à chaque image), ce qui faussait la mesure de l'équilibre.
 */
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
    if (i !== start && s.items[i] !== ITEM_NONE && s.items[i] !== ITEM_BONUS) return first[i] as Dir;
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

// ------------------------------------------------------------------ 3 bis. règles

console.log('3 bis. Poursuite, pintes, Spiritueux effrayés');
{
  // Spiritueux plus lents que les Bar-Men : un Spiritueux seul, en ligne droite
  {
    const t = createSim([{ slot: 0, role: 'barman' }], 3);
    const bm = t.barmen[0];
    bm.invulnUntil = 1e9;
    while (t.spirits.some((sp) => sp.mode !== 'active') && t.frame < 60 * 20) stepSim(t, [0, 0, 0, 0]);
    const sp = t.spirits[0];
    const before = { x: moverX(sp.m), y: moverY(sp.m), f: t.frame };
    let walked = 0;
    let px = before.x;
    let py = before.y;
    for (let k = 0; k < 120; k += 1) {
      stepSim(t, [0, 0, 0, 0]);
      const nx = moverX(sp.m);
      const ny = moverY(sp.m);
      const step = Math.abs(nx - px) + Math.abs(ny - py);
      if (step < 1.5) walked += step; // un passage par le tunnel ne compte pas
      px = nx;
      py = ny;
    }
    const perSec = walked / 2;
    check(perSec < 7.6 * 0.85, `Spiritueux plus lents que Bar-Man : ${perSec.toFixed(1)} cases/s contre 7,6`);
  }

  // un Bar-Man immobile doit être attrapé : les Spiritueux ne tournent pas en rond
  let caught = 0;
  let worst = 0;
  for (let seed = 1; seed <= 6; seed += 1) {
    const s = createSim([{ slot: 0, role: 'barman' }], seed);
    // pintes retirées : on mesure la poursuite seule
    for (let i = 0; i < s.items.length; i += 1) if (s.items[i] === ITEM_PINT) s.items[i] = ITEM_GLASS;
    const wants: Dir[] = [0, 0, 0, 0];
    let frames = 0;
    while (s.frame < 60 * 40 && !(s.events & EV.DEATH)) {
      stepSim(s, wants);
      frames += 1;
    }
    if (s.events & EV.DEATH) {
      caught += 1;
      worst = Math.max(worst, frames);
    }
  }
  check(caught === 6, `Bar-Man immobile attrapé à chaque fois (${caught}/6, au pire en ${(worst / 60).toFixed(1)} s)`);
  check(worst < 60 * 25, 'attrapé en moins de 25 s');

  // pintes : 4, au hasard, hors zone de départ, différentes d'une partie à l'autre
  const where = (seed: number) => {
    const s = createSim([{ slot: 0, role: 'barman' }], seed);
    return [...s.items.keys()].filter((i) => s.items[i] === ITEM_PINT);
  };
  const a = where(11);
  const b = where(12);
  check(a.length === 4 && b.length === 4, `4 pintes par niveau (${a.length}, ${b.length})`);
  check(a.join() !== b.join(), 'pintes à des places différentes selon la partie');
  const quarters = new Set(a.map((i) => `${(i % MAZE_W) < MAZE_W / 2 ? 'g' : 'd'}${Math.floor(i / MAZE_W) < MAZE_H / 2 ? 'h' : 'b'}`));
  check(quarters.size === 4, 'une pinte par quart du labyrinthe');

  // une pinte bue : Spiritueux effrayés, 400 pts le premier, réapparition quand son quart est vidé
  const s = createSim([{ slot: 0, role: 'barman' }], 5);
  const bm = s.barmen[0];
  const idle: Dir[] = [0, 0, 0, 0];
  // Bar-Man intouchable le temps que les Spiritueux sortent de la cave
  bm.invulnUntil = 1e9;
  while (s.spirits.some((sp) => sp.mode !== 'active') && s.frame < 60 * 20) stepSim(s, idle);
  // on pose une pinte sur une case voisine libre et il y va
  let dir: Dir = 0;
  for (let d = 1; d <= 4 && !dir; d += 1) if (openForPlayer(bm.m.tx + DX[d], bm.m.ty + DY[d])) dir = d as Dir;
  const target = (bm.m.ty + DY[dir]) * MAZE_W + wrapX(bm.m.tx + DX[dir]);
  s.items[target] = ITEM_PINT;
  const pintsBefore = [...s.items].filter((v) => v === ITEM_PINT).length;
  let drank = false;
  for (let k = 0; k < 40 && !drank; k += 1) {
    stepSim(s, [dir, 0, 0, 0]);
    drank = (s.events & EV.PINT) !== 0;
  }
  // cercle de verres autour de la pinte bue (rayon 3, couloirs seulement)
  {
    const cx = target % MAZE_W;
    const cy = Math.floor(target / MAZE_W);
    let ring = 0;
    let filled = 0;
    for (let y = 0; y < MAZE_H; y += 1) {
      for (let x = 0; x < MAZE_W; x += 1) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < 2.5 || d > 3.5 || !openForPlayer(x, y)) continue;
        ring += 1;
        if (s.items[y * MAZE_W + x] !== ITEM_NONE) filled += 1;
      }
    }
    check(drank && ring > 0 && filled === ring, `pinte bue : cercle de verres autour d'elle (${filled}/${ring} cases)`);
  }
  const outside = s.spirits.filter((sp) => sp.mode === 'active');

  check(drank && outside.length > 0 && outside.every((sp) => sp.frightened), `pinte bue : les ${outside.length} Spiritueux dehors deviennent effrayés`);
  // on amène un Spiritueux effrayé sur le Bar-Man
  bm.invulnUntil = 0;
  const victim = outside.find((sp) => sp.mode === 'active' && sp.frightened) ?? outside[0];
  bm.combo = 0; // premier Spiritueux de cette pinte
  victim.m = { tx: bm.m.tx, ty: bm.m.ty, dir: 0, t: 0 };
  const before = bm.score;
  stepSim(s, idle);
  check(bm.score - before === 400 && SCORE.SPIRIT === 400, `premier Spiritueux mangé : +${bm.score - before} pts`);
  check(victim.mode === 'eyes', 'le Spiritueux mangé rentre à la cave (yeux seuls)');
  // pas de réapparition toute seule : 20 s plus tard, toujours une pinte de moins
  bm.invulnUntil = 1e9;
  for (let k = 0; k < 20 * 60; k += 1) stepSim(s, idle);
  const pintsLater = [...s.items].filter((v) => v === ITEM_PINT).length;
  check(pintsLater === pintsBefore - 1, `la pinte bue ne revient pas toute seule (${pintsBefore} avant, ${pintsLater} 20 s après)`);

  // ... mais revient dans son quart quand tous les verres du quart sont bus
  const q = quarterOf(target);
  for (let i = 0; i < s.items.length; i += 1) {
    // le scénario a ajouté une pinte à la main : on vide aussi celle d'origine du quart
    if (quarterOf(i) === q && s.items[i] !== ITEM_NONE) {
      s.items[i] = ITEM_NONE;
      s.remaining -= 1;
    }
  }
  // un dernier verre sur une case voisine du Bar-Man, dans ce même quart
  let lastDir: Dir = 0;
  let last = -1;
  for (let d = 1; d <= 4 && lastDir === 0; d += 1) {
    const x = wrapX(bm.m.tx + DX[d]);
    const y = bm.m.ty + DY[d];
    if (openForPlayer(x, y) && quarterOf(y * MAZE_W + x) === q && s.items[y * MAZE_W + x] === ITEM_NONE) {
      lastDir = d as Dir;
      last = y * MAZE_W + x;
    }
  }
  if (last >= 0) {
    s.items[last] = ITEM_GLASS;
    s.remaining += 1;
  }
  let back = false;
  for (let k = 0; k < 40 && !back && last >= 0; k += 1) {
    stepSim(s, [lastDir, 0, 0, 0]);
    back = (s.events & EV.PINT_BACK) !== 0;
  }
  const inQuarter = [...s.items.keys()].filter((i) => s.items[i] === ITEM_PINT && quarterOf(i) === q).length;
  check(last >= 0 && back && inQuarter === 1, 'quart vidé de ses verres : la pinte y réapparaît');
  check(s.pintQuarters[q].refilled, 'une seule réapparition par quart et par niveau');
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
void TILE_PATH;

if (failures > 0) {
  console.log(`\n${failures} échec(s)`);
  process.exit(1);
}
console.log('\nBar-Man : simulation OK');
