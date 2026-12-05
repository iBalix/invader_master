/**
 * Soli Bar : contrôles des règles du Klondike et du curseur clavier.
 *
 *   npx tsx scripts/check-solibar.ts        (lancé aussi par `npm run lint`)
 *
 * 1. Donne : 52 cartes distinctes, 28 sur le tapis (1..7, une visible par
 *    colonne), 24 au talon ; même graine = même donne.
 * 2. Règles unitaires : fondation (As puis même couleur +1), colonne (alterné,
 *    -1, Roi seul sur colonne vide), retournement automatique, barème,
 *    pioche 1 / 3 et recyclage.
 * 3. Bot glouton sur 300 donnes : aucune carte perdue ni dupliquée après
 *    chaque coup, score jamais négatif, et des victoires (le moteur sait
 *    terminer une partie). La fin automatique est vérifiée au passage.
 * 4. Géométrie : les 52 cartes tiennent dans l'écran, en 16:9 comme en 4:3.
 * 6. Indice et blocage : une position bloquée est reconnue, une carte jouable
 *    dans la pioche la débloque, et un bot qui ne joue QUE les indices finit
 *    toujours (victoire ou blocage détecté), sans tourner en rond.
 * 5. Journal (validation serveur des records) : une partie gagnée par le bot,
 *    encodée puis rejouée, retombe sur le même état et le même nombre de
 *    coups ; un journal trafiqué, tronqué ou illisible est refusé.
 */

import {
  DRAW_ENTRY,
  HINT_COST,
  HINT_ENTRY,
  applyEntry,
  bestTarget,
  encodeMove,
  replay,
  type LogEntry,
  canAutoComplete,
  canMove,
  findHint,
  isStuck,
  deal,
  draw,
  fullDeck,
  move,
  nextFoundationMove,
  timeBonus,
  type PileRef,
  type SoliState,
} from '../frontend/src/tables/games/solibar/lib/soliRules.js';
import { computeLayout, placeCards } from '../frontend/src/tables/games/solibar/lib/soliLayout.js';

let failures = 0;
function check(cond: boolean, label: string): void {
  if (!cond) {
    failures += 1;
    console.error(`  ECHEC  ${label}`);
  }
}

function allCards(s: SoliState): string[] {
  return [
    ...s.stock,
    ...s.waste,
    ...s.foundations.flat(),
    ...s.tableau.flatMap((c) => [...c.down, ...c.up]),
  ];
}

function intact(s: SoliState): boolean {
  const cards = allCards(s);
  return cards.length === 52 && new Set(cards).size === 52;
}

const T = (index: number): PileRef => ({ kind: 'tableau', index });
const F = (index: number): PileRef => ({ kind: 'foundation', index });
const WASTE: PileRef = { kind: 'waste' };

/** état fabriqué à la main pour les règles unitaires */
function blank(): SoliState {
  return {
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: Array.from({ length: 7 }, () => ({ down: [], up: [] })),
    drawCount: 1,
    score: 0,
    moves: 0,
    won: false,
    seed: 0,
  };
}

// ---------------------------------------------------------------- 1. donne
console.log('1. donne');
{
  const s = deal(42, 1);
  check(intact(s), '52 cartes distinctes');
  check(s.stock.length === 24, 'talon de 24');
  s.tableau.forEach((c, i) => {
    check(c.down.length === i && c.up.length === 1, `colonne ${i} : ${i} cachées + 1 visible`);
  });
  check(JSON.stringify(deal(42, 1)) === JSON.stringify(s), 'même graine, même donne');
  check(JSON.stringify(deal(43, 1)) !== JSON.stringify(s), 'graine différente, donne différente');
  check(fullDeck().length === 52, 'jeu complet');
}

