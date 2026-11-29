/**
 * Vérification du moteur de Snake & Shots, sans navigateur.
 * Branché dans `npm run lint`, à côté des autres check-*.
 *
 *   npx tsx scripts/check-snake.ts
 *
 * Contrôle :
 *   - la file des directions (2 coups max, pas de demi-tour, pas de doublon,
 *     double appui rapide « haut puis gauche » sans se mordre) ;
 *   - murs mortels (Comptoir) / traversée des bords (Sans fond) ;
 *   - suivre sa propre queue est permis, se mordre ne l'est pas ;
 *   - verre (+10, grandit, accélère), citron (+30, raccourcit, plancher de
 *     3 anneaux, disparaît à temps), shot (+50, happy hour ×2 puis fin) ;
 *   - sur des milliers de parties au hasard (graine fixe) : occupation
 *     cohérente avec le corps, consommables jamais sur le serpent ni
 *     superposés, verre toujours présent, cadence bornée ;
 *   - zéro allocation : les tableaux du moteur restent les mêmes objets.
 */

import {
  COLS,
  DEAD,
  DOWN,
  EV_DIE,
  EV_EXPIRE,
  EV_GLASS,
  EV_HAPPY_END,
  EV_LEMON,
  EV_SHOT,
  GLASS,
  ITEM_KINDS,
  LEFT,
  LEMON,
  PLAYING,
  READY,
  RIGHT,
  ROWS,
  RULES,
  SHOT,
  UP,
  createGame,
  logEntry,
  replay,
  headCell,
  queueDir,
  resetGame,
  segment,
  start,
  step,
  stepInterval,
  type Dir,
  type SnakeGame,
} from '../frontend/src/tables/games/snakeshots/lib/snakeEngine.js';

const SEED = 20261129;
const RANDOM_GAMES = 1000;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let checks = 0;
function assert(cond: boolean, msg: string): void {
  checks += 1;
  if (!cond) {
    console.error(`[check-snake] ECHEC : ${msg}`);
    process.exit(1);
  }
}

const cellOf = (g: SnakeGame, x: number, y: number) => y * g.cols + x;
const xy = (g: SnakeGame, c: number) => [c % g.cols, Math.floor(c / g.cols)] as const;

/** place un consommable à la main (tests dirigés) */
function put(g: SnakeGame, kind: number, cell: number, ttl = 99_999): void {
  g.itemCell[kind] = cell;
  g.itemTtl[kind] = ttl;
}

function clearItems(g: SnakeGame): void {
  g.itemCell.fill(-1);
}

function checkInvariants(g: SnakeGame, label: string): void {
  let occ = 0;
  for (let c = 0; c < g.size; c += 1) occ += g.occ[c];
  assert(occ === g.length, `${label} : occupation ${occ} != longueur ${g.length}`);
  const seen = new Set<number>();
  for (let k = 0; k < g.length; k += 1) {
    const c = segment(g, k);
    assert(g.occ[c] === 1, `${label} : segment ${k} hors occupation`);
    assert(!seen.has(c), `${label} : segment en double`);
    seen.add(c);
    if (k > 0) {
      const [ax, ay] = xy(g, segment(g, k - 1));
      const [bx, by] = xy(g, c);
      const dx = Math.abs(ax - bx);
      const dy = Math.abs(ay - by);
      const adjacent = dx + dy === 1 || (g.wrap && ((dx === g.cols - 1 && dy === 0) || (dy === g.rows - 1 && dx === 0)));
      assert(adjacent, `${label} : segments ${k - 1}/${k} non voisins`);
    }
  }
  assert(g.length >= RULES.minLength, `${label} : serpent trop court`);
  for (let k = 0; k < ITEM_KINDS; k += 1) {
    const c = g.itemCell[k];
    if (c < 0) continue;
    assert(c < g.size, `${label} : consommable hors grille`);
    assert(g.occ[c] === 0 || (g.status === DEAD), `${label} : consommable ${k} sous le serpent`);
    for (let j = k + 1; j < ITEM_KINDS; j += 1) assert(g.itemCell[j] !== c, `${label} : consommables superposés`);
  }
  if (g.status !== DEAD) assert(g.itemCell[GLASS] >= 0, `${label} : plus de verre sur la grille`);
  const ms = stepInterval(g);
  assert(ms >= RULES.minStepMs && ms <= RULES.baseStepMs, `${label} : cadence hors bornes (${ms})`);
}

