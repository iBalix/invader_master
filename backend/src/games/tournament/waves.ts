/**
 * Salves (Mario Kart, Smash Bros) : réducteurs purs, à côté des rondes
 * suisses. Les échecs n'entrent pas ici.
 *
 * Une salve découpe les actifs en groupes (4 max en MK, 2 en Smash). Si tout
 * le monde ne joue pas en même temps, les groupes au-delà de `parallel`
 * restent en file et passent dès qu'une place se libère. Le barrage et le
 * tableau n'ajoutent pas de points de poule.
 *
 * Smash : deux consoles, chacune avec SA file (cf. SmashStation). A = Projo,
 * manettes sans fil seulement ; B = Salon, filaires et sans fil. Un match
 * dont un joueur a choisi la manette filaire passe donc toujours sur B, et
 * les matchs sans fil équilibrent les deux files.
 *
 * Nombre impair : le joueur sans match est celui qui a été le moins souvent
 * mis de côté (puis celui qui a le plus joué), au hasard à égalité. Jamais
 * « le dernier de la liste » : il finissait dernier sans avoir joué et
 * ressortait à chaque salve.
 *
 * Points de poule : chaque joueur marque ses points de la salve (0 à 30 en
 * MK, 0 à 3 en Smash, cf. poolMaxOf) et le classement en fait la somme. Le
 * barrage et le tableau se saisissent toujours en places (ordre d'arrivée,
 * vainqueur et 3-x en Smash).
 */

import { shuffle } from './swiss.js';
import {
  FEED_MAX,
  httpErr,
  poolMaxOf,
  type BracketMatch,
  type BracketRound,
  type ScoreClaim,
  type BracketSeeding,
  type BracketState,
  type SmashStation,
  type TournamentConfig,
  type TournamentState,
  type WaveGroup,
  type WaveGrouping,
  type WaveKind,
  type WaveRound,
  type StandingRow,
  controllerOf,
} from './types.js';

export interface WaveCtx {
  cfg: TournamentConfig;
  now: number;
  rng: () => number;
}

function iso(ctx: WaveCtx): string {
  return new Date(ctx.now).toISOString();
}

function pushFeed(state: TournamentState, ctx: WaveCtx, text: string): void {
  state.feedSeq += 1;
  state.feed.push({ seq: state.feedSeq, kind: 'round', text, at: iso(ctx) });
  if (state.feed.length > FEED_MAX) state.feed.splice(0, state.feed.length - FEED_MAX);
}

function activeIds(state: TournamentState): string[] {
  return Object.entries(state.roster)
    .filter(([, r]) => r.status === 'active')
    .sort((a, b) => a[1].seq - b[1].seq)
    .map(([id]) => id);
}

function pseudo(state: TournamentState, id: string): string {
  return state.roster[id]?.pseudo ?? '?';
}

/**
 * Découpe n joueurs.
 * MK (max 4) : on privilégie les groupes de 4, et s'il reste du monde on
 * casse des groupes de 4 pour faire des 3. Un seul groupe de 2, et seulement
 * si on ne peut pas l'éviter (5 joueurs). Jamais de joueur tout seul.
 * Smash (max 2) : des paires. L'éventuel joueur impair est rendu à l'appelant
 * (il ne forme pas un groupe).
 */
export function partitionSizes(n: number, maxSize: number): number[] {
  if (n < 2) return [];
  if (maxSize <= 2) return Array.from({ length: Math.floor(n / 2) }, () => 2);
  if (n <= 4) return [n];
  let fours = Math.floor(n / 4);
  const rem = n % 4;
  if (rem === 0) return Array.from({ length: fours }, () => 4);
  if (rem === 3) return [...Array.from({ length: fours }, () => 4), 3];
  if (rem === 2) {
    if (fours >= 1) {
      fours -= 1;
      return [...Array.from({ length: fours }, () => 4), 3, 3];
    }
    return [2];
  }
  if (fours >= 2) {
    fours -= 2;
    return [...Array.from({ length: fours }, () => 4), 3, 3, 3];
  }
  return [3, 2];
}

/** ordre de la salve : classement (égalités mélangées) ou tirage au sort */
export function orderPlayers(state: TournamentState, ids: string[], mode: WaveGrouping, rng: () => number): string[] {
  if (mode === 'random') return shuffle(ids, rng);
  const rank = new Map(state.standings.map((s) => [s.playerId, s.rank]));
  const seq = new Map(Object.entries(state.roster).map(([id, r]) => [id, r.seq]));
  const band = (id: string): string => {
    const s = state.standings.find((r) => r.playerId === id);
    return s ? `${s.points}:${s.wins}` : 'z';
  };
  const sorted = [...ids].sort(
    (a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999) || (seq.get(a) ?? 0) - (seq.get(b) ?? 0),
  );
  const out: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    const key = band(sorted[i]);
    let j = i + 1;
    while (j < sorted.length && band(sorted[j]) === key) j += 1;
    out.push(...shuffle(sorted.slice(i, j), rng));
    i = j;
  }
  return out;
}

function chunk(order: string[], sizes: number[]): string[][] {
  const groups: string[][] = [];
  let i = 0;
  for (const size of sizes) {
    groups.push(order.slice(i, i + size));
    i += size;
  }
  return groups;
}

