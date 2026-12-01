/**
 * Vérification de la simulation de Slither Bar, sans navigateur ni base.
 * Branché dans `npm run lint`, à côté des autres check-*.
 *
 *   npx tsx scripts/check-slither.ts
 *
 * Contrôle :
 *   - une arène pleine (humains aux commandes au hasard + bots) tourne des
 *     milliers de pas sans NaN, sans serpent hors de l'arène, sans dépasser
 *     le plafond d'orbes, et garde ses orbes naturelles ;
 *   - un serpent mort se transforme en grappe d'orbes (masse rendue) ;
 *   - le boost accélère, brûle de la masse et lâche une traînée ;
 *   - l'instantané envoyé aux dalles est du JSON valide, découpé à la caméra ;
 *   - les bots s'effacent quand les tables arrivent ;
 *   - le coût d'un pas reste négligeable (budget : 50 ms par pas à 20 Hz) ;
 *   - les deux copies de slitherShared.ts (serveur / dalles) sont identiques.
 */

import { readFileSync } from 'node:fs';
import { Arena } from '../backend/src/games/slitherbar/arena';
import { ORB_TRAIL, SL } from '../backend/src/games/slitherbar/slitherShared';

let failures = 0;
function check(cond: boolean, label: string): void {
  if (!cond) {
    failures += 1;
    console.error(`  ECHEC : ${label}`);
  }
}

// --- arène pleine, commandes au hasard -------------------------------------
{
  const arena = new Arena('test', { maxPlayers: 16, bots: 6 });
  for (let i = 0; i < 10; i++) {
    const slot = arena.ensureHuman(`p${i}`, `Joueur ${i}`, `TABLE0${i}-1`, i % 8);
    slot.conns = 1;
    arena.requestSpawn(slot.id, i % 8);
  }
  check(arena.humans().length === 10, '10 humains assis');
  // 6 bots demandés, 10 humains : les bots se sont effacés
  check([...arena.slots.values()].filter((s) => s.bot).length === 0, 'les bots laissent la place aux tables');

  let deaths = 0;
  const t0 = performance.now();
  const TICKS = 6000;
  for (let t = 0; t < TICKS; t++) {
    for (const slot of arena.humans()) {
      if (!slot.snake) {
        arena.requestSpawn(slot.id, slot.skin);
        continue;
      }
      if (t % 10 === 0) arena.setInput(slot.id, Math.floor(Math.random() * SL.ANGLE_STEPS), Math.random() < 0.15);
    }
    deaths += arena.step().length;
    if (t % SL.SNAP_EVERY === 0) {
      const ranked = arena.ranking();
      const shared = arena.sharedSnapshot(ranked);
      const view = arena.viewSnapshot(arena.slots.get('p0') ?? null, ranked);
      if (t % 500 === 0) {
        try {
          const snap = JSON.parse(`{"t":"s",${shared},${view}}`);
          check(Array.isArray(snap.sn) && Array.isArray(snap.mm) && Array.isArray(snap.top), 'instantané complet');
          check(snap.top.length <= 5, 'top 5');
        } catch {
          check(false, 'instantané en JSON valide');
        }
      }
    }
    for (const s of arena.snakes) {
      if (!Number.isFinite(s.xs[0]) || !Number.isFinite(s.ys[0]) || !Number.isFinite(s.score)) {
        check(false, `pas de NaN (tick ${t})`);
        break;
      }
      if (Math.hypot(s.xs[0], s.ys[0]) > SL.WORLD_R + 30) check(false, `serpent hors de l'arène (tick ${t})`);
      if (s.n < SL.MIN_POINTS || s.n > SL.MAX_POINTS) check(false, `nombre de points borné (${s.n})`);
    }
  }
  const msPerTick = (performance.now() - t0) / TICKS;
  console.log(`  ${TICKS} pas, 10 serpents, ${deaths} morts, ${msPerTick.toFixed(3)} ms par pas (instantanés compris)`);
  check(deaths > 0, 'des serpents meurent (murs, corps)');
  check(msPerTick < 5, `pas de simulation léger (< 5 ms, mesuré ${msPerTick.toFixed(2)})`);
  const orbs = JSON.parse(`[${arena.allOrbs().join(',')}]`) as number[];
  check(orbs.length / 6 <= SL.MAX_ORBS, 'plafond des orbes respecté');
  check(orbs.length / 6 >= SL.NATURAL_ORBS * 0.9, 'les orbes naturelles se renouvellent');
}

// --- mort => grappe d'orbes, boost => traînée -------------------------------
{
  const arena = new Arena('test2', { maxPlayers: 4, bots: 0 });
  const slot = arena.ensureHuman('solo', 'Solo', 'TABLE01-1', 0);
  slot.conns = 1;
  arena.requestSpawn('solo', 3);
  check(slot.skin === 3, 'skin choisi à la renaissance');
  const snake = slot.snake!;
  snake.score = 200;
  for (let i = 0; i < 5; i++) arena.step();
  const before = arena.allOrbs().length / 6;
  // boost : plus rapide, la masse baisse, une traînée apparaît
  const x0 = snake.xs[0];
  const y0 = snake.ys[0];
  arena.setInput('solo', Math.round(((Math.atan2(-y0, -x0) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * SL.ANGLE_STEPS) % SL.ANGLE_STEPS, true);
  for (let i = 0; i < 20; i++) arena.step();
  const moved = Math.hypot(snake.xs[0] - x0, snake.ys[0] - y0);
  check(moved > SL.SPEED, `le boost accélère (${moved.toFixed(0)} u en 1 s)`);
  check(snake.score < 200, 'le boost brûle de la masse');
  const trail = arena.allOrbs().filter((_, i, a) => i % 6 === 3 && a[i] === ORB_TRAIL).length;
  check(trail > 0, 'le boost lâche une traînée d\'orbes');
  // mort contre le bord : grappe d'orbes
  snake.xs[0] = SL.WORLD_R + 10;
  snake.ys[0] = 0;
  const deaths = arena.step();
  check(deaths.length === 1 && deaths[0].slot === slot, 'mort contre le bord de l\'arène');
  check(slot.snake === null, 'plus de serpent après la mort');
  check(arena.allOrbs().length / 6 > before + 20, 'le corps devient une grappe d\'orbes');
  check(!arena.requestSpawn('solo', 0), 'pas de renaissance instantanée');
  for (let i = 0; i < 30; i++) arena.step();
  check(arena.requestSpawn('solo', 0), 'renaissance après le délai');
}

// --- miroir serveur / dalles ---------------------------------------------
{
  const strip = (path: string) =>
    readFileSync(new URL(path, import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => !line.includes('MIROIR EXACT de'))
      .join('\n');
  check(
    strip('../backend/src/games/slitherbar/slitherShared.ts') ===
      strip('../frontend/src/tables/games/slitherbar/sim/slitherShared.ts'),
    'slitherShared.ts identique côté serveur et côté dalles',
  );
}

if (failures > 0) {
  console.error(`check-slither : ${failures} échec(s)`);
  process.exit(1);
}
console.log('check-slither : OK');
