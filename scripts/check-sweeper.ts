/**
 * Vérification du moteur de Shooter Sweeper (démineur), sans navigateur.
 * Branché dans `npm run lint`, à côté des autres check-*.
 *
 *   npx tsx scripts/check-sweeper.ts
 *
 * Contrôle, sur des milliers de parties tirées au hasard (graine fixe) :
 *   - le nombre exact de shots, et les compteurs de voisinage ;
 *   - le premier coup jamais sur un shot ni à côté (donc cascade garantie) ;
 *   - la cascade n'ouvre jamais de shot ;
 *   - un joueur « parfait » qui ouvre toutes les cases sûres gagne ;
 *   - drapeaux, accord et défaite.
 */

import {
  FLAG,
  HIDDEN,
  OPEN,
  createBoard,
  neighbors,
  reveal,
  toggleFlag,
  chord,
  type Board,
} from '../frontend/src/tables/games/shootersweeper/lib/sweeperEngine.js';
import { LEVELS, LEVEL_ORDER } from '../frontend/src/tables/games/shootersweeper/lib/levels.js';

const SEED = 20261129;
const GAMES_PER_LEVEL = 2000;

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
    console.error(`[check-sweeper] ECHEC : ${msg}`);
    process.exit(1);
  }
}

const NB = new Int32Array(8);

function checkInvariants(b: Board, label: string): void {
  let mines = 0;
  let opened = 0;
  let flags = 0;
  for (let i = 0; i < b.cell.length; i += 1) {
    mines += b.mine[i];
    if (b.cell[i] === OPEN) {
      opened += 1;
      assert(b.mine[i] === 0 || b.status === 'lost', `${label} : case ouverte sur un shot`);
    }
    if (b.cell[i] === FLAG) flags += 1;
    let around = 0;
    const k = neighbors(b, i, NB);
    for (let j = 0; j < k; j += 1) around += b.mine[NB[j]];
    assert(b.adj[i] === around, `${label} : compteur de voisinage faux en ${i}`);
  }
  assert(mines === b.mines, `${label} : ${mines} shots au lieu de ${b.mines}`);
  assert(opened === b.opened, `${label} : compteur opened désynchronisé`);
  assert(flags === b.flags, `${label} : compteur flags désynchronisé`);
}

const rand = mulberry32(SEED);
const start = Date.now();

for (const id of LEVEL_ORDER) {
  const level = LEVELS[id];
  let cascades = 0;
  for (let g = 0; g < GAMES_PER_LEVEL; g += 1) {
    const first = Math.floor(rand() * level.cols * level.rows);
    let b = createBoard(level.cols, level.rows, level.mines);
    b = reveal(b, first, rand);
    const label = `${id}#${g}`;

    // premier coup sûr, voisines sûres, donc case à 0 et cascade
    assert(b.placed && b.status !== 'lost', `${label} : premier coup perdant`);
    assert(b.mine[first] === 0 && b.adj[first] === 0, `${label} : premier coup pas sur une case vide`);
    const k = neighbors(b, first, NB);
    for (let j = 0; j < k; j += 1) assert(b.cell[NB[j]] === OPEN, `${label} : voisine du premier coup fermée`);
    if (b.opened > 1) cascades += 1;
    checkInvariants(b, label);

    // drapeau : pose, retrait, pas sur une case ouverte
    const hidden = b.cell.findIndex((c) => c === HIDDEN);
    if (hidden >= 0) {
      const f = toggleFlag(b, hidden);
      assert(f.cell[hidden] === FLAG && f.flags === b.flags + 1, `${label} : pose du drapeau`);
      assert(reveal(f, hidden) === f, `${label} : creuser un drapeau doit être sans effet`);
      const u = toggleFlag(f, hidden);
      assert(u.cell[hidden] === HIDDEN && u.flags === b.flags, `${label} : retrait du drapeau`);
    }
    assert(toggleFlag(b, first) === b, `${label} : drapeau sur case ouverte accepté`);

    if (g % 2 === 0) {
      // joueur parfait : ouvre toutes les cases sûres, gagne
      for (let i = 0; i < b.cell.length && b.status === 'playing'; i += 1) {
        if (!b.mine[i] && b.cell[i] === HIDDEN) b = reveal(b, i, rand);
      }
      assert(b.status === 'won', `${label} : toutes les cases sûres ouvertes mais pas gagné`);
      assert(b.flags === b.mines, `${label} : shots non marqués à la victoire`);
      assert(reveal(b, 0) === b, `${label} : coup accepté après la victoire`);
    } else {
      // défaite : ouvrir un shot
      const mine = b.mine.findIndex((m) => m === 1);
      const lost = reveal(b, mine, rand);
      assert(lost.status === 'lost' && lost.exploded === mine, `${label} : shot ouvert sans défaite`);
    }
  }
  assert(cascades === GAMES_PER_LEVEL, `${id} : premier coup sans cascade`);
}

// accord : un 1 avec son drapeau bien placé ouvre ses voisines ; mal placé, perd
{
  const r = mulberry32(7);
  let done = false;
  for (let attempt = 0; attempt < 500 && !done; attempt += 1) {
    let b = createBoard(9, 9, 10);
    b = reveal(b, 40, r);
    for (let i = 0; i < b.cell.length && !done; i += 1) {
      if (b.cell[i] !== OPEN || b.adj[i] !== 1) continue;
      const k = neighbors(b, i, NB);
      const around = Array.from(NB.slice(0, k));
      const mine = around.find((n) => b.mine[n] === 1);
      const hiddenSafe = around.filter((n) => b.cell[n] === HIDDEN && !b.mine[n]);
      const wrong = hiddenSafe[0];
      if (mine === undefined || wrong === undefined || b.cell[mine] !== HIDDEN) continue;
      assert(chord(b, i) === b, 'accord sans drapeau accepté');
      const good = chord(toggleFlag(b, mine), i);
      assert(good.status !== 'lost', 'accord correct perdant');
      for (const n of hiddenSafe) assert(good.cell[n] === OPEN, 'accord correct sans ouverture');
      const bad = chord(toggleFlag(b, wrong), i);
      assert(bad.status === 'lost', 'accord avec drapeau faux non perdant');
      done = true;
    }
  }
  assert(done, 'aucune position d\'accord trouvée');
}

console.log(`[check-sweeper] OK : ${checks} vérifications, ${GAMES_PER_LEVEL * LEVEL_ORDER.length} parties en ${Date.now() - start} ms (graine ${SEED})`);