// ----------------------------------------------------------------- départ
{
  const g = createGame(false, 1);
  assert(g.cols === COLS && g.rows === ROWS, 'grille par défaut');
  assert(g.status === READY && g.length === RULES.startLength && g.dir === RIGHT, 'état initial');
  checkInvariants(g, 'initial');
  assert(step(g) === 0 && g.status === READY, 'aucun pas avant le départ');
  assert(!queueDir(g, LEFT) && g.status === READY, 'demi-tour refusé au départ, partie non lancée');
  assert(!queueDir(g, RIGHT) && g.status === PLAYING, 'appui dans le sens de la marche : départ');
}

// ----------------------------------------------------------------- file des directions
{
  const g = createGame(false, 2);
  start(g);
  assert(queueDir(g, UP), 'haut accepté');
  assert(!queueDir(g, UP), 'doublon refusé');
  assert(!queueDir(g, DOWN), 'contre-sens du coup prévu refusé');
  assert(queueDir(g, LEFT), 'second coup accepté');
  assert(!queueDir(g, DOWN), 'file pleine (2 coups max)');
  assert(g.qLen === 2, 'deux coups en file');

  // double appui rapide haut+gauche en marchant à droite : pas de morsure
  clearItems(g);
  const h0 = headCell(g);
  const [x0, y0] = xy(g, h0);
  step(g);
  assert(g.dir === UP && headCell(g) === cellOf(g, x0, y0 - 1), 'premier coup consommé : haut');
  step(g);
  assert(g.dir === LEFT && headCell(g) === cellOf(g, x0 - 1, y0 - 1), 'second coup consommé : gauche');
  assert(g.status === PLAYING, 'double appui sans se mordre');

  // sans la file, gauche direct en marchant à droite serait un demi-tour
  const g2 = createGame(false, 3);
  start(g2);
  assert(!queueDir(g2, LEFT), 'demi-tour direct refusé');
}

// ----------------------------------------------------------------- murs
{
  const g = createGame(false, 4);
  start(g);
  clearItems(g);
  let guard = 0;
  while (g.status === PLAYING && guard < 100) {
    step(g);
    guard += 1;
  }
  assert(g.status === DEAD && (g.events & EV_DIE) !== 0, 'Comptoir : le mur tue');
  assert(g.crashCell === -1, 'Comptoir : choc contre le mur');
  const [hx] = xy(g, headCell(g));
  assert(hx === g.cols - 1, 'tête restée sur la dernière colonne');
  assert(!queueDir(g, UP), 'aucune commande après la fin');

  const w = createGame(true, 5);
  start(w);
  clearItems(w);
  put(w, GLASS, cellOf(w, 0, 0));
  for (let i = 0; i < w.cols * 3; i += 1) step(w);
  assert(w.status === PLAYING, 'Sans fond : on traverse les bords');
  checkInvariants(w, 'Sans fond horizontal');
  queueDir(w, UP);
  for (let i = 0; i < w.rows * 2; i += 1) step(w);
  assert(w.status === PLAYING, 'Sans fond : traversée verticale');
}

// ----------------------------------------------------------------- queue et morsure
{
  // carré de 4 : la tête suit la queue au millimètre, c'est permis
  const g = createGame(false, 6);
  start(g);
  clearItems(g);
  queueDir(g, DOWN);
  step(g);
  queueDir(g, LEFT);
  step(g);
  queueDir(g, UP);
  step(g);
  for (let lap = 0; lap < 3; lap += 1) {
    queueDir(g, RIGHT);
    step(g);
    queueDir(g, DOWN);
    step(g);
    queueDir(g, LEFT);
    step(g);
    queueDir(g, UP);
    step(g);
  }
  assert(g.status === PLAYING, 'suivre sa queue est permis');

  // même carré avec un anneau de plus : morsure
  const b = createGame(false, 7);
  start(b);
  clearItems(b);
  b.grow = 1;
  step(b);
  queueDir(b, DOWN);
  step(b);
  queueDir(b, LEFT);
  step(b);
  queueDir(b, UP);
  step(b);
  assert(b.status === DEAD && b.crashCell >= 0, 'se mordre tue');
}