/**
 * ANCIEN barème par places (4/3/2/1 en MK, 1 point la victoire en Smash).
 * Ne sert plus qu'aux groupes saisis en places avant le passage aux points.
 */
export function pointsForPlaces(places: string[], cfg: TournamentConfig): Record<string, number> {
  const out: Record<string, number> = {};
  if (cfg.game === 'smash') {
    places.forEach((id, i) => {
      out[id] = i === 0 ? cfg.poolWinPoints : 0;
    });
    return out;
  }
  places.forEach((id, i) => {
    out[id] = cfg.placementPoints[i] ?? 0;
  });
  return out;
}

/** saisie d'un groupe : des points en poule, des places en barrage */
export interface GroupInput {
  places?: string[] | null;
  /** { playerId: points }, tel que reçu (validé par cleanScores) */
  scores?: unknown;
}

/**
 * Points d'un groupe de poule : un entier de 0 à `max` pour CHAQUE joueur du
 * groupe, et personne d'autre. Rendus propres (nombres), sinon 400.
 */
export function cleanScores(playerIds: string[], raw: unknown, max: number): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw httpErr('error_tournament_bad_result', 400);
  const src = raw as Record<string, unknown>;
  const keys = Object.keys(src);
  if (keys.length !== playerIds.length || keys.some((id) => !playerIds.includes(id))) {
    throw httpErr('error_tournament_bad_result', 400);
  }
  const out: Record<string, number> = {};
  for (const id of playerIds) {
    const value = src[id];
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > max) {
      throw httpErr('error_tournament_bad_points', 400);
    }
    out[id] = n;
  }
  return out;
}

/** classement du groupe d'après les points. À égalité, l'ordre du groupe. */
export function placesFromScores(playerIds: string[], scores: Record<string, number>): string[] {
  return [...playerIds].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || playerIds.indexOf(a) - playerIds.indexOf(b));
}

function makeGroup(
  waveNumber: number,
  board: number,
  playerIds: string[],
  counts: boolean,
  prefix: string,
  station: SmashStation | null = null,
  slot: number | null = null,
): WaveGroup {
  return {
    id: `${prefix}${waveNumber}g${board}`,
    wave: waveNumber,
    board,
    playerIds,
    status: 'queued',
    places: null,
    scores: null,
    points: {},
    counts,
    scoredAt: null,
    claims: [],
    ...(station ? { station, slot } : {}),
  };
}

/**
 * Qui ne joue pas cette salve (nombre impair en Smash) : le moins souvent mis
 * de côté jusqu'ici, puis celui qui a joué le plus de matchs de poule. À
 * égalité, au hasard. Un retardataire ou un joueur déjà mis de côté passe
 * donc après les autres. `skip` : salve à ne pas compter (recomposition).
 */
export function pickSitOuts(
  state: TournamentState,
  ids: string[],
  count: number,
  rng: () => number,
  skip: WaveRound | null = null,
): string[] {
  if (count <= 0) return [];
  const sat = new Map<string, number>();
  const played = new Map<string, number>();
  for (const w of state.waves ?? []) {
    if (w.kind !== 'pool' || w === skip) continue;
    for (const id of w.sitOuts) sat.set(id, (sat.get(id) ?? 0) + 1);
    for (const g of w.groups) {
      if (!g.places) continue;
      for (const id of g.playerIds) played.set(id, (played.get(id) ?? 0) + 1);
    }
  }
  // le tri est stable : le mélange préalable départage les égalités
  return shuffle(ids, rng)
    .sort((a, b) => (sat.get(a) ?? 0) - (sat.get(b) ?? 0) || (played.get(b) ?? 0) - (played.get(a) ?? 0))
    .slice(0, count);
}

/** consoles Smash en service : les deux, ou le Salon seul (accepte toutes les manettes) */
export function smashStations(cfg: Pick<TournamentConfig, 'game' | 'parallelSlots'>): SmashStation[] {
  if (cfg.game !== 'smash') return [];
  return cfg.parallelSlots >= 2 ? ['A', 'B'] : ['B'];
}

/**
 * Smash : console de chaque match.
 * - un match avec au moins une manette filaire va sur B (Salon) ;
 * - `repair` (poule) : tant que B a plus d'un match d'avance sur A, deux
 *   matchs mixtes voisins dans l'ordre s'échangent leurs joueurs pour mettre
 *   les filaires ensemble (B perd un match, A en gagne un) ;
 * - puis des matchs tout sans fil passent sur B si A est la plus chargée.
 * L'ordre des matchs ne change pas : c'est l'ordre de passage de chaque file.
 */
