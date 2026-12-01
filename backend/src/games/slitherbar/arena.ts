/**
 * Slither Bar — simulation d'UNE arène, en mémoire, faisant foi.
 *
 * Pourquoi une simulation serveur et pas le lockstep de Bar Invaders : ici
 * tous les joueurs partagent la même carte et se tuent entre eux. Une seule
 * vérité, au serveur ; les dalles n'envoient que leur cap et leur boost, et
 * reçoivent 10 fois par seconde ce qui entre dans leur caméra.
 *
 * Coût maîtrisé (une arène = quelques dizaines de serpents au plus) :
 *   - corps en Float32Array préalloués (MAX_POINTS), aucun objet par point ;
 *   - collisions par grille spatiale reconstruite à chaque tick par tri par
 *     comptage dans des Int32Array réutilisés (zéro allocation) ;
 *   - orbes indexées par une grille de cases (manger = regarder 9 cases) ;
 *   - instantanés filtrés par la caméra de chaque dalle (frustum côté
 *     serveur), corps sous-échantillonnés et codés en deltas entiers ;
 *   - orbes envoyées une fois à l'arrivée puis par deltas (ajouts/retraits).
 *
 * Module pur (aucun accès base, aucune socket) : le pont WebSocket l'anime.
 */

import {
  NATURAL_VALUE,
  ORB_BUBBLE,
  ORB_DEATH,
  ORB_ICE,
  ORB_SHOT,
  ORB_TRAIL,
  SKIN_COUNT,
  SL,
  dropSizeClass,
  pointsOf,
  radiusOf,
  spacingOf,
  turnRateOf,
  zoomOf,
} from './slitherShared.js';

const DT = 1 / SL.TICK_HZ;
const TWO_PI = Math.PI * 2;
const MS_PER_TICK = 1000 / SL.TICK_HZ;

// grille des corps (collisions)
const BODY_CELL = 96;
const BODY_DIM = Math.ceil((SL.WORLD_R * 2) / BODY_CELL) + 1;
// grille des orbes (manger, bots)
const ORB_CELL = 160;
const ORB_DIM = Math.ceil((SL.WORLD_R * 2) / ORB_CELL) + 1;

/** marge autour du champ de la caméra pour le découpage (un corps qui entre) */
const VIEW_MARGIN = 220;
/** une dalle sans socket depuis ce délai : son serpent meurt (il filerait droit dans le mur) */
export const ORPHAN_SNAKE_MS = 6_000;
/** délai minimal entre une mort et une renaissance */
export const RESPAWN_DELAY_MS = 1_200;
const BOT_RESPAWN_MS = 3_500;

const BOT_NAMES = [
  'Mojito', 'Spritz', 'Ti-Punch', 'Pastis', 'Cuba Libre', 'Margarita',
  'Negroni', 'Sangria', 'Picon', 'Kir Royal', 'Caipi', 'Daiquiri',
];

export interface ArenaConfig {
  maxPlayers: number;
  bots: number;
}

export interface Snake {
  slot: Slot;
  xs: Float32Array;
  ys: Float32Array;
  n: number;
  angle: number;
  score: number;
  r: number;
  spacing: number;
  boosting: boolean;
  dropAcc: number;
  bornTick: number;
  guardUntilTick: number;
  kills: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** index dans arena.snakes (grille des corps) */
  idx: number;
}

export interface Slot {
  /** playerId (humain) ou 'bot:N' */
  id: string;
  pseudo: string;
  device: string;
  skin: number;
  bot: boolean;
  snake: Snake | null;
  /** cap voulu (rad) et boost, venus de la dalle ou de l'IA */
  wantAngle: number;
  wantBoost: boolean;
  /** tick de la dernière mort (-1 jamais mort) */
  deadTick: number;
  deathX: number;
  deathY: number;
  lastScore: number;
  best: number;
  lives: number;
  /** sockets ouvertes de ce joueur (humains) */
  conns: number;
  /** tick depuis lequel plus aucune socket n'est ouverte (-1 = connecté) */
  orphanSinceTick: number;
  /** IA : prochain tick de décision */
  aiNextTick: number;
}

export interface Orb {
  id: number;
  x: number;
  y: number;
  k: number;
  /** couleur : index de skin (dépouilles, traînées) ou variante (naturelles) */
  c: number;
  v: number;
  /** échéance (tick) des orbes lâchées, 0 = permanente */
  exp: number;
  cell: number;
}