// ----------------------------------------------------------------- verre, citron, shot
{
  const g = createGame(false, 8);
  start(g);
  clearItems(g);
  const [hx, hy] = xy(g, headCell(g));
  const before = stepInterval(g);
  put(g, GLASS, cellOf(g, hx + 1, hy));
  const ev = step(g);
  assert((ev & EV_GLASS) !== 0 && g.score === RULES.glassPoints && g.glasses === 1, 'verre : +10');
  assert(g.itemCell[GLASS] >= 0 && g.itemCell[GLASS] !== headCell(g), 'un nouveau verre apparaît ailleurs');
  assert(stepInterval(g) === before - RULES.accelPerGlass, 'verre : accélération');
  const len = g.length;
  g.itemCell[GLASS] = cellOf(g, 0, 0);
  step(g);
  assert(g.length === len + 1, 'verre : un anneau de plus');

  // citron : -2 anneaux, +30
  g.length >= 5 || (g.grow = 5 - g.length);
  for (let i = 0; i < 4; i += 1) step(g);
  const [lx, ly] = xy(g, headCell(g));
  const l0 = g.length;
  const s0 = g.score;
  put(g, LEMON, cellOf(g, lx + 1, ly), 3000);
  const evL = step(g);
  assert((evL & EV_LEMON) !== 0 && g.score === s0 + RULES.lemonPoints, 'citron : +30');
  assert(g.length === Math.max(RULES.minLength, l0 - RULES.lemonShrink), 'citron : raccourcit');
  checkInvariants(g, 'après citron');

  // plancher : un serpent de 3 ne descend pas plus bas
  const m = createGame(true, 9);
  start(m);
  clearItems(m);
  for (let i = 0; i < 3; i += 1) {
    const [x, y] = xy(m, headCell(m));
    put(m, LEMON, cellOf(m, (x + 1) % m.cols, y));
    step(m);
  }
  assert(m.length === RULES.minLength, 'citron : plancher de 3 anneaux');

  // citron qui expire
  const e = createGame(true, 10);
  start(e);
  clearItems(e);
  put(e, LEMON, cellOf(e, 0, 0), RULES.lemonTtlMs);
  let expired = false;
  for (let i = 0; i < 200 && !expired; i += 1) expired = (step(e) & EV_EXPIRE) !== 0;
  assert(expired && e.itemCell[LEMON] === -1, 'citron : disparaît à la fin de sa durée');

  // shot : +50, happy hour ×2, puis fin
  const s = createGame(true, 11);
  start(s);
  clearItems(s);
  const [sx, sy] = xy(s, headCell(s));
  put(s, SHOT, cellOf(s, sx + 1, sy), 3000);
  const evS = step(s);
  assert((evS & EV_SHOT) !== 0 && s.score === RULES.shotPoints && s.happyMs === RULES.happyMs, 'shot : +50 et happy hour');
  const [gx, gy] = xy(s, headCell(s));
  put(s, GLASS, cellOf(s, (gx + 1) % s.cols, gy));
  step(s);
  assert(s.score === RULES.shotPoints + RULES.glassPoints * RULES.happyMultiplier, 'happy hour : verre ×2');
  let ended = false;
  for (let i = 0; i < 400 && !ended; i += 1) ended = (step(s) & EV_HAPPY_END) !== 0;
  assert(ended && s.happyMs === 0, 'happy hour : se termine');
}