export function assignStations(
  groups: string[][],
  isWired: (id: string) => boolean,
  stations: SmashStation[],
  repair: boolean,
): Array<{ playerIds: string[]; station: SmashStation }> {
  const list = groups.map((g) => [...g]);
  if (stations.length < 2) return list.map((playerIds) => ({ playerIds, station: stations[0] ?? 'B' }));
  const wired = (g: string[]): boolean => g.some(isWired);
  if (repair) {
    for (;;) {
      const onB = list.filter(wired).length;
      if (onB - (list.length - onB) <= 1) break;
      const mixed = list
        .map((g, i) => i)
        .filter((i) => list[i].length === 2 && list[i].filter(isWired).length === 1);
      if (mixed.length < 2) break;
      let best: [number, number] = [mixed[0], mixed[1]];
      for (let k = 1; k < mixed.length - 1; k += 1) {
        if (mixed[k + 1] - mixed[k] < best[1] - best[0]) best = [mixed[k], mixed[k + 1]];
      }
      const [i, j] = best;
      const wi = list[i].find(isWired) as string;
      const xi = list[i].find((id) => !isWired(id)) as string;
      const wj = list[j].find(isWired) as string;
      const xj = list[j].find((id) => !isWired(id)) as string;
      list[i] = [wi, wj];
      list[j] = [xi, xj];
    }
  }
  const station: SmashStation[] = list.map((g) => (wired(g) ? 'B' : 'A'));
  let onA = station.filter((s) => s === 'A').length;
  let onB = station.length - onA;
  for (let i = station.length - 1; i >= 0 && onA - onB > 1; i -= 1) {
    if (station[i] !== 'A') continue;
    station[i] = 'B';
    onA -= 1;
    onB += 1;
  }
  return list.map((playerIds, i) => ({ playerIds, station: station[i] }));
}

/**
 * Groupes d'une salve à partir de leurs joueurs : consoles et rangs dans
 * chaque file en Smash, rien de plus en Mario Kart. `firstBoard` et
 * `slotsTaken` : la suite d'une salve recomposée.
 */
function layoutGroups(
  state: TournamentState,
  ctx: WaveCtx,
  playerGroups: string[][],
  opts: { wave: number; prefix: string; counts: boolean; repair: boolean; firstBoard?: number; slotsTaken?: Partial<Record<SmashStation, number>> },
): WaveGroup[] {
  const firstBoard = opts.firstBoard ?? 1;
  const stations = smashStations(ctx.cfg);
  if (stations.length === 0) {
    return playerGroups.map((ids, i) => makeGroup(opts.wave, firstBoard + i, ids, opts.counts, opts.prefix));
  }
  const isWired = (id: string): boolean => controllerOf(state.roster[id]) === 'wired';
  const placed = assignStations(playerGroups, isWired, stations, opts.repair);
  const next: Record<SmashStation, number> = { A: opts.slotsTaken?.A ?? 0, B: opts.slotsTaken?.B ?? 0 };
  return placed.map((p, i) => {
    next[p.station] += 1;
    return makeGroup(opts.wave, firstBoard + i, p.playerIds, opts.counts, opts.prefix, p.station, next[p.station]);
  });
}

/** les `parallel` premiers groupes ouverts jouent, le reste attend */
export function armQueue(wave: WaveRound): void {
  if (wave.groups.some((g) => g.station)) {
    armStations(wave);
    return;
  }
  const parallel = Math.max(1, wave.parallel);
  let playing = wave.groups.filter((g) => !g.places && g.status === 'playing').length;
  for (const g of wave.groups) {
    if (g.places) {
      g.status = 'done';
      continue;
    }
    if (g.status === 'playing') continue;
    if (playing < parallel) {
      g.status = 'playing';
      playing += 1;
    } else {
      g.status = 'queued';
    }
  }
}

/** Smash : un match à la fois par console, chacune dans l'ordre de sa file */
function armStations(wave: WaveRound): void {
  const busy = new Set<string>();
  for (const g of wave.groups) {
    if (!g.places && g.status === 'playing') busy.add(g.station ?? '-');
  }
  const queue = [...wave.groups].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0) || a.board - b.board);
  for (const g of queue) {
    if (g.places) {
      g.status = 'done';
      continue;
    }
    if (g.status === 'playing') continue;
    const key = g.station ?? '-';
    if (busy.has(key)) {
      g.status = 'queued';
    } else {
      g.status = 'playing';
      busy.add(key);
    }
  }
}

function openWave(state: TournamentState): WaveRound | null {
  if (state.phase !== 'wave' && state.phase !== 'barrage') return null;
  const wave = state.waves[state.waves.length - 1];
  if (!wave || wave.finishedAt) return null;
  return wave;
}

function assertPlaces(playerIds: string[], places: string[]): void {
  if (places.length !== playerIds.length || new Set(places).size !== places.length) {
    throw httpErr('error_tournament_bad_result', 400);
  }
  const a = [...places].sort();
  const b = [...playerIds].sort();
  if (a.some((id, i) => id !== b[i])) throw httpErr('error_tournament_bad_result', 400);
}

function buildWave(
  state: TournamentState,
  ctx: WaveCtx,
  kind: WaveKind,
  number: number,
  ids: string[],
  grouping: WaveGrouping,
  counts: boolean,
): WaveRound {
  const sizes = partitionSizes(ids.length, ctx.cfg.groupSize);
  const used = sizes.reduce((sum, n) => sum + n, 0);
  const sitOuts = pickSitOuts(state, ids, ids.length - used, ctx.rng);
  const order = orderPlayers(state, ids.filter((id) => !sitOuts.includes(id)), grouping, ctx.rng);
  const prefix = kind === 'barrage' ? 'b' : 'w';
  const groups = layoutGroups(state, ctx, chunk(order, sizes), { wave: number, prefix, counts, repair: true });
  const stations = smashStations(ctx.cfg);
  const wave: WaveRound = {
    number,
    kind,
    startedAt: iso(ctx),
    finishedAt: null,
    grouping,
    parallel: stations.length > 0 ? stations.length : ctx.cfg.parallelSlots,
    sitOuts,
    groups,
  };
  armQueue(wave);
  return wave;
}

