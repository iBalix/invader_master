/**
 * Déroulé d'une session Bar-Man, sans React : lobby -> compte à rebours ->
 * partie -> résultats -> lobby, et la sortie par START maintenu.
 *
 * La page appelle `update()` à chaque image avec l'état des manettes ; elle
 * ne relit `snapshot()` (ce que montrent les calques DOM) que lorsque sa clé
 * change, soit quelques fois par seconde au plus.
 *
 * LOBBY, à la manette uniquement :
 * (boutons nommés comme sur les manettes du bar, disposition Nintendo)
 *   B ou START       rejoindre (une manette = un joueur = une couleur)
 *   gauche / droite  choisir son camp : Bar-Man ou Fantôme (Spiritueux)
 *   B                prêt / plus prêt
 *   A                quitter sa place
 * La partie part quand tous les joueurs présents sont prêts, avec au moins un
 * Bar-Man. Tout le monde Bar-Man = coopératif ; au moins un Fantôme = versus.
 *
 * SORTIE : START maintenu EXIT_HOLD_MS sur n'importe quelle manette, à tout
 * moment. Relâcher avant annule. Seule exception : un bouton tactile
 * « Quitter » sur le LOBBY (requestExit), pour sortir sans manette. Aucun
 * bouton pendant la partie ni sur l'écran des résultats.
 */

import { MAX_PADS, type PadState } from './pads';
import { createSim, stepSim, type Dir, type PlayerSetup, type SimState } from '../sim/barmanSim';

export const EXIT_HOLD_MS = 3000;
/** en dessous, un appui sur START est un appui normal (rejoindre) : pas de jauge */
const EXIT_GAUGE_DELAY_MS = 250;
const COUNTDOWN_MS = 3000;
const RESULTS_DELAY_MS = 2500;
const RESULTS_MS = 15000;
const STEP_MS = 1000 / 60;
const MAX_STEPS = 6;

export type Role = 'barman' | 'spirit';
export type GamePhase = 'lobby' | 'countdown' | 'playing' | 'results' | 'exiting';

export interface Seat {
  joined: boolean;
  role: Role;
  ready: boolean;
}

export interface ResultRow {
  slot: number;
  role: Role;
  score: number;
  detail: number;
}

export interface Snapshot {
  phase: GamePhase;
  seats: Array<Seat & { connected: boolean }>;
  countdown: number;
  /** null = tout est prêt ; sinon la raison pour laquelle ça ne part pas */
  blocker: 'nobody' | 'notReady' | 'noBarman' | null;
  mode: 'coop' | 'versus';
  winner: 'barmen' | 'spirits' | null;
  level: number;
  results: ResultRow[];
  /** secondes restantes avant la sortie, null si START n'est pas tenu */
  exitLeft: number | null;
  /** clé de la tenue en cours : relance l'animation de la jauge */
  exitKey: number;
}

export interface GameHooks {
  onExit: () => void;
  onJoin?: () => void;
  onStart?: () => void;
  onTick?: () => void;
  onEvents?: (events: number) => void;
}

export class BarManGame {
  sim: SimState = createSim([], 1);
  phase: GamePhase = 'lobby';
  readonly seats: Seat[] = Array.from({ length: MAX_PADS }, () => ({ joined: false, role: 'barman' as Role, ready: false }));
  private connected: boolean[] = [false, false, false, false];
  private countdownEnd = 0;
  private lastTick = -1;
  private overAt = 0;
  private resultsUntil = 0;
  private acc = 0;
  private lastNow = 0;
  private exitKey = 0;
  private exitSince: number | null = null;
  private readonly wants: Dir[] = [0, 0, 0, 0];

  constructor(private readonly hooks: GameHooks) {}

  update(pads: readonly PadState[], now: number): void {
    const dt = this.lastNow ? Math.min(now - this.lastNow, 250) : STEP_MS;
    this.lastNow = now;
    this.connected = pads.map((p) => p.connected);

    if (this.phase === 'exiting') return;
    if (this.checkExit(pads, now)) return;

    switch (this.phase) {
      case 'lobby':
      case 'countdown':
        this.updateLobby(pads, now);
        break;
      case 'playing':
        for (let i = 0; i < MAX_PADS; i += 1) this.wants[i] = pads[i].connected ? pads[i].dir : 0;
        if (this.sim.phase === 'over' && this.overAt && now - this.overAt > RESULTS_DELAY_MS) {
          this.phase = 'results';
          this.resultsUntil = now + RESULTS_MS;
        }
        break;
      case 'results':
        if (now > this.resultsUntil || pads.some((p) => p.connected && p.aPressed)) this.backToLobby();
        break;
    }

    // pas fixe : la sim avance au même rythme quelle que soit la fréquence de l'écran
    this.acc += dt;
    let steps = 0;
    let events = 0;
    while (this.acc >= STEP_MS && steps < MAX_STEPS) {
      this.acc -= STEP_MS;
      steps += 1;
      stepSim(this.sim, this.phase === 'playing' ? this.wants : [0, 0, 0, 0]);
      events |= this.sim.events;
    }
    if (steps === MAX_STEPS) this.acc = 0;
    if (this.phase === 'playing' && this.sim.phase === 'over' && !this.overAt) this.overAt = now;
    if (events && !this.sim.attract) this.hooks.onEvents?.(events);
  }