// ----------------------------------------------------------------- parties au hasard
{
  const rng = mulberry32(SEED);
  const dirs: Dir[] = [UP, RIGHT, DOWN, LEFT];
  let steps = 0;
  let glasses = 0;
  let lemons = 0;
  let shots = 0;
  let maxLen = 0;
  let replays = 0;
  for (let n = 0; n < RANDOM_GAMES; n += 1) {
    const g = createGame(n % 2 === 1, Math.floor(rng() * 4294967296));
    const refs = [g.body, g.occ, g.queue, g.itemCell, g.itemTtl];
    for (let round = 0; round < 2; round += 1) {
      const log: number[] = [];
      const play = (d: Dir) => {
        const entry = logEntry(g, d);
        if (queueDir(g, d)) log.push(entry);
      };
      start(g);
      let guard = 0;
      while (g.status === PLAYING && guard < 4000) {
        // joueur glouton un peu distrait : vise le verre, évite les murs et son corps
        if (rng() < 0.85) {
          const [hx, hy] = xy(g, headCell(g));
          const [tx, ty] = xy(g, g.itemCell[GLASS]);
          let best: Dir | null = null;
          let bestD = Infinity;
          for (const d of dirs) {
            if (d === ((g.dir + 2) & 3)) continue;
            let nx = hx + [0, 1, 0, -1][d];
            let ny = hy + [-1, 0, 1, 0][d];
            if (g.wrap) {
              nx = (nx + g.cols) % g.cols;
              ny = (ny + g.rows) % g.rows;
            } else if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows) continue;
            if (g.occ[cellOf(g, nx, ny)] && cellOf(g, nx, ny) !== segment(g, 0)) continue;
            const dist = Math.abs(nx - tx) + Math.abs(ny - ty);
            if (dist < bestD) {
              bestD = dist;
              best = d;
            }
          }
          if (best !== null && best !== g.dir) play(best);
        } else {
          play(dirs[Math.floor(rng() * 4)]);
        }
        const ev = step(g);
        steps += 1;
        guard += 1;
        if (ev & EV_GLASS) glasses += 1;
        if (ev & EV_LEMON) lemons += 1;
        if (ev & EV_SHOT) shots += 1;
        if (g.length > maxLen) maxLen = g.length;
        checkInvariants(g, `partie ${n}, pas ${guard}`);
      }
      if (g.status === DEAD) {
        // le serveur rejoue la partie à partir de la graine et du journal
        const r = replay(g.wrap, g.seed, log);
        assert(r !== null, `partie ${n} : rejeu refusé`);
        assert(
          r!.score === g.score && r!.steps === g.steps && r!.length === g.length && r!.glasses === g.glasses,
          `partie ${n} : le rejeu ne retrouve pas le même score`,
        );
        replays += 1;
        if (log.length > 0 && n % 10 === 0) {
          // journal trafiqué : le serveur refuse ce qui sort des règles
          assert(replay(g.wrap, g.seed, [...log, (g.steps + 5) * 4]) === null, 'virage après la fin refusé');
          assert(replay(g.wrap, g.seed, [log[0] + 4 * 1_000_000]) === null || log.length === 0, 'virage hors partie refusé');
          if (log.length >= 2) assert(replay(g.wrap, g.seed, [log[1], log[0]].concat(log.slice(2))) === null || log[0] === log[1], 'journal dans le désordre refusé');
        }
      }
      resetGame(g, Math.floor(rng() * 4294967296));
      checkInvariants(g, `partie ${n} remise à zéro`);
      assert(g.status === READY && g.score === 0 && g.length === RULES.startLength, 'remise à zéro complète');
    }
    const same = [g.body, g.occ, g.queue, g.itemCell, g.itemTtl].every((a, i) => a === refs[i]);
    assert(same, 'zéro allocation : mêmes tableaux après deux parties');
  }
  assert(glasses > RANDOM_GAMES && lemons > 0 && shots > 0, 'les parties au hasard ont bien tout mangé');
  assert(replays > RANDOM_GAMES, 'rejeux effectués');

  // même graine = même partie ; graine différente = verres ailleurs
  const a = createGame(false, 42);
  const b = createGame(false, 42);
  const c = createGame(false, 43);
  assert(a.itemCell[GLASS] === b.itemCell[GLASS], 'même graine, même premier verre');
  let differs = false;
  for (let s2 = 44; s2 < 60 && !differs; s2 += 1) differs = createGame(false, s2).itemCell[GLASS] !== c.itemCell[GLASS];
  assert(differs, 'des graines différentes placent les verres ailleurs');
  assert(replay(false, 1, [-1]) === null && replay(false, 1, [1.5]) === null, 'entrées mal formées refusées');
  console.log(
    `[check-snake] OK : ${checks} vérifications, ${RANDOM_GAMES} parties x2 au hasard ` +
      `(${steps} pas, ${glasses} verres, ${lemons} citrons, ${shots} shots, serpent max ${maxLen}, ${replays} rejeux serveur identiques)`,
  );
}