export function startPoolWave(state: TournamentState, ctx: WaveCtx, grouping?: WaveGrouping): WaveRound {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: pas un tournoi en salves', 400);
  if (state.phase !== 'registration' && state.phase !== 'wave_done') {
    throw httpErr('error_tournament_round_in_progress', 409);
  }
  if (state.bracket) throw httpErr('error_tournament_round_in_progress', 409);
  const ids = activeIds(state);
  if (ids.length < 2) throw httpErr('error_tournament_not_enough_players', 409);
  const mode = grouping === 'random' || grouping === 'swiss' ? grouping : ctx.cfg.grouping;
  const number = state.waves.filter((w) => w.kind === 'pool').length + 1;
  const wave = buildWave(state, ctx, 'pool', number, ids, mode, true);
  state.waves.push(wave);
  state.phase = 'wave';
  state.waitingForPlayers = false;
  state.pin = null;
  const file = wave.groups.filter((g) => g.status === 'queued').length;
  pushFeed(
    state,
    ctx,
    file > 0 ? `Salve ${number} : ${wave.groups.length} groupes, ${file} en file` : `Salve ${number} : ${wave.groups.length} groupes`,
  );
  return wave;
}

/**
 * Ce que vaut une saisie pour CE groupe : en poule les points (et les places
 * qui s'en déduisent), en barrage l'ordre d'arrivée.
 */
function readGroupInput(
  group: WaveGroup,
  ctx: WaveCtx,
  input: GroupInput,
): { places: string[]; scores: Record<string, number> | null } {
  if (group.counts) {
    const scores = cleanScores(group.playerIds, input.scores, poolMaxOf(ctx.cfg));
    return { places: placesFromScores(group.playerIds, scores), scores };
  }
  const places = Array.isArray(input.places) ? input.places.map((id) => String(id)) : [];
  assertPlaces(group.playerIds, places);
  return { places, scores: null };
}

export function scoreGroup(state: TournamentState, ctx: WaveCtx, groupId: string, input: GroupInput): void {
  const wave = openWave(state);
  if (!wave) throw httpErr('error_tournament_no_round', 409);
  const group = wave.groups.find((g) => g.id === groupId);
  if (!group) throw httpErr('error_tournament_unknown_match', 404);
  if (group.playerIds.length < 2) throw httpErr('error_tournament_bad_result', 400);
  const { places, scores } = readGroupInput(group, ctx, input);
  group.places = places;
  group.scores = scores;
  group.scoredAt = iso(ctx);
  group.points = group.counts && scores ? { ...scores } : {};
  group.status = 'done';
  group.claims = [];
  armQueue(wave);
  const names = scores
    ? places.map((id) => `${pseudo(state, id)} ${scores[id]}`).join(', ')
    : places.map((id) => pseudo(state, id)).join(', ');
  if (wave.groups.every((g) => g.places)) {
    wave.finishedAt = iso(ctx);
    state.phase = 'wave_done';
    pushFeed(state, ctx, wave.kind === 'barrage' ? `Barrage terminé (${names})` : `Salve ${wave.number} terminée`);
  } else {
    pushFeed(state, ctx, `Résultat : ${names}`);
  }
}

/**
 * Recompose les groupes pas encore scorés (un départ en cours de salve).
 * Les groupes déjà saisis ne bougent pas. Les inscrits arrivés après le
 * tirage attendent la salve suivante : on ne pioche que dans la salve en cours.
 */
export function recomposeWave(state: TournamentState, ctx: WaveCtx, grouping?: WaveGrouping): void {
  const wave = openWave(state);
  if (!wave) throw httpErr('error_tournament_no_round', 409);
  const mode = grouping === 'random' || grouping === 'swiss' ? grouping : wave.grouping;
  const pool: string[] = [];
  for (const g of wave.groups) {
    if (g.places) continue;
    for (const id of g.playerIds) {
      if (state.roster[id]?.status === 'active') pool.push(id);
    }
  }
  for (const id of wave.sitOuts) {
    if (state.roster[id]?.status === 'active') pool.push(id);
  }
  const ids = [...new Set(pool)];
  if (ids.length < 2) throw httpErr('error_tournament_not_enough_players', 409);
  const sizes = partitionSizes(ids.length, ctx.cfg.groupSize);
  const used = sizes.reduce((sum, n) => sum + n, 0);
  // qui attendait déjà continue d'attendre ; on ne tire que s'il en manque
  const sitCount = wave.kind === 'pool' ? ids.length - used : 0;
  const kept = wave.sitOuts.filter((id) => ids.includes(id)).slice(0, sitCount);
  const sitOuts = [
    ...kept,
    ...pickSitOuts(state, ids.filter((id) => !kept.includes(id)), sitCount - kept.length, ctx.rng, wave),
  ];
  const rest = ids.filter((id) => !sitOuts.includes(id));
  const order = orderPlayers(state, rest, mode, ctx.rng);
  const done = wave.groups.filter((g) => g.places);
  const prefix = wave.kind === 'barrage' ? 'b' : 'w';
  const slotsTaken: Partial<Record<SmashStation, number>> = {};
  for (const g of done) {
    if (g.station) slotsTaken[g.station] = Math.max(slotsTaken[g.station] ?? 0, g.slot ?? 0);
  }
  const fresh = layoutGroups(state, ctx, chunk(order, sizes), {
    wave: wave.number,
    prefix,
    counts: wave.kind === 'pool',
    repair: true,
    firstBoard: Math.max(0, ...wave.groups.map((g) => g.board)) + 1,
    slotsTaken,
  });
  wave.groups = [...done, ...fresh];
  // barrage recomposé à effectif impair : le dernier attend
  wave.sitOuts = [...sitOuts, ...order.slice(used)];
  wave.grouping = mode;
  armQueue(wave);
  pushFeed(state, ctx, 'Groupes recomposés');
}