  /**
   * Sortie demandée hors manette : bouton « Quitter » du lobby, pour une table
   * où personne n'a de manette. Refusée en pleine partie : là, seul START
   * maintenu fait sortir.
   */
  requestExit(): void {
    if (this.phase !== 'lobby' && this.phase !== 'countdown') return;
    this.phase = 'exiting';
    this.hooks.onExit();
  }

  private checkExit(pads: readonly PadState[], now: number): boolean {
    let since: number | null = null;
    for (const p of pads) {
      if (p.connected && p.startHeldSince !== null && (since === null || p.startHeldSince < since)) since = p.startHeldSince;
    }
    if (since !== this.exitSince) {
      if (since !== null && this.exitSince === null) this.exitKey += 1;
      this.exitSince = since;
    }
    if (since !== null && now - since >= EXIT_HOLD_MS) {
      this.phase = 'exiting';
      this.hooks.onExit();
      return true;
    }
    return false;
  }

  private updateLobby(pads: readonly PadState[], now: number): void {
    for (let i = 0; i < MAX_PADS; i += 1) {
      const p = pads[i];
      const seat = this.seats[i];
      if (!p.connected) {
        if (seat.joined) Object.assign(seat, { joined: false, ready: false, role: 'barman' });
        continue;
      }
      if (!seat.joined) {
        if (p.aPressed || p.startPressed) {
          Object.assign(seat, { joined: true, ready: false, role: 'barman' });
          this.hooks.onJoin?.();
        }
        continue;
      }
      if (p.bPressed) {
        Object.assign(seat, { joined: false, ready: false, role: 'barman' });
        continue;
      }
      if (p.leftPressed || p.rightPressed) {
        seat.role = seat.role === 'barman' ? 'spirit' : 'barman';
        seat.ready = false;
        this.hooks.onTick?.();
      }
      if (p.aPressed) {
        seat.ready = !seat.ready;
        this.hooks.onTick?.();
      }
    }

    const blocker = this.blocker();
    if (this.phase === 'lobby' && blocker === null) {
      this.phase = 'countdown';
      this.countdownEnd = now + COUNTDOWN_MS;
      this.lastTick = -1;
    } else if (this.phase === 'countdown' && blocker !== null) {
      this.phase = 'lobby';
    }
    if (this.phase === 'countdown') {
      const left = Math.ceil((this.countdownEnd - now) / 1000);
      if (left !== this.lastTick) {
        this.lastTick = left;
        if (left > 0) this.hooks.onTick?.();
      }
      if (now >= this.countdownEnd) this.startGame();
    }
  }

  private blocker(): Snapshot['blocker'] {
    const joined = this.seats.filter((s) => s.joined);
    if (joined.length === 0) return 'nobody';
    if (!joined.some((s) => s.role === 'barman')) return 'noBarman';
    if (joined.some((s) => !s.ready)) return 'notReady';
    return null;
  }

  private startGame(): void {
    const players: PlayerSetup[] = [];
    this.seats.forEach((s, slot) => {
      if (s.joined) players.push({ slot, role: s.role });
    });
    this.sim = createSim(players);
    this.phase = 'playing';
    this.overAt = 0;
    this.acc = 0;
    this.hooks.onStart?.();
  }

  private backToLobby(): void {
    for (const s of this.seats) s.ready = false;
    this.sim = createSim([], Date.now());
    this.phase = 'lobby';
    this.overAt = 0;
  }

  modeOfSeats(): 'coop' | 'versus' {
    const joined = this.seats.filter((s) => s.joined);
    return joined.some((s) => s.role === 'spirit') && joined.some((s) => s.role === 'barman') ? 'versus' : 'coop';
  }

  snapshot(now: number): Snapshot {
    const holding = this.exitSince !== null && now - this.exitSince >= EXIT_GAUGE_DELAY_MS;
    const results: ResultRow[] = [];
    if (this.phase === 'results' || this.phase === 'playing') {
      for (const b of this.sim.barmen) results.push({ slot: b.slot, role: 'barman', score: b.score, detail: b.glasses });
      for (const sp of this.sim.spirits) {
        if (sp.pilot !== null) results.push({ slot: sp.pilot, role: 'spirit', score: sp.score, detail: sp.catches });
      }
      results.sort((a, b) => b.score - a.score);
    }
    return {
      phase: this.phase,
      seats: this.seats.map((s, i) => ({ ...s, connected: this.connected[i] })),
      countdown: this.phase === 'countdown' ? Math.max(1, Math.ceil((this.countdownEnd - now) / 1000)) : 0,
      blocker: this.blocker(),
      mode: this.phase === 'lobby' || this.phase === 'countdown' ? this.modeOfSeats() : this.sim.mode,
      winner: this.sim.winner,
      level: this.sim.level,
      results: this.phase === 'results' ? results : [],
      exitLeft: holding && this.exitSince !== null ? Math.max(0, Math.ceil((EXIT_HOLD_MS - (now - this.exitSince)) / 1000)) : null,
      exitKey: this.exitKey,
    };
  }
}