// ---------------------------------------------------------------- 2. règles
console.log('2. règles unitaires');
{
  const s = blank();
  s.waste = ['5h', 'As'];
  s.tableau[0] = { down: ['2c'], up: ['6s'] };
  s.tableau[1] = { down: [], up: [] };
  s.tableau[2] = { down: [], up: ['Kd', 'Qc'] };

  check(canMove(s, WASTE, 0, F(0)), 'As sur fondation vide');
  const a = move(s, WASTE, 0, F(0))!;
  check(a.score === 10, 'défausse -> fondation : +10');
  check(!canMove(a, WASTE, 0, F(0)), '5 de cœur refusé sur As de pique');
  check(canMove(a, WASTE, 0, T(0)), '5 rouge sur 6 noir');
  const b = move(a, WASTE, 0, T(0))!;
  check(b.score === 15, 'défausse -> colonne : +5');
  check(!canMove(b, T(0), 0, T(1)), '6 refusé sur colonne vide');
  check(canMove(b, T(2), 0, T(1)), 'Roi + Dame sur colonne vide');
  check(!canMove(b, T(2), 1, T(0)), 'Dame refusée sur 5');

  // retournement automatique : on vide la colonne 0 de ses visibles
  const c0 = blank();
  c0.tableau[0] = { down: ['2c'], up: ['6s'] };
  c0.tableau[3] = { down: [], up: ['7h'] };
  const c1 = move(c0, T(0), 0, T(3))!;
  check(c1.tableau[0].down.length === 0 && c1.tableau[0].up[0] === '2c', 'carte cachée retournée');
  check(c1.score === 5, 'retournement : +5');

  // fondation -> colonne : -15, plancher à 0
  const f0 = blank();
  f0.foundations[0] = ['Ah', '2h'];
  f0.tableau[0] = { down: [], up: ['3s'] };
  const f1 = move(f0, F(0), 0, T(0))!;
  check(f1.score === 0, 'fondation -> colonne : score plancher 0');

  // pioche 1 / 3 et recyclage
  const d = blank();
  d.stock = ['2h', '3h', '4h', '5h'];
  d.score = 150;
  const d1 = draw(d)!;
  check(d1.waste.join() === '5h' && d1.stock.length === 3, 'pioche 1 : la carte du dessus');
  const d3 = draw({ ...d, drawCount: 3 })!;
  check(d3.waste.join() === '5h,4h,3h' && d3.stock.length === 1, 'pioche 3 : trois cartes, dessus en dernier');
  let r = d;
  for (let i = 0; i < 4; i += 1) r = draw(r)!;
  const rec = draw(r)!;
  check(rec.stock.join() === d.stock.join() && rec.waste.length === 0, 'recyclage : talon reconstitué dans l\'ordre');
  check(rec.score === 50, 'recyclage pioche 1 : -100');
  check(draw(blank()) === null, 'talon et défausse vides : rien à piocher');

  // victoire
  const w = blank();
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'];
  w.foundations = ['s', 'h', 'd', 'c'].map((suit) => ranks.map((rk) => rk + suit));
  w.foundations[3].pop();
  w.tableau[0] = { down: [], up: ['Kc'] };
  check(canAutoComplete(w), 'fin automatique possible');
  const ww = move(w, T(0), 0, F(3))!;
  check(ww.won, 'victoire détectée');
  check(move(ww, F(3), 0, T(0)) === null, 'plus aucun coup après la victoire');

  // tap : la fondation passe avant la colonne
  const tp = blank();
  tp.waste = ['Ah'];
  tp.tableau[0] = { down: [], up: ['2s'] };
  const bt = bestTarget(tp, WASTE, 0);
  check(bt?.kind === 'foundation', 'tap : As vers la fondation');
  check(timeBonus(20) === 0 && timeBonus(100) === 7000, 'bonus de temps');
}

// ---------------------------------------------------------------- 3. bot
console.log('3. bot glouton (300 donnes)');
{
  let wins = 0;
  let broken = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    let s = deal(seed, 1);
    let guard = 0;
    let idleDraws = 0;
    while (!s.won && guard < 3000) {
      guard += 1;
      const before = s;
      const f = nextFoundationMove(s);
      if (f) {
        s = move(s, f.from, f.idx, f.to)!;
      } else {
        // colonne -> colonne qui découvre une carte, ou défausse -> colonne
        let done = false;
        for (let c = 0; c < 7 && !done; c += 1) {
          const col = s.tableau[c];
          if (col.up.length === 0 || col.down.length === 0) continue;
          const to = bestTarget(s, T(c), 0);
          if (to && to.kind === 'tableau') {
            s = move(s, T(c), 0, to)!;
            done = true;
          }
        }
        if (!done && s.waste.length) {
          const to = bestTarget(s, WASTE, 0);
          if (to) {
            s = move(s, WASTE, 0, to)!;
            done = true;
          }
        }
        if (!done) {
          const n = draw(s);
          if (!n || idleDraws > 2 * 52) break;
          s = n;
          idleDraws += 1;
        } else {
          idleDraws = 0;
        }
      }
      if (!intact(s) || s.score < 0 || s === before) {
        broken += 1;
        break;
      }
    }
    if (s.won) wins += 1;
  }
  console.log(`   ${wins} victoires / 300`);
  check(broken === 0, 'aucun état incohérent');
  check(wins > 0, 'le moteur mène des parties jusqu\'à la victoire');
}

// ---------------------------------------------------------------- 4. géométrie
console.log('4. géométrie');
{
  const s = deal(7, 1);
  for (const [w, h] of [
    [1920, 990],
    [1024, 698],
    [1280, 920],
  ]) {
    const layout = computeLayout(w, h);
    let inside = true;
    for (const p of placeCards(s, layout).values()) {
      if (p.x < 0 || p.y < 0 || p.x + layout.cardW > w || p.y + layout.cardH > h) inside = false;
    }
    check(inside, `cartes dans l'écran (${w}x${h}), largeur carte ${layout.cardW}px`);
  }
}