/**
 * Points de la salve pour un joueur qui ne l'a pas jouée (nombre impair),
 * saisis par le GM, de 0 au maximum de poule. `points` null : on les retire.
 * Possible sur n'importe quelle salve de poule tant que la phase finale n'a
 * pas commencé (on peut corriger après coup).
 */
export function setSitOutPoints(
  state: TournamentState,
  ctx: WaveCtx,
  waveNumber: number,
  playerId: string,
  points: number | null,
): void {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: pas un tournoi en salves', 400);
  if (state.bracket || state.phase === 'bracket' || state.phase === 'final') throw httpErr('error_tournament_bracket_started', 409);
  const wave = state.waves.find((w) => w.kind === 'pool' && w.number === waveNumber);
  if (!wave || !wave.sitOuts.includes(playerId)) throw httpErr('error_tournament_not_sitting_out', 404);
  const next = { ...(wave.sitOutPoints ?? {}) };
  if (points === null) {
    delete next[playerId];
  } else {
    if (!Number.isInteger(points) || points < 0 || points > poolMaxOf(ctx.cfg)) throw httpErr('error_tournament_bad_points', 400);
    next[playerId] = points;
  }
  wave.sitOutPoints = next;
  pushFeed(
    state,
    ctx,
    points === null ? `${pseudo(state, playerId)} : points de la salve ${waveNumber} retirés` : `${pseudo(state, playerId)} reçoit ${points} pt${points > 1 ? 's' : ''} (salve ${waveNumber}, sans match)`,
  );
}

/** un départ retire le joueur des groupes pas encore scorés. Le GM recompose ensuite. */
export function detachLeaver(state: TournamentState, playerId: string): void {
  const wave = openWave(state);
  if (!wave) return;
  wave.sitOuts = wave.sitOuts.filter((id) => id !== playerId);
  for (const g of wave.groups) {
    if (g.places) continue;
    g.playerIds = g.playerIds.filter((id) => id !== playerId);
  }
}

/** on peut encore supprimer un joueur tant que la phase finale n'a pas commencé */
export function canPurgeWavePlayer(state: TournamentState): boolean {
  return !state.bracket && state.phase !== 'bracket' && state.phase !== 'final';
}

/**
 * Supprime un joueur du tournoi en salves (départ du joueur ou bouton
 * « Supprimer » du GM) : il disparaît du roster, du classement et de tous les
 * groupes, y compris ceux déjà joués. Les points des autres ne bougent pas.
 * Un groupe pas encore joué qui tombe à moins de 2 joueurs se recompose (GM).
 */
export function purgeWavePlayer(state: TournamentState, playerId: string): void {
  for (const wave of state.waves ?? []) {
    wave.sitOuts = wave.sitOuts.filter((id) => id !== playerId);
    if (wave.sitOutPoints) delete wave.sitOutPoints[playerId];
    for (const g of wave.groups) {
      const had = g.playerIds.includes(playerId);
      g.playerIds = g.playerIds.filter((id) => id !== playerId);
      // propositions d'un groupe à jouer : elles citaient le joueur, à refaire
      if (had && !g.places) g.claims = [];
      if (g.places) g.places = g.places.filter((id) => id !== playerId);
      if (g.scores) delete g.scores[playerId];
      delete g.points[playerId];
      g.claims = (g.claims ?? []).filter((c) => c.playerId !== playerId);
    }
  }
  delete state.roster[playerId];
  delete state.adjustments[playerId];
}

export function startBarrage(state: TournamentState, ctx: WaveCtx, rawGroups: string[][]): WaveRound {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: pas un tournoi en salves', 400);
  if (state.phase !== 'wave_done') throw httpErr('error_tournament_round_in_progress', 409);
  if (!Array.isArray(rawGroups) || rawGroups.length === 0) throw httpErr('error_tournament_bad_result', 400);
  const seen = new Set<string>();
  const groups = rawGroups.map((ids) => {
    if (!Array.isArray(ids)) throw httpErr('error_tournament_bad_result', 400);
    const clean = [...new Set(ids.map((id) => String(id)))];
    // Smash : un duel, ou une mêlée jusqu'à 4 (5 ex aequo : 3 + 2) ; Mario Kart : 2 à 4
    if (clean.length < 2 || clean.length > 4) throw httpErr('error_tournament_bad_result', 400);
    for (const id of clean) {
      if (seen.has(id)) throw httpErr('error_tournament_player_busy', 409);
      seen.add(id);
      if (state.roster[id]?.status !== 'active') throw httpErr('error_unknown_player', 404);
    }
    return clean;
  });
  const number = state.waves.filter((w) => w.kind === 'barrage').length + 1;
  const wave: WaveRound = {
    number,
    kind: 'barrage',
    startedAt: iso(ctx),
    finishedAt: null,
    grouping: 'swiss',
    parallel: smashStations(ctx.cfg).length || ctx.cfg.parallelSlots,
    sitOuts: [],
    groups: layoutGroups(state, ctx, groups, { wave: number, prefix: 'b', counts: false, repair: false }),
  };
  armQueue(wave);
  state.waves.push(wave);
  state.phase = 'barrage';
  state.pin = null;
  pushFeed(state, ctx, `Barrage : ${wave.groups.length} match${wave.groups.length > 1 ? 's' : ''}`);
  return wave;
}

