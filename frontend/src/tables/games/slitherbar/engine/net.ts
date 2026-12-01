/**
 * Client WebSocket de l'arène (/ws/slitherbar).
 *
 * Tient l'état « monde » de la dalle, hors React (aucun re-render à 10 Hz) :
 *   - les orbes (reçues en entier à l'arrivée, puis par deltas) ;
 *   - la liste des joueurs (pseudo, skin, table) ;
 *   - un petit tampon d'instantanés décodés, que le moteur de rendu
 *     interpole avec ~130 ms de retard (mouvement fluide à 60 i/s alors que
 *     le serveur n'en envoie que 10) ;
 *   - l'horloge en ticks serveur, estimée à la réception.
 *
 * Envoie le cap (quantifié sur 1024 pas) et le boost, uniquement quand ils
 * changent, 20 fois par seconde au plus. Reconnexion automatique avec
 * backoff, sauf si le serveur a fermé l'arène ou ne connaît pas le joueur.
 */

import { SL } from '../sim/slitherShared';
import type { RosterEntry, WsDeath, WsHello, WsMe, WsRecord, WsSnapshot } from '../lib/slitherTypes';

export interface OrbC {
  id: number;
  x: number;
  y: number;
  k: number;
  c: number;
  s: number;
  /** instant d'apparition (animation d'entrée) */
  born: number;
}

export interface SnakeFrame {
  id: string;
  flags: number;
  r: number;
  stride: number;
  /** points décodés, de la tête vers la queue */
  xs: Float32Array;
  ys: Float32Array;
  n: number;
}

export interface Frame {
  n: number;
  snakes: Map<string, SnakeFrame>;
  me: WsMe | null;
  cx: number;
  cy: number;
}

export interface RosterInfo {
  id: string;
  pseudo: string;
  skin: number;
  device: string;
  bot: boolean;
  best: number;
}

export type NetStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface NetHandlers {
  onHello?: (hello: WsHello) => void;
  onDeath?: (death: WsDeath) => void;
  onRecord?: (record: WsRecord) => void;
  onBye?: () => void;
  onStatus?: (status: NetStatus) => void;
  /** appelé à chaque instantané (le HUD s'y abonne, en limitant lui-même sa cadence) */
  onSnapshot?: (snap: WsSnapshot) => void;
}

const FRAME_BUFFER = 8;
const RETRY_MS = [500, 1000, 2000, 4000];
/** codes de fermeture définitifs (cf. pont) */
const FINAL_CODES = new Set([4000, 4001, 4002, 4004]);
const INPUT_MIN_MS = 50;

export class SlitherNet {
  readonly orbs = new Map<number, OrbC>();
  readonly roster = new Map<string, RosterInfo>();
  frames: Frame[] = [];
  /** top 5 de la partie en cours : [id, score] */
  top: Array<[string, number]> = [];
  /** mini-carte : [id, x, y, score] en unités monde */
  minimap: Array<[string, number, number, number]> = [];
  myId: string | null = null;
  worldR: number = SL.WORLD_R;
  status: NetStatus = 'connecting';

  /** décalage estimé : tick serveur = now * hz / 1000 + offset */
  private tickOffset: number | null = null;
  private ws: WebSocket | null = null;
  private retry = 0;
  private retryTimer: number | null = null;
  private closedByUs = false;
  private lastSentA = -1;
  private lastSentB = -1;
  private lastSentAt = 0;
  private pendingInput: { a: number; b: number } | null = null;
  private inputTimer: number | null = null;

  constructor(
    private readonly url: string,
    private readonly handlers: NetHandlers,
  ) {
    this.connect();
  }

  // -------------------------------------------------------------------------
  // Connexion
  // -------------------------------------------------------------------------

  private setStatus(status: NetStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private connect(): void {
    this.setStatus(this.retry === 0 ? 'connecting' : 'reconnecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.setStatus('open');
    };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') this.onMessage(e.data);
    };
    ws.onclose = (e) => {
      this.ws = null;
      if (this.closedByUs) return;
      if (FINAL_CODES.has(e.code)) {
        this.setStatus('closed');
        if (e.code === 4000) this.handlers.onBye?.();
        return;
      }
      this.setStatus('reconnecting');
      const delay = RETRY_MS[Math.min(this.retry, RETRY_MS.length - 1)];
      this.retry += 1;
      this.retryTimer = window.setTimeout(() => this.connect(), delay);
    };
  }

  close(): void {
    this.closedByUs = true;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    if (this.inputTimer) window.clearTimeout(this.inputTimer);
    this.ws?.close();
    this.ws = null;
  }

  private sendRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  // -------------------------------------------------------------------------
  // Entrées
  // -------------------------------------------------------------------------