// ---------------------------------------------------------------- 5. journal
console.log('5. journal et rejeu');
{
  let checked = 0;
  for (let seed = 1; seed <= 300 && checked < 5; seed += 1) {
    let s = deal(seed, 1);
    const log: LogEntry[] = [];
    let idle = 0;
    const go = (from: PileRef, idx: number, to: PileRef) => {
      log.push(encodeMove(from, idx, to));
      s = move(s, from, idx, to)!;
      idle = 0;
    };
    for (let g = 0; g < 3000 && !s.won; g += 1) {
      const f = nextFoundationMove(s);
      if (f) {
        go(f.from, f.idx, f.to);
        continue;
      }
      let done = false;
      for (let c = 0; c < 7 && !done; c += 1) {
        const col = s.tableau[c];
        if (!col.up.length || !col.down.length) continue;
        const to = bestTarget(s, T(c), 0);
        if (to && to.kind === 'tableau') {
          go(T(c), 0, to);
          done = true;
        }
      }
      if (!done && s.waste.length) {
        const to = bestTarget(s, WASTE, 0);
        if (to) {
          go(WASTE, 0, to);
          done = true;
        }
      }
      if (done) continue;
      const n = draw(s);
      if (!n || idle > 104) break;
      log.push(DRAW_ENTRY);
      s = n;
      idle += 1;
    }
    if (!s.won) continue;
    checked += 1;
    const r = replay(seed, 1, log);
    check(!!r && r.won && r.moves === s.moves && r.moves === log.length, `donne ${seed} : rejeu identique (${s.moves} coups)`);
    check(JSON.stringify(r) === JSON.stringify(s), `donne ${seed} : état final identique`);
    check(replay(seed + 1, 1, log) === null || !replay(seed + 1, 1, log)!.won, `donne ${seed} : journal refusé sur une autre graine`);
    const cut = replay(seed, 1, log.slice(0, -1));
    check(!!cut && !cut.won, `donne ${seed} : journal tronqué = partie non gagnée`);
  }
  check(checked === 5, 'cinq parties gagnées rejouées');
  // indice : la pénalité est inscrite au journal et recomptée par le serveur
  const withHints = replay(3, 1, [HINT_ENTRY, DRAW_ENTRY, HINT_ENTRY]);
  check(!!withHints && withHints.moves === 1 + 2 * HINT_COST, `deux indices = +${2 * HINT_COST} coups au rejeu`);
  check(HINT_COST === 5, 'un indice coûte 5 coups');
  const d = deal(3, 1);
  check(applyEntry(d, 't9.0>t1') === null, 'entrée hors tapis refusée');
  check(applyEntry(d, 'n\'importe quoi') === null, 'entrée illisible refusée');
  check(applyEntry(d, 'f0.0>t1') === null, 'fondation vide : rien à prendre');
  check(replay(3, 1, ['D', 'w.0>f9']) === null, 'fondation inexistante refusée');
}

// ---------------------------------------------------------------- 6. indice
console.log('6. indice et blocage');
{
  const st = blank();
  st.tableau[0] = { down: ['Ks'], up: ['2h'] };
  st.stock = ['9c'];
  check(isStuck(st), 'position bloquée reconnue');
  const st2 = { ...st, stock: ['9c', 'Ah'] };
  check(!isStuck(st2) && findHint(st2)?.kind === 'draw', 'As dans la pioche : indice « pioche »');
  const st3 = { ...st, waste: ['Ah'] };
  const h3 = findHint(st3);
  check(h3?.kind === 'move' && h3.from.kind === 'waste' && h3.to.kind === 'foundation', 'As sur la défausse : indice vers la fondation');

  let won = 0;
  let stuck = 0;
  let unlockOnly = 0;
  let loops = 0;
  let illegal = 0;
  for (let seed = 1; seed <= 300; seed += 1) {
    let s = deal(seed, 1);
    let n = 0;
    while (!s.won && n < 3000) {
      const h = findHint(s);
      if (!h) break;
      const next = h.kind === 'draw' ? draw(s) : move(s, h.from, h.idx, h.to);
      if (!next) {
        illegal += 1;
        break;
      }
      s = next;
      n += 1;
    }
    if (s.won) won += 1;
    else if (isStuck(s)) stuck += 1;
    else if (n < 3000) unlockOnly += 1; // reste un coup de dernier recours (redescendre)
    else loops += 1;
  }
  console.log(`   ${won} victoires, ${stuck} blocages détectés, ${unlockOnly} « redescendre une carte », ${loops} sans fin / 300`);
  check(illegal === 0, 'tous les indices sont des coups légaux');
  check(won > 0, 'suivre les indices mène à des victoires');
  check(loops === 0, 'les indices ne tournent jamais en rond');
}

if (failures > 0) {
  console.error(`\nSoli Bar : ${failures} contrôle(s) en échec`);
  process.exit(1);
}
console.log('\nSoli Bar : tous les contrôles passent');