export interface DeathEvent {
  slot: Slot;
  score: number;
  kills: number;
  aliveMs: number;
  killer: Slot | null;
  life: number;
}

interface Hotspot {
  x: number;
  y: number;
  untilTick: number;
}

function wrapAngle(a: number): number {
  a %= TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  else if (a < -Math.PI) a += TWO_PI;
  return a;
}

function randomInDisc(maxR: number): [number, number] {
  const r = Math.sqrt(Math.random()) * maxR;
  const a = Math.random() * TWO_PI;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

function cellOf(x: number, y: number, size: number, dim: number): number {
  const cx = Math.min(dim - 1, Math.max(0, Math.floor((x + SL.WORLD_R) / size)));
  const cy = Math.min(dim - 1, Math.max(0, Math.floor((y + SL.WORLD_R) / size)));
  return cy * dim + cx;
}

export class Arena {
  readonly sessionId: string;
  config: ArenaConfig;
  tick = 0;
  readonly slots = new Map<string, Slot>();
  /** serpents vivants, index stable le temps d'un tick */
  snakes: Snake[] = [];

  // orbes
  private readonly orbs = new Map<number, Orb>();
  private readonly orbCells: Set<Orb>[] = [];
  private nextOrbId = 1;
  private naturalCount = 0;
  /** file des orbes lâchées, dans l'ordre d'échéance (TTL constant) */
  private dropQueue: Orb[] = [];
  private dropHead = 0;
  private hotspots: Hotspot[] = [];
  /** deltas d'orbes depuis le dernier instantané : [id,x,y,k,c,s,...] et [id,...] */
  private orbAdds: number[] = [];
  private orbDels: number[] = [];

  // grille des corps (tri par comptage)
  private readonly cellCount = new Int32Array(BODY_DIM * BODY_DIM + 1);
  private cellEntries = new Int32Array(4096);
  private readonly cellCursor = new Int32Array(BODY_DIM * BODY_DIM);

  private botSeq = 0;
  rosterVersion = 1;
  /** vu par un humain récemment (fermeture d'une arène vide) */
  lastHumanTick = 0;
  /** numéro de vie unique dans l'arène (idempotence des records) */
  private lifeSeq = 0;

  constructor(sessionId: string, config: ArenaConfig) {
    this.sessionId = sessionId;
    this.config = config;
    for (let i = 0; i < ORB_DIM * ORB_DIM; i++) this.orbCells.push(new Set());
    this.moveHotspots();
    while (this.naturalCount < SL.NATURAL_ORBS) this.spawnNaturalOrb();
    // l'arrivée remplit l'arène : rien à rediffuser
    this.orbAdds = [];
  }

  // -------------------------------------------------------------------------
  // Joueurs
  // -------------------------------------------------------------------------

  humans(): Slot[] {
    const out: Slot[] = [];
    for (const s of this.slots.values()) if (!s.bot) out.push(s);
    return out;
  }

  /** humain : créé ou retrouvé (reconnexion) */
  ensureHuman(id: string, pseudo: string, device: string, skin: number): Slot {
    let slot = this.slots.get(id);
    if (!slot) {
      slot = this.makeSlot(id, pseudo, device, skin, false);
      this.slots.set(id, slot);
      this.rosterVersion += 1;
      this.balanceBots();
    }
    return slot;
  }

  removeHuman(id: string): void {
    const slot = this.slots.get(id);
    if (!slot || slot.bot) return;
    if (slot.snake) this.killSnake(slot.snake, null);
    this.slots.delete(id);
    this.rosterVersion += 1;
    this.balanceBots();
  }

  setInput(id: string, angleQ: number, boost: boolean): void {
    const slot = this.slots.get(id);
    if (!slot || slot.bot) return;
    slot.wantAngle = wrapAngle((angleQ / SL.ANGLE_STEPS) * TWO_PI);
    slot.wantBoost = boost;
  }

  /** renaissance demandée par la dalle : false si trop tôt ou déjà en vie */
  requestSpawn(id: string, skin: number): boolean {
    const slot = this.slots.get(id);
    if (!slot || slot.bot || slot.snake) return false;
    if (slot.deadTick >= 0 && (this.tick - slot.deadTick) * MS_PER_TICK < RESPAWN_DELAY_MS) return false;
    if (Number.isInteger(skin) && skin >= 0 && skin < SKIN_COUNT && skin !== slot.skin) {
      slot.skin = skin;
      this.rosterVersion += 1;
    }
    this.spawn(slot);
    return true;
  }

  private makeSlot(id: string, pseudo: string, device: string, skin: number, bot: boolean): Slot {
    return {
      id,
      pseudo,
      device,
      skin: Number.isInteger(skin) && skin >= 0 && skin < SKIN_COUNT ? skin : 0,
      bot,
      snake: null,
      wantAngle: Math.random() * TWO_PI - Math.PI,
      wantBoost: false,
      deadTick: -1,
      deathX: 0,
      deathY: 0,
      lastScore: 0,
      best: 0,
      lives: 0,
      conns: 0,
      orphanSinceTick: -1,
      aiNextTick: 0,
    };
  }

  /**
   * Bots : de quoi animer une arène peu peuplée. Ils s'effacent à mesure que
   * les tables arrivent (un humain de plus = un bot de moins, au-delà du
   * premier), et ne comptent jamais au classement du bar.
   */
  balanceBots(): void {
    const humans = this.humans().length;
    const want = Math.max(0, this.config.bots - Math.max(0, humans - 1));
    const bots = [...this.slots.values()].filter((s) => s.bot);
    if (bots.length > want) {
      for (const bot of bots.slice(want)) {
        if (bot.snake) this.killSnake(bot.snake, null);
        this.slots.delete(bot.id);
      }
      this.rosterVersion += 1;
    } else if (bots.length < want) {
      const used = new Set(bots.map((b) => b.pseudo));
      for (let i = bots.length; i < want; i++) {
        this.botSeq += 1;
        const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.botSeq}`;
        used.add(name);
        const slot = this.makeSlot(`bot:${this.botSeq}`, name, 'BOT', Math.floor(Math.random() * SKIN_COUNT), true);
        this.slots.set(slot.id, slot);
        this.spawn(slot);
      }
      this.rosterVersion += 1;
    }
  }

  // -------------------------------------------------------------------------
  // Naissance / mort
  // -------------------------------------------------------------------------

  private spawn(slot: Slot): void {
    // meilleure place parmi quelques tirages : loin des autres têtes
    let bx = 0;
    let by = 0;
    let bestD = -1;
    for (let attempt = 0; attempt < 14; attempt++) {
      const [x, y] = randomInDisc(SL.WORLD_R * 0.75);
      let minD = Infinity;
      for (const s of this.snakes) {
        const d = Math.hypot(s.xs[0] - x, s.ys[0] - y);
        if (d < minD) minD = d;
      }
      if (minD > bestD) {
        bestD = minD;
        bx = x;
        by = y;
      }
    }
    // cap vers l'intérieur de l'arène, avec un peu de hasard
    const angle = wrapAngle(Math.atan2(-by, -bx) + (Math.random() - 0.5) * 1.6);
    const score = SL.START_SCORE;
    const r = radiusOf(score);
    const spacing = spacingOf(r);
    const n = pointsOf(score);
    const xs = new Float32Array(SL.MAX_POINTS);
    const ys = new Float32Array(SL.MAX_POINTS);
    for (let i = 0; i < n; i++) {
      xs[i] = bx - Math.cos(angle) * spacing * i;
      ys[i] = by - Math.sin(angle) * spacing * i;
    }
    const snake: Snake = {
      slot,
      xs,
      ys,
      n,
      angle,
      score,
      r,
      spacing,
      boosting: false,
      dropAcc: 0,
      bornTick: this.tick,
      guardUntilTick: this.tick + Math.round(SL.SPAWN_GUARD_MS / MS_PER_TICK),
      kills: 0,
      minX: bx,
      minY: by,
      maxX: bx,
      maxY: by,
      idx: this.snakes.length,
    };
    this.updateBounds(snake);
    slot.snake = snake;
    slot.wantAngle = angle;
    slot.wantBoost = false;
    slot.lives += 1;
    this.snakes.push(snake);
  }

  /** mort : le corps devient une grappe d'orbes aux couleurs du serpent */
  private killSnake(snake: Snake, killer: Slot | null): DeathEvent {
    const slot = snake.slot;
    const drops = Math.max(1, Math.min(Math.ceil(snake.n / 2), 110, SL.MAX_ORBS - this.orbs.size));
    const mass = Math.max(0, snake.score * SL.DEATH_MASS_RATIO);
    if (this.orbs.size < SL.MAX_ORBS) {
      const value = Math.max(1, mass / drops);
      const step = snake.n / drops;
      for (let d = 0; d < drops; d++) {
        const i = Math.min(snake.n - 1, Math.floor(d * step));
        const jx = (Math.random() - 0.5) * snake.r * 1.4;
        const jy = (Math.random() - 0.5) * snake.r * 1.4;
        this.addDropOrb(snake.xs[i] + jx, snake.ys[i] + jy, ORB_DEATH, slot.skin, value);
      }
    }
    if (killer && killer.snake) killer.snake.kills += 1;
    const event: DeathEvent = {
      slot,
      score: Math.floor(snake.score),
      kills: snake.kills,
      aliveMs: Math.round((this.tick - snake.bornTick) * MS_PER_TICK),
      killer,
      life: ++this.lifeSeq,
    };
    slot.snake = null;
    slot.deadTick = this.tick;
    slot.deathX = snake.xs[0];
    slot.deathY = snake.ys[0];
    slot.lastScore = event.score;
    if (event.score > slot.best) slot.best = event.score;
    const at = this.snakes.indexOf(snake);
    if (at >= 0) this.snakes.splice(at, 1);
    for (let i = 0; i < this.snakes.length; i++) this.snakes[i].idx = i;
    return event;
  }

  // -------------------------------------------------------------------------
  // Orbes
  // -------------------------------------------------------------------------

  /** zones riches : quelques « comptoirs » où les orbes naissent plus souvent */
  private moveHotspots(): void {
    this.hotspots = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = randomInDisc(SL.WORLD_R * 0.7);
      this.hotspots.push({ x, y, untilTick: this.tick + SL.TICK_HZ * (70 + Math.floor(Math.random() * 50)) });
    }
  }

  private insertOrb(orb: Orb): void {
    orb.cell = cellOf(orb.x, orb.y, ORB_CELL, ORB_DIM);
    this.orbCells[orb.cell].add(orb);
    this.orbs.set(orb.id, orb);
    this.orbAdds.push(orb.id, Math.round(orb.x), Math.round(orb.y), orb.k, orb.c,
      orb.k === ORB_DEATH || orb.k === ORB_TRAIL ? dropSizeClass(orb.v) : 0);
  }

  private removeOrb(orb: Orb): void {
    if (!this.orbs.delete(orb.id)) return;
    this.orbCells[orb.cell].delete(orb);
    if (orb.exp === 0) this.naturalCount -= 1;
    this.orbDels.push(orb.id);
  }

  private spawnNaturalOrb(): void {
    let x: number;
    let y: number;
    if (Math.random() < 0.35 && this.hotspots.length > 0) {
      const h = this.hotspots[Math.floor(Math.random() * this.hotspots.length)];
      // tirage gaussien autour du comptoir
      const g = Math.sqrt(-2 * Math.log(Math.random() + 1e-9)) * 140;
      const a = Math.random() * TWO_PI;
      x = h.x + Math.cos(a) * g;
      y = h.y + Math.sin(a) * g;
      if (x * x + y * y > (SL.WORLD_R - 40) ** 2) [x, y] = randomInDisc(SL.WORLD_R - 40);
    } else {
      [x, y] = randomInDisc(SL.WORLD_R - 40);
    }
    const roll = Math.random();
    const k = roll < 0.04 ? ORB_SHOT : roll < 0.2 ? ORB_ICE : ORB_BUBBLE;
    this.insertOrb({ id: this.nextOrbId++, x, y, k, c: Math.floor(Math.random() * 6), v: NATURAL_VALUE[k], exp: 0, cell: 0 });
    this.naturalCount += 1;
  }

  private addDropOrb(x: number, y: number, k: number, color: number, value: number): void {
    if (this.orbs.size >= SL.MAX_ORBS) return;
    const d = Math.hypot(x, y);
    if (d > SL.WORLD_R - 20) {
      x *= (SL.WORLD_R - 20) / d;
      y *= (SL.WORLD_R - 20) / d;
    }
    const orb: Orb = {
      id: this.nextOrbId++,
      x,
      y,
      k,
      c: color,
      v: value,
      exp: this.tick + Math.round(SL.DROP_ORB_TTL_MS / MS_PER_TICK),
      cell: 0,
    };
    this.insertOrb(orb);
    this.dropQueue.push(orb);
  }

  private expireDrops(): void {
    while (this.dropHead < this.dropQueue.length && this.dropQueue[this.dropHead].exp <= this.tick) {
      this.removeOrb(this.dropQueue[this.dropHead]);
      this.dropHead += 1;
    }
    // compactage paresseux de la file
    if (this.dropHead > 512 && this.dropHead * 2 > this.dropQueue.length) {
      this.dropQueue = this.dropQueue.slice(this.dropHead);
      this.dropHead = 0;
    }
  }

  // -------------------------------------------------------------------------
  // Tick
  // -------------------------------------------------------------------------

  /** un pas de simulation ; renvoie les morts du tick */
  step(): DeathEvent[] {
    this.tick += 1;
    const deaths: DeathEvent[] = [];

    if (this.hotspots.length === 0 || this.tick >= this.hotspots[0].untilTick) this.moveHotspots();

    // dalles muettes : leur serpent ne file pas tout droit indéfiniment
    for (const slot of this.slots.values()) {
      if (slot.bot) continue;
      if (slot.conns > 0) {
        slot.orphanSinceTick = -1;
        this.lastHumanTick = this.tick;
      } else if (slot.orphanSinceTick < 0) {
        slot.orphanSinceTick = this.tick;
      } else if (slot.snake && (this.tick - slot.orphanSinceTick) * MS_PER_TICK > ORPHAN_SNAKE_MS) {
        deaths.push(this.killSnake(slot.snake, null));
      }
    }

    // IA puis déplacements
    for (const snake of this.snakes) {
      if (snake.slot.bot) this.think(snake);
      this.move(snake);
    }

    // orbes mangées
    for (const snake of this.snakes) this.eat(snake);

    // collisions : tête contre corps d'un autre, ou bord de l'arène
    this.buildBodyGrid();
    const dying: Array<[Snake, Slot | null]> = [];
    for (const snake of this.snakes) {
      const hx = snake.xs[0];
      const hy = snake.ys[0];
      if (hx * hx + hy * hy > (SL.WORLD_R - snake.r * 0.5) ** 2) {
        dying.push([snake, null]);
        continue;
      }
      if (snake.guardUntilTick > this.tick) continue;
      const killer = this.hitBody(snake);
      if (killer) dying.push([snake, killer.slot]);
    }
    for (const [snake, killer] of dying) {
      if (snake.slot.snake === snake) deaths.push(this.killSnake(snake, killer));
    }

    // bots morts : ils reviennent
    for (const slot of this.slots.values()) {
      if (slot.bot && !slot.snake && (this.tick - slot.deadTick) * MS_PER_TICK > BOT_RESPAWN_MS) this.spawn(slot);
    }

    this.expireDrops();
    for (let i = 0; i < 12 && this.naturalCount < SL.NATURAL_ORBS; i++) this.spawnNaturalOrb();
    return deaths;
  }

  private move(snake: Snake): void {
    const slot = snake.slot;
    const turn = turnRateOf(snake.r) * DT;
    const diff = wrapAngle(slot.wantAngle - snake.angle);
    snake.angle = wrapAngle(snake.angle + Math.max(-turn, Math.min(turn, diff)));

    const canBoost = slot.wantBoost && snake.score >= SL.BOOST_MIN_SCORE;
    snake.boosting = canBoost;
    const speed = canBoost ? SL.BOOST_SPEED : SL.SPEED;
    snake.xs[0] += Math.cos(snake.angle) * speed * DT;
    snake.ys[0] += Math.sin(snake.angle) * speed * DT;

    if (canBoost) {
      const burn = SL.BOOST_DRAIN * DT;
      snake.score -= burn;
      snake.dropAcc += burn;
      if (snake.dropAcc >= SL.BOOST_DROP_MASS) {
        snake.dropAcc -= SL.BOOST_DROP_MASS;
        const t = snake.n - 1;
        this.addDropOrb(snake.xs[t], snake.ys[t], ORB_TRAIL, slot.skin, SL.BOOST_DROP_VALUE);
      }
    }

    // taille : rayon, écart et nombre de points suivent la masse
    snake.r = radiusOf(snake.score);
    snake.spacing = spacingOf(snake.r);
    const target = pointsOf(snake.score);
    while (snake.n < target) {
      snake.xs[snake.n] = snake.xs[snake.n - 1];
      snake.ys[snake.n] = snake.ys[snake.n - 1];
      snake.n += 1;
    }
    if (snake.n > target) snake.n = target;

    // le corps suit la tête comme une chaîne
    const sp = snake.spacing;
    const xs = snake.xs;
    const ys = snake.ys;
    for (let i = 1; i < snake.n; i++) {
      const dx = xs[i - 1] - xs[i];
      const dy = ys[i - 1] - ys[i];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > sp) {
        const k = (d - sp) / d;
        xs[i] += dx * k;
        ys[i] += dy * k;
      }
    }
    this.updateBounds(snake);
  }

  private updateBounds(snake: Snake): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < snake.n; i++) {
      const x = snake.xs[i];
      const y = snake.ys[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    snake.minX = minX - snake.r;
    snake.minY = minY - snake.r;
    snake.maxX = maxX + snake.r;
    snake.maxY = maxY + snake.r;
  }

  private eat(snake: Snake): void {
    const hx = snake.xs[0];
    const hy = snake.ys[0];
    const reach = snake.r + 14;
    const cx = Math.floor((hx + SL.WORLD_R) / ORB_CELL);
    const cy = Math.floor((hy + SL.WORLD_R) / ORB_CELL);
    for (let y = cy - 1; y <= cy + 1; y++) {
      if (y < 0 || y >= ORB_DIM) continue;
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (x < 0 || x >= ORB_DIM) continue;
        const cell = this.orbCells[y * ORB_DIM + x];
        if (cell.size === 0) continue;
        for (const orb of cell) {
          const dx = orb.x - hx;
          const dy = orb.y - hy;
          if (dx * dx + dy * dy <= reach * reach) {
            snake.score += orb.v;
            this.removeOrb(orb);
          }
        }
      }
    }
  }

  /** grille des corps : tri par comptage, entrées = idxSerpent * 512 + idxPoint */
  private buildBodyGrid(): void {
    const counts = this.cellCount;
    counts.fill(0);
    let total = 0;
    for (const snake of this.snakes) {
      if (snake.guardUntilTick > this.tick) continue;
      for (let i = 0; i < snake.n; i++) {
        counts[cellOf(snake.xs[i], snake.ys[i], BODY_CELL, BODY_DIM) + 1] += 1;
      }
      total += snake.n;
    }
    if (this.cellEntries.length < total) this.cellEntries = new Int32Array(total * 2);
    for (let c = 1; c < counts.length; c++) counts[c] += counts[c - 1];
    this.cellCursor.set(counts.subarray(0, BODY_DIM * BODY_DIM));
    for (const snake of this.snakes) {
      if (snake.guardUntilTick > this.tick) continue;
      for (let i = 0; i < snake.n; i++) {
        const c = cellOf(snake.xs[i], snake.ys[i], BODY_CELL, BODY_DIM);
        this.cellEntries[this.cellCursor[c]++] = snake.idx * 512 + i;
      }
    }
  }

  /** premier corps adverse touché par la tête (null si aucun) */
  private hitBody(snake: Snake): Snake | null {
    const hx = snake.xs[0];
    const hy = snake.ys[0];
    const reach = snake.r + 26 * 0.8;
    const x0 = Math.max(0, Math.floor((hx - reach + SL.WORLD_R) / BODY_CELL));
    const x1 = Math.min(BODY_DIM - 1, Math.floor((hx + reach + SL.WORLD_R) / BODY_CELL));
    const y0 = Math.max(0, Math.floor((hy - reach + SL.WORLD_R) / BODY_CELL));
    const y1 = Math.min(BODY_DIM - 1, Math.floor((hy + reach + SL.WORLD_R) / BODY_CELL));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = cy * BODY_DIM + cx;
        for (let e = this.cellCount[c]; e < this.cellCount[c + 1]; e++) {
          const entry = this.cellEntries[e];
          const other = this.snakes[(entry / 512) | 0];
          if (!other || other === snake) continue;
          const i = entry % 512;
          const dx = other.xs[i] - hx;
          const dy = other.ys[i] - hy;
          const lim = (snake.r + other.r) * 0.8;
          if (dx * dx + dy * dy < lim * lim) return other;
        }
      }
    }
    return null;
  }

  /** y a-t-il un corps adverse près de ce point ? (IA, évitement) */
  private bodyNear(x: number, y: number, radius: number, self: Snake): boolean {
    const x0 = Math.max(0, Math.floor((x - radius + SL.WORLD_R) / BODY_CELL));
    const x1 = Math.min(BODY_DIM - 1, Math.floor((x + radius + SL.WORLD_R) / BODY_CELL));
    const y0 = Math.max(0, Math.floor((y - radius + SL.WORLD_R) / BODY_CELL));
    const y1 = Math.min(BODY_DIM - 1, Math.floor((y + radius + SL.WORLD_R) / BODY_CELL));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = cy * BODY_DIM + cx;
        for (let e = this.cellCount[c]; e < this.cellCount[c + 1]; e++) {
          const entry = this.cellEntries[e];
          const other = this.snakes[(entry / 512) | 0];
          if (!other || other === self) continue;
          const i = entry % 512;
          const dx = other.xs[i] - x;
          const dy = other.ys[i] - y;
          if (dx * dx + dy * dy < (radius + other.r) ** 2) return true;
        }
      }
    }
    return false;
  }

  /** IA des bots : éviter murs et corps, sinon aller vers l'orbe la plus rentable */
  private think(snake: Snake): void {
    const slot = snake.slot;
    if (this.tick < slot.aiNextTick) return;
    slot.aiNextTick = this.tick + 3 + Math.floor(Math.random() * 3);
    const hx = snake.xs[0];
    const hy = snake.ys[0];
    const look = 60 + snake.r * 4;
    const lx = hx + Math.cos(snake.angle) * look;
    const ly = hy + Math.sin(snake.angle) * look;
    // la grille des corps date du tick précédent : largement assez frais pour esquiver
    if (lx * lx + ly * ly > (SL.WORLD_R - 90) ** 2) {
      slot.wantAngle = wrapAngle(Math.atan2(-hy, -hx) + (Math.random() - 0.5) * 0.8);
      slot.wantBoost = false;
      return;
    }
    if (this.bodyNear(lx, ly, 30 + snake.r, snake)) {
      const side = Math.random() < 0.5 ? 1 : -1;
      slot.wantAngle = wrapAngle(snake.angle + side * (Math.PI / 2 + Math.random() * 0.6));
      slot.wantBoost = snake.score > 60 && Math.random() < 0.3;
      return;
    }
    // orbe la plus rentable alentour (valeur / distance)
    let best: Orb | null = null;
    let bestScore = 0;
    const cx = Math.floor((hx + SL.WORLD_R) / ORB_CELL);
    const cy = Math.floor((hy + SL.WORLD_R) / ORB_CELL);
    for (let y = cy - 2; y <= cy + 2; y++) {
      if (y < 0 || y >= ORB_DIM) continue;
      for (let x = cx - 2; x <= cx + 2; x++) {
        if (x < 0 || x >= ORB_DIM) continue;
        for (const orb of this.orbCells[y * ORB_DIM + x]) {
          const d = Math.hypot(orb.x - hx, orb.y - hy) + 30;
          // devant soi d'abord : faire demi-tour coûte cher
          const ahead = Math.cos(wrapAngle(Math.atan2(orb.y - hy, orb.x - hx) - snake.angle));
          const s = (orb.v / d) * (1.4 + ahead);
          if (s > bestScore) {
            bestScore = s;
            best = orb;
          }
        }
      }
    }
    if (best) {
      slot.wantAngle = Math.atan2(best.y - hy, best.x - hx);
      slot.wantBoost = best.v >= 4 && snake.score > 50 && Math.random() < 0.15;
    } else {
      slot.wantAngle = wrapAngle(snake.angle + (Math.random() - 0.5) * 0.9);
      slot.wantBoost = false;
    }
  }

  // -------------------------------------------------------------------------
  // Réseau : ce qu'on envoie aux dalles
  // -------------------------------------------------------------------------

  /** toutes les orbes : [id,x,y,k,c,s,...] (arrivée d'une dalle) */
  allOrbs(): number[] {
    const out: number[] = [];
    for (const o of this.orbs.values()) {
      out.push(o.id, Math.round(o.x), Math.round(o.y), o.k, o.c,
        o.k === ORB_DEATH || o.k === ORB_TRAIL ? dropSizeClass(o.v) : 0);
    }
    return out;
  }

  /** liste des joueurs : [id, pseudo, skin, device, bot 0|1, best] */
  roster(): Array<[string, string, number, string, number, number]> {
    return [...this.slots.values()].map((s) => [s.id, s.pseudo, s.skin, s.device, s.bot ? 1 : 0, s.best]);
  }

  /** serpents vivants triés par score (classement de la partie en cours) */
  ranking(): Snake[] {
    return [...this.snakes].sort((a, b) => b.score - a.score);
  }

  /**
   * Partie commune à toutes les dalles d'un instantané : deltas d'orbes,
   * mini-carte, top 5. Vide les deltas : à appeler une fois par instantané.
   */
  sharedSnapshot(ranked: Snake[]): string {
    const mm: number[] = [];
    for (const s of this.snakes) {
      mm.push(s.idx, Math.round(s.xs[0] / SL.MINIMAP_Q), Math.round(s.ys[0] / SL.MINIMAP_Q), Math.floor(s.score));
    }
    const ids = this.snakes.map((s) => s.slot.id);
    const top = ranked.slice(0, 5).map((s) => [s.slot.id, Math.floor(s.score)]);
    const json =
      `"n":${this.tick},"ao":${JSON.stringify(this.orbAdds)},"do":${JSON.stringify(this.orbDels)}` +
      `,"ids":${JSON.stringify(ids)},"mm":${JSON.stringify(mm)},"top":${JSON.stringify(top)}`;
    this.orbAdds = [];
    this.orbDels = [];
    return json;
  }

  /**
   * Partie propre à une dalle : les serpents dans SA caméra (frustum côté
   * serveur) et son propre état. `slot` null = spectateur (caméra sur le
   * meneur).
   */
  viewSnapshot(slot: Slot | null, ranked: Snake[]): string {
    let cx = 0;
    let cy = 0;
    let score: number = SL.START_SCORE;
    const mine = slot?.snake ?? null;
    if (mine) {
      cx = mine.xs[0];
      cy = mine.ys[0];
      score = mine.score;
    } else if (slot && slot.deadTick >= 0) {
      cx = slot.deathX;
      cy = slot.deathY;
    } else if (ranked[0]) {
      cx = ranked[0].xs[0];
      cy = ranked[0].ys[0];
      score = ranked[0].score;
    }
    // champ un peu plus large que le zoom courant (le dézoom se fait en douceur)
    const zoom = Math.max(SL.ZOOM_MIN, zoomOf(score) - 0.08);
    const hw = SL.VIEW_W / 2 / zoom + VIEW_MARGIN;
    const hh = SL.VIEW_H / 2 / zoom + VIEW_MARGIN;
    const parts: string[] = [];
    for (const s of this.snakes) {
      if (s.maxX < cx - hw || s.minX > cx + hw || s.maxY < cy - hh || s.minY > cy + hh) continue;
      parts.push(this.encodeSnake(s));
    }
    let me = 'null';
    if (slot) {
      const rank = mine ? ranked.indexOf(mine) + 1 : 0;
      me = JSON.stringify({
        alive: mine !== null,
        x: Math.round(cx),
        y: Math.round(cy),
        score: mine ? Math.floor(mine.score) : slot.lastScore,
        kills: mine ? mine.kills : 0,
        rank,
        boost: mine ? mine.boosting : false,
        best: slot.best,
      });
    }
    return `"sn":[${parts.join(',')}],"me":${me},"cx":${Math.round(cx)},"cy":${Math.round(cy)}`;
  }

  /**
   * Un serpent : [idx, drapeaux, rayon x10, pas, x0, y0, dx, dy, ...].
   * Sous-échantillonné (un point sur `pas`, la queue toujours incluse) et codé
   * en deltas entiers : quelques centaines d'octets pour un gros serpent.
   * Drapeaux : 1 = boost, 2 = protégé (naissance).
   */
  private encodeSnake(s: Snake): string {
    const stride = s.n > 160 ? 3 : s.n > 60 ? 2 : 1;
    const flags = (s.boosting ? 1 : 0) | (s.guardUntilTick > this.tick ? 2 : 0);
    let px = Math.round(s.xs[0]);
    let py = Math.round(s.ys[0]);
    let out = `[${s.idx},${flags},${Math.round(s.r * 10)},${stride},${px},${py}`;
    for (let i = stride; ; i += stride) {
      const j = Math.min(i, s.n - 1);
      const x = Math.round(s.xs[j]);
      const y = Math.round(s.ys[j]);
      out += `,${x - px},${y - py}`;
      px = x;
      py = y;
      if (j === s.n - 1) break;
    }
    return `${out}]`;
  }
}