  /** cap en radians (repère monde) et boost ; n'envoie que les changements */
  sendInput(angle: number, boost: boolean): void {
    const turn = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const a = Math.round((turn / (Math.PI * 2)) * SL.ANGLE_STEPS) % SL.ANGLE_STEPS;
    const b = boost ? 1 : 0;
    if (a === this.lastSentA && b === this.lastSentB) return;
    this.pendingInput = { a, b };
    const wait = INPUT_MIN_MS - (performance.now() - this.lastSentAt);
    if (wait <= 0) this.flushInput();
    else if (this.inputTimer === null) this.inputTimer = window.setTimeout(() => this.flushInput(), wait);
  }

  private flushInput(): void {
    this.inputTimer = null;
    const input = this.pendingInput;
    if (!input) return;
    this.pendingInput = null;
    this.lastSentA = input.a;
    this.lastSentB = input.b;
    this.lastSentAt = performance.now();
    this.sendRaw({ t: 'i', a: input.a, b: input.b });
  }

  spawn(skin: number): void {
    this.sendRaw({ t: 'sp', k: skin });
    // la nouvelle vie doit recevoir le cap courant même s'il n'a pas changé
    this.lastSentA = -1;
    this.lastSentB = -1;
  }

  // -------------------------------------------------------------------------
  // Réception
  // -------------------------------------------------------------------------

  private onMessage(text: string): void {
    let msg: { t?: string };
    try {
      msg = JSON.parse(text) as { t?: string };
    } catch {
      return;
    }
    switch (msg.t) {
      case 's':
        this.onSnapshot(msg as WsSnapshot);
        break;
      case 'h': {
        const hello = msg as WsHello;
        this.myId = hello.id;
        this.worldR = hello.R;
        this.orbs.clear();
        this.addOrbs(hello.orbs, 0);
        this.setRoster(hello.ro);
        this.frames = [];
        this.tickOffset = null;
        this.handlers.onHello?.(hello);
        break;
      }
      case 'ob': {
        this.orbs.clear();
        this.addOrbs((msg as { orbs: number[] }).orbs, 0);
        break;
      }
      case 'ro':
        this.setRoster((msg as { p: RosterEntry[] }).p);
        break;
      case 'd':
        this.handlers.onDeath?.(msg as WsDeath);
        break;
      case 'r':
        this.handlers.onRecord?.(msg as WsRecord);
        break;
      case 'bye':
        this.handlers.onBye?.();
        break;
      default:
    }
  }

  private setRoster(list: RosterEntry[]): void {
    this.roster.clear();
    for (const [id, pseudo, skin, device, bot, best] of list) {
      this.roster.set(id, { id, pseudo, skin, device, bot: bot === 1, best });
    }
  }

  private addOrbs(flat: number[], born: number): void {
    for (let i = 0; i + 5 < flat.length; i += 6) {
      this.orbs.set(flat[i], { id: flat[i], x: flat[i + 1], y: flat[i + 2], k: flat[i + 3], c: flat[i + 4], s: flat[i + 5], born });
    }
  }

  private onSnapshot(snap: WsSnapshot): void {
    const now = performance.now();
    // horloge : on garde l'échantillon le plus « en avance » (paquet le moins
    // retardé), et on suit lentement une dérive vers l'arrière
    const sample = snap.n - (now * SL.TICK_HZ) / 1000;
    if (this.tickOffset === null || sample > this.tickOffset) this.tickOffset = sample;
    else this.tickOffset += (sample - this.tickOffset) * 0.02;

    this.addOrbs(snap.ao, now);
    for (const id of snap.do) this.orbs.delete(id);

    const snakes = new Map<string, SnakeFrame>();
    for (const enc of snap.sn) {
      const id = snap.ids[enc[0]];
      if (!id) continue;
      const count = (enc.length - 4) / 2;
      const xs = new Float32Array(count);
      const ys = new Float32Array(count);
      let x = enc[4];
      let y = enc[5];
      xs[0] = x;
      ys[0] = y;
      for (let i = 1; i < count; i++) {
        x += enc[4 + i * 2];
        y += enc[5 + i * 2];
        xs[i] = x;
        ys[i] = y;
      }
      snakes.set(id, { id, flags: enc[1], r: enc[2] / 10, stride: enc[3], xs, ys, n: count });
    }
    this.frames.push({ n: snap.n, snakes, me: snap.me, cx: snap.cx, cy: snap.cy });
    if (this.frames.length > FRAME_BUFFER) this.frames.shift();

    this.top = snap.top;
    const mm: Array<[string, number, number, number]> = [];
    for (let i = 0; i + 3 < snap.mm.length; i += 4) {
      const id = snap.ids[snap.mm[i]];
      if (id) mm.push([id, snap.mm[i + 1] * SL.MINIMAP_Q, snap.mm[i + 2] * SL.MINIMAP_Q, snap.mm[i + 3]]);
    }
    this.minimap = mm;
    this.handlers.onSnapshot?.(snap);
  }

  /** tick serveur estimé à cet instant (fractionnaire), null avant le 1er instantané */
  serverTick(now: number): number | null {
    return this.tickOffset === null ? null : (now * SL.TICK_HZ) / 1000 + this.tickOffset;
  }

  latest(): Frame | null {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1] : null;
  }
}