/** combien entrent dans le tableau : 8, sinon 4, sinon 2 (Smash seul) */
export function qualifyCount(game: TournamentConfig['game'], n: number): number {
  if (n >= 8) return 8;
  if (n >= 4) return 4;
  if (game === 'smash' && n >= 2) return 2;
  return 0;
}

/**
 * Le dernier barrage terminé réordonne ses joueurs entre eux (le 1er du
 * match passe devant le 2e) sans changer la place du reste du classement.
 */
export function seededOrder(state: TournamentState): string[] {
  const fromStandings = state.standings.filter((s) => s.status === 'active').map((s) => s.playerId);
  let order = fromStandings.length > 0 ? fromStandings : activeIds(state);
  const last = [...state.waves].reverse().find((w) => w.kind === 'barrage' && w.finishedAt);
  if (!last) return order;
  const place = new Map<string, number>();
  for (const g of last.groups) {
    (g.places ?? []).forEach((id, i) => place.set(id, i));
  }
  if (place.size === 0) return order;
  const slots = order.filter((id) => place.has(id));
  const resorted = [...slots].sort(
    (a, b) => (place.get(a) ?? 9) - (place.get(b) ?? 9) || order.indexOf(a) - order.indexOf(b),
  );
  let k = 0;
  order = order.map((id) => {
    if (!place.has(id)) return id;
    const next = resorted[k];
    k += 1;
    return next;
  });
  return order;
}

function matchShell(id: string, round: BracketRound, board: number, label: string, playerIds: string[]): BracketMatch {
  return {
    id,
    round,
    board,
    label,
    playerIds,
    status: playerIds.length >= 2 ? 'pending' : 'waiting',
    places: null,
    loserGames: null,
    scoredAt: null,
    claims: [],
  };
}

/** premier tour de tableau. `seeds` est déjà limité et, si besoin, mélangé. */
export function planBracket(game: TournamentConfig['game'], seeds: string[], seeding: BracketSeeding): BracketMatch[] {
  const n = seeds.length;
  if (game === 'mariokart') {
    if (n >= 8) {
      const semiA = seeding === 'random' ? seeds.slice(0, 4) : [seeds[0], seeds[2], seeds[5], seeds[7]];
      const semiB = seeding === 'random' ? seeds.slice(4, 8) : [seeds[1], seeds[3], seeds[4], seeds[6]];
      return [
        matchShell('bk-s1', 'semi', 1, 'Demi-finale A', semiA),
        matchShell('bk-s2', 'semi', 2, 'Demi-finale B', semiB),
        matchShell('bk-f', 'final', 1, 'Finale', []),
      ];
    }
    return [matchShell('bk-f', 'final', 1, 'Finale', seeds.slice(0, 4))];
  }
  if (n >= 8) {
    const pairs: Array<[number, number]> =
      seeding === 'random'
        ? [
            [0, 1],
            [2, 3],
            [4, 5],
            [6, 7],
          ]
        : [
            [0, 7],
            [1, 6],
            [2, 5],
            [3, 4],
          ];
    const labels = seeding === 'random' ? ['Quart 1', 'Quart 2', 'Quart 3', 'Quart 4'] : ['1er contre 8e', '2e contre 7e', '3e contre 6e', '4e contre 5e'];
    return [
      ...pairs.map((pair, i) => matchShell(`bk-q${i + 1}`, 'qf', i + 1, labels[i], [seeds[pair[0]], seeds[pair[1]]])),
      matchShell('bk-sf1', 'sf', 1, 'Demi-finale', []),
      matchShell('bk-sf2', 'sf', 2, 'Demi-finale', []),
      matchShell('bk-f', 'final', 1, 'Finale', []),
    ];
  }
  if (n >= 4) {
    const a = seeding === 'random' ? [seeds[0], seeds[1]] : [seeds[0], seeds[3]];
    const b = seeding === 'random' ? [seeds[2], seeds[3]] : [seeds[1], seeds[2]];
    return [
      matchShell('bk-sf1', 'sf', 1, 'Demi-finale', a),
      matchShell('bk-sf2', 'sf', 2, 'Demi-finale', b),
      matchShell('bk-f', 'final', 1, 'Finale', []),
    ];
  }
  return [matchShell('bk-f', 'final', 1, 'Finale', seeds.slice(0, 2))];
}

export function startBracket(state: TournamentState, ctx: WaveCtx, seeding: BracketSeeding): BracketState {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: pas un tournoi en salves', 400);
  if (state.phase !== 'wave_done') throw httpErr('error_tournament_round_in_progress', 409);
  if (state.bracket) throw httpErr('error_tournament_round_in_progress', 409);
  const ordered = seededOrder(state);
  const n = qualifyCount(ctx.cfg.game, ordered.length);
  if (n < 2) throw httpErr('error_tournament_not_enough_players', 409);
  let seeds = ordered.slice(0, n);
  if (seeding === 'random') seeds = shuffle(seeds, ctx.rng);
  const bracket: BracketState = {
    seeding,
    startedAt: iso(ctx),
    seeds,
    matches: planBracket(ctx.cfg.game, seeds, seeding),
  };
  state.bracket = bracket;
  state.phase = 'bracket';
  state.pin = null;
  pushFeed(state, ctx, seeding === 'random' ? 'Phase finale : tirage au sort' : 'Phase finale : têtes de série');
  return bracket;
}

function winnerOf(matches: BracketMatch[], round: BracketRound, board: number): string | null {
  return matches.find((m) => m.round === round && m.board === board)?.places?.[0] ?? null;
}

function advanceBracket(bracket: BracketState): void {
  const { matches } = bracket;
  const qf = matches.filter((m) => m.round === 'qf');
  if (qf.length > 0 && qf.every((m) => m.places)) {
    const sf1 = matches.find((m) => m.round === 'sf' && m.board === 1);
    const sf2 = matches.find((m) => m.round === 'sf' && m.board === 2);
    const w = (board: number) => winnerOf(matches, 'qf', board);
    if (sf1 && sf1.status === 'waiting' && w(1) && w(4)) {
      sf1.playerIds = [w(1) as string, w(4) as string];
      sf1.status = 'pending';
    }
    if (sf2 && sf2.status === 'waiting' && w(2) && w(3)) {
      sf2.playerIds = [w(2) as string, w(3) as string];
      sf2.status = 'pending';
    }
  }
  const final = matches.find((m) => m.round === 'final');
  if (!final || final.status !== 'waiting') return;
  const sf = matches.filter((m) => m.round === 'sf');
  if (sf.length === 2 && sf.every((m) => m.places)) {
    const a = winnerOf(matches, 'sf', 1);
    const b = winnerOf(matches, 'sf', 2);
    if (a && b) {
      final.playerIds = [a, b];
      final.status = 'pending';
    }
    return;
  }
  const semis = matches.filter((m) => m.round === 'semi');
  if (semis.length === 2 && semis.every((m) => m.places && m.places.length >= 2)) {
    const a = semis.find((m) => m.board === 1)?.places;
    const b = semis.find((m) => m.board === 2)?.places;
    if (a && b) {
      final.playerIds = [a[0], b[0], a[1], b[1]];
      final.status = 'pending';
    }
  }
}

/** true si le tableau vient de désigner son vainqueur (phase finale des écrans) */
export function scoreBracket(
  state: TournamentState,
  ctx: WaveCtx,
  matchId: string,
  places: string[],
  loserGames: number | null,
): boolean {
  if (state.phase !== 'bracket' || !state.bracket) throw httpErr('error_tournament_no_round', 409);
  const match = state.bracket.matches.find((m) => m.id === matchId);
  if (!match || match.status === 'waiting' || match.playerIds.length < 2) {
    throw httpErr('error_tournament_unknown_match', 404);
  }
  assertPlaces(match.playerIds, places);
  if (ctx.cfg.game === 'smash') {
    if (loserGames !== 0 && loserGames !== 1 && loserGames !== 2) throw httpErr('error_tournament_bad_result', 400);
    match.loserGames = loserGames;
  } else {
    match.loserGames = null;
  }
  match.places = [...places];
  match.status = 'done';
  match.scoredAt = iso(ctx);
  match.claims = [];
  advanceBracket(state.bracket);
  const final = state.bracket.matches.find((m) => m.round === 'final');
  if (final?.places) {
    state.bracketWinnerId = final.places[0] ?? null;
    state.phase = 'final';
    state.finishedAt = iso(ctx);
    state.pin = null;
    pushFeed(state, ctx, `${pseudo(state, final.places[0])} remporte le tournoi !`);
    return true;
  }
  pushFeed(state, ctx, `${pseudo(state, places[0])} passe au tour suivant`);
  return false;
}

function claimSignature(claim: Pick<ScoreClaim, 'places' | 'loserGames' | 'scores'>): string {
  const scores = claim.scores
    ? Object.keys(claim.scores)
        .sort()
        .map((id) => `${id}=${claim.scores?.[id]}`)
        .join(',')
    : '';
  return `${claim.loserGames ?? ''}:${claim.places.join(',')}:${scores}`;
}

/** deux propositions différentes : le GM doit trancher. Une seule, ou toutes identiques : à valider. */
export function claimsConflict(claims: ScoreClaim[] | undefined): boolean {
  const list = claims ?? [];
  if (list.length < 2) return false;
  const first = claimSignature(list[0]);
  return list.some((claim) => claimSignature(claim) !== first);
}

function rememberClaim(list: ScoreClaim[] | undefined, claim: ScoreClaim): ScoreClaim[] {
  return [...(list ?? []).filter((item) => item.playerId !== claim.playerId), claim];
}

function assertActiveHere(state: TournamentState, playerId: string, playerIds: string[]): void {
  if (state.roster[playerId]?.status !== 'active' || !playerIds.includes(playerId)) {
    throw httpErr('error_tournament_not_in_match', 403);
  }
}

/**
 * Le joueur propose le résultat de SON groupe : les points de chacun en
 * poule, l'ordre d'arrivée en barrage. Rien n'est compté : le GM valide.
 * Le jeton a déjà été traduit en playerId par la route.
 */
export function submitGroupClaim(
  state: TournamentState,
  ctx: WaveCtx,
  playerId: string,
  groupId: string,
  input: GroupInput,
): void {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: saisie réservée aux salves', 400);
  const wave = openWave(state);
  if (!wave) throw httpErr('error_tournament_claim_closed', 409);
  const group = wave.groups.find((item) => item.id === groupId);
  if (!group || group.places) throw httpErr('error_tournament_claim_closed', 409);
  if (group.status !== 'playing') throw httpErr('error_tournament_claim_closed', 409);
  assertActiveHere(state, playerId, group.playerIds);
  const { places, scores } = readGroupInput(group, ctx, input);
  group.claims = rememberClaim(group.claims, {
    playerId,
    places,
    scores,
    loserGames: null,
    at: iso(ctx),
  });
}

/** proposition sur un match du tableau. En Smash, le score est 3-0, 3-1 ou 3-2. */
export function submitBracketClaim(
  state: TournamentState,
  ctx: WaveCtx,
  playerId: string,
  matchId: string,
  places: string[],
  loserGames: number | null,
): void {
  if (ctx.cfg.format !== 'waves') throw httpErr('error_tournament_bad_config: saisie réservée aux salves', 400);
  if (state.phase !== 'bracket' || !state.bracket) throw httpErr('error_tournament_claim_closed', 409);
  const match = state.bracket.matches.find((item) => item.id === matchId);
  if (!match || match.places || match.status !== 'pending') throw httpErr('error_tournament_claim_closed', 409);
  assertActiveHere(state, playerId, match.playerIds);
  assertPlaces(match.playerIds, places);
  let games: 0 | 1 | 2 | null = null;
  if (ctx.cfg.game === 'smash') {
    if (loserGames !== 0 && loserGames !== 1 && loserGames !== 2) throw httpErr('error_tournament_bad_result', 400);
    games = loserGames;
  }
  match.claims = rememberClaim(match.claims, {
    playerId,
    places: [...places],
    scores: null,
    loserGames: games,
    at: iso(ctx),
  });
}

/**
 * Réglages modifiés en cours de poules. Les points saisis ne bougent pas ;
 * seuls les groupes saisis en places avant le passage aux points suivent
 * encore l'ancien barème.
 */
export function recomputePoolPoints(state: TournamentState, cfg: TournamentConfig): void {
  for (const wave of state.waves ?? []) {
    if (wave.kind !== 'pool') continue;
    for (const g of wave.groups) {
      if (!g.counts || !g.places) continue;
      g.points = g.scores ? { ...g.scores } : pointsForPlaces(g.places, cfg);
    }
  }
}

export function computeWaveStandings(state: TournamentState): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const [id, r] of Object.entries(state.roster)) {
    rows.set(id, {
      playerId: id,
      pseudo: r.pseudo,
      rank: 0,
      tied: false,
      points: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      played: 0,
      buchholz: 0,
      adjustment: 0,
      byes: 0,
      status: r.status,
    });
  }
  for (const wave of state.waves ?? []) {
    for (const g of wave.groups) {
      if (!g.counts || !g.places) continue;
      // meilleur score du groupe = victoire ; à plusieurs en tête = nul
      const scores = g.scores;
      const top = scores ? Math.max(...g.places.map((id) => scores[id] ?? 0)) : 0;
      const atTop = scores ? g.places.filter((id) => (scores[id] ?? 0) === top).length : 1;
      g.places.forEach((id, index) => {
        const row = rows.get(id);
        if (!row) return;
        row.points += g.points[id] ?? 0;
        row.played += 1;
        const first = scores ? (scores[id] ?? 0) === top : index === 0;
        if (first && atTop === 1) row.wins += 1;
        else if (first) row.draws += 1;
        else row.losses += 1;
      });
    }
    // joueur sans match : les points donnés par le GM, rien d'autre
    if (wave.kind === 'pool') {
      for (const [id, pts] of Object.entries(wave.sitOutPoints ?? {})) {
        const row = rows.get(id);
        if (row && wave.sitOuts.includes(id)) row.points += pts;
      }
    }
  }
  for (const [id, list] of Object.entries(state.adjustments)) {
    const row = rows.get(id);
    if (!row) continue;
    const sum = list.reduce((s, x) => s + x.delta, 0);
    row.adjustment = sum;
    row.points += sum;
  }
  const seqOf = (id: string): number => state.roster[id]?.seq ?? 0;
  const excluded = (s: StandingRow): number => (s.status === 'excluded' ? 1 : 0);
  const list = [...rows.values()].sort((x, y) => {
    if (excluded(x) !== excluded(y)) return excluded(x) - excluded(y);
    if (y.points !== x.points) return y.points - x.points;
    if (y.wins !== x.wins) return y.wins - x.wins;
    if (x.losses !== y.losses) return x.losses - y.losses;
    return seqOf(x.playerId) - seqOf(y.playerId);
  });
  list.forEach((r, i) => {
    const prev = list[i - 1];
    const same =
      prev !== undefined &&
      excluded(prev) === excluded(r) &&
      prev.points === r.points &&
      prev.wins === r.wins &&
      prev.losses === r.losses;
    if (same) {
      r.rank = prev.rank;
      r.tied = true;
    } else {
      r.rank = i + 1;
      r.tied = false;
    }
  });
  return list;
}
