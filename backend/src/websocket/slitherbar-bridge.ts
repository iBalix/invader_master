/**
 * Pont WebSocket Slither Bar (/ws/slitherbar) : anime les arènes en mémoire.
 *
 * Une boucle unique à SL.TICK_HZ fait avancer toutes les arènes vivantes ;
 * tous les SL.SNAP_EVERY pas, chaque dalle reçoit un instantané découpé à sa
 * caméra. Le serveur fait foi : les dalles n'envoient que leur cap quantifié
 * et leur boost ({t:'i', a, b}), et leur demande de (re)naissance
 * ({t:'sp', k: skin}).
 *
 * Messages serveur -> dalle :
 *   h   : bonjour (identité, rayon de l'arène, toutes les orbes, joueurs)
 *   ro  : liste des joueurs (à chaque arrivée, départ, changement de skin)
 *   s   : instantané (deltas d'orbes, serpents visibles, mini-carte, top 5, moi)
 *   ob  : toutes les orbes (resynchronisation d'une dalle qui a sauté un instantané)
 *   d   : ta mort (score, éliminations, tué par)
 *   r   : ton record du bar (après l'écriture en base)
 *   bye : arène fermée
 *
 * Pourquoi pas Supabase Realtime : 10 instantanés par seconde et par dalle,
 * découpés par caméra, avec une latence qui se voit. Le cycle de vie
 * (création, join, départ, fermeture) reste en REST + game_sessions.
 *
 * Sécurité : l'URL porte `session` (UUID) et `token` (jeton joueur, optionnel
 * : sans jeton on est spectateur). Ne JAMAIS logger req.url. Messages bornés
 * en taille et en débit, au-delà d'un seuil de fautes la socket est fermée.
 */

import type { IncomingMessage } from 'http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { findPlayerByToken, loadSession } from '../games/engine.js';
import { supabaseAdmin } from '../config/supabase.js';
import { bestRecord, upsertRecord } from '../games/records.js';
import { broadcastTopic } from '../games/realtime.js';
import { Arena, type DeathEvent, type Slot } from '../games/slitherbar/arena.js';
import { isSlitherEnded, seatedPlayer, touchSlitherArena } from '../games/slitherbar/slitherFlow.js';
import { liveArenas, onSlitherEvent } from '../games/slitherbar/slitherEvents.js';
import { SKIN_COUNT, SL } from '../games/slitherbar/slitherShared.js';
import {
  SLITHER_KEEPALIVE_MS,
  SLITHER_RECORDS_MODE,
  SLITHER_RECORDS_TOPIC,
  slitherConfigOf,
} from '../games/slitherbar/types.js';
import type { SessionRow } from '../games/types.js';
import { registerWsPath } from './upgrade-router.js';

const WS_PATH = '/ws/slitherbar';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MESSAGE_CHARS = 64;
const MAX_VIOLATIONS = 60;
const HEARTBEAT_MS = 15_000;
/** une entrée par changement, au plus ~20/s ; marge pour la reconnexion */
const MSG_PER_SEC = 30;
const MSG_BURST = 60;
/** arène sans dalle connectée : oubliée de la mémoire après ce délai */
const ARENA_DROP_MS = 90_000;
/** au-delà, une socket qui n'arrive pas à suivre saute des instantanés */
const MAX_BUFFERED = 256 * 1024;

interface Conn {
  ws: WebSocket;
  /** null = spectateur */
  playerId: string | null;
  tokens: number;
  lastRefill: number;
  violations: number;
  alive: boolean;
  missedPongs: number;
  rosterVersion: number;
  /** a sauté un instantané (deltas d'orbes perdus) : liste complète à renvoyer */
  orbsStale: boolean;
}

interface Room {
  sessionId: string;
  arena: Arena;
  conns: Set<Conn>;
  lastKeepAlive: number;
  /** pas d'écritures concurrentes de keep-alive */
  keepAliveInFlight: boolean;
  emptySince: number | null;
}

const rooms = new Map<string, Room>();
/** sessions fermées : une connexion lente ne doit pas ressusciter l'arène */
const closedSessions = new Set<string>();
let loop: NodeJS.Timeout | null = null;
let initialized = false;

// ---------------------------------------------------------------------------
// Salles
// ---------------------------------------------------------------------------

function roomFor(session: SessionRow): Room {
  let room = rooms.get(session.id);
  if (!room) {
    const config = slitherConfigOf(session);
    const arena = new Arena(session.id, { maxPlayers: config.maxPlayers, bots: config.bots });
    room = {
      sessionId: session.id,
      arena,
      conns: new Set(),
      lastKeepAlive: 0,
      keepAliveInFlight: false,
      emptySince: null,
    };
    rooms.set(session.id, room);
    liveArenas.set(session.id, arena);
    ensureLoop();
  }
  return room;
}

function dropRoom(room: Room): void {
  for (const conn of room.conns) {
    try {
      conn.ws.close(4000, 'session ended');
    } catch {
      // déjà fermée
    }
  }
  rooms.delete(room.sessionId);
  liveArenas.delete(room.sessionId);
  if (rooms.size === 0 && loop) {
    clearInterval(loop);
    loop = null;
  }
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
}

function connsOf(room: Room, playerId: string): Conn[] {
  return [...room.conns].filter((c) => c.playerId === playerId);
}

// ---------------------------------------------------------------------------
// Boucle de simulation
// ---------------------------------------------------------------------------

function ensureLoop(): void {
  if (loop) return;
  loop = setInterval(tickAll, 1000 / SL.TICK_HZ);
}

function tickAll(): void {
  const now = Date.now();
  for (const room of rooms.values()) {
    try {
      tickRoom(room, now);
    } catch (err) {
      // une arène en faute ne doit pas geler les autres
      console.error('[slitherbar-ws] tick en échec', err);
    }
  }
}

function tickRoom(room: Room, now: number): void {
  const arena = room.arena;
  const deaths = arena.step();
  for (const death of deaths) onDeath(room, death);

  // arène sans dalle : on garde un peu (rechargement), puis on oublie
  if (room.conns.size === 0) {
    room.emptySince ??= now;
    if (now - room.emptySince > ARENA_DROP_MS) {
      dropRoom(room);
      return;
    }
  } else {
    room.emptySince = null;
    // keep-alive en base tant qu'une dalle joueuse est connectée
    const hasPlayer = [...room.conns].some((c) => c.playerId !== null);
    if (hasPlayer && !room.keepAliveInFlight && now - room.lastKeepAlive > SLITHER_KEEPALIVE_MS) {
      room.keepAliveInFlight = true;
      room.lastKeepAlive = now;
      touchSlitherArena(room.sessionId)
        .catch((err) => console.error('[slitherbar-ws] keep-alive en échec', err))
        .finally(() => {
          room.keepAliveInFlight = false;
        });
    }
  }

  if (arena.tick % SL.SNAP_EVERY !== 0 || room.conns.size === 0) return;

  const ranked = arena.ranking();
  const shared = arena.sharedSnapshot(ranked);
  let rosterMsg: string | null = null;
  for (const conn of room.conns) {
    if (conn.ws.readyState !== WebSocket.OPEN) continue;
    if (conn.rosterVersion !== arena.rosterVersion) {
      rosterMsg ??= JSON.stringify({ t: 'ro', p: arena.roster() });
      send(conn.ws, rosterMsg);
      conn.rosterVersion = arena.rosterVersion;
    }
    // dalle à la traîne (Wi-Fi) : on saute un instantané plutôt que d'empiler.
    // Ses deltas d'orbes sont alors perdus : elle recevra la liste complète
    // (message 'ob') dès que sa file se sera vidée.
    if (conn.ws.bufferedAmount > MAX_BUFFERED) {
      conn.orbsStale = true;
      continue;
    }
    if (conn.orbsStale) {
      conn.orbsStale = false;
      send(conn.ws, { t: 'ob', orbs: arena.allOrbs() });
    }
    const slot = conn.playerId ? arena.slots.get(conn.playerId) ?? null : null;
    conn.ws.send(`{"t":"s",${shared},${arena.viewSnapshot(slot, ranked)}}`);
  }
}

function onDeath(room: Room, death: DeathEvent): void {
  const slot = death.slot;
  if (slot.bot) return;
  const killer = death.killer;
  const payload = JSON.stringify({
    t: 'd',
    score: death.score,
    kills: death.kills,
    ms: death.aliveMs,
    by: killer ? killer.pseudo : null,
    byBot: killer ? killer.bot : false,
  });
  for (const conn of connsOf(room, slot.id)) send(conn.ws, payload);
  if (death.score > SL.START_SCORE) void saveRecord(room, slot, death);
}

/** rang d'un score au classement du bar : 1 + pseudos strictement meilleurs */
async function rankOf(mode: string, score: number): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from('game_records')
    .select('id', { count: 'exact', head: true })
    .eq('mode', mode)
    .gt('score', score);
  if (error) throw error;
  return (count ?? 0) + 1;
}

/** record du bar : une ligne par pseudo, sa meilleure partie (game_records) */
async function saveRecord(room: Room, slot: Slot, death: DeathEvent): Promise<void> {
  try {
    const before = await bestRecord(SLITHER_RECORDS_MODE);
    const { improved, previous } = await upsertRecord({
      mode: SLITHER_RECORDS_MODE,
      pseudo: slot.pseudo,
      score: death.score,
      unit: 'pts',
      details: {
        skin: slot.skin,
        kills: death.kills,
        timeMs: death.aliveMs,
        sessionId: room.sessionId,
        // idempotence de l'upsert : une vie = une « manche »
        roundIndex: death.life,
      },
      sessionId: room.sessionId,
      device: slot.device,
    });
    const rank = await rankOf(SLITHER_RECORDS_MODE, death.score);
    const barRecord = improved && (before === null || death.score > before.score);
    for (const conn of connsOf(room, slot.id)) {
      send(conn.ws, { t: 'r', improved, previous, rank, barRecord });
    }
    if (improved) void broadcastTopic(SLITHER_RECORDS_TOPIC, 'sync', {}).catch(() => undefined);
  } catch (err) {
    console.error('[slitherbar-ws] record non enregistré', err);
  }
}

// ---------------------------------------------------------------------------
// Connexions
// ---------------------------------------------------------------------------

function rawToString(raw: RawData): string {
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (Array.isArray(raw)) return Buffer.concat(raw).toString('utf8');
  return Buffer.from(raw).toString('utf8');
}

function reject(conn: Conn): void {
  conn.violations += 1;
  if (conn.violations > MAX_VIOLATIONS) conn.ws.close(4008, 'too many invalid messages');
}

function takeToken(conn: Conn): boolean {
  const now = Date.now();
  conn.tokens = Math.min(MSG_BURST, conn.tokens + ((now - conn.lastRefill) / 1000) * MSG_PER_SEC);
  conn.lastRefill = now;
  if (conn.tokens < 1) return false;
  conn.tokens -= 1;
  return true;
}

function onMessage(room: Room, conn: Conn, raw: RawData, isBinary: boolean): void {
  if (isBinary) return reject(conn);
  const text = rawToString(raw);
  if (text.length > MAX_MESSAGE_CHARS) return reject(conn);
  if (!conn.playerId) return reject(conn);
  if (!takeToken(conn)) return reject(conn);
  let msg: { t?: unknown; a?: unknown; b?: unknown; k?: unknown };
  try {
    msg = JSON.parse(text) as typeof msg;
  } catch {
    return reject(conn);
  }
  if (!msg || typeof msg !== 'object') return reject(conn);

  if (msg.t === 'i') {
    const a = msg.a;
    if (typeof a !== 'number' || !Number.isInteger(a) || a < 0 || a >= SL.ANGLE_STEPS) return reject(conn);
    room.arena.setInput(conn.playerId, a, msg.b === 1);
    return;
  }
  if (msg.t === 'sp') {
    const k = msg.k;
    if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k >= SKIN_COUNT) return reject(conn);
    // trop tôt ou déjà en vie : sans conséquence (double appui)
    room.arena.requestSpawn(conn.playerId, k);
    return;
  }
  reject(conn);
}

async function acceptConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://x');
  const sessionId = url.searchParams.get('session') ?? '';
  const token = url.searchParams.get('token') ?? undefined;
  if (!UUID_RE.test(sessionId) || closedSessions.has(sessionId)) {
    ws.close(4004, 'unknown session');
    return;
  }
  const session = await loadSession(sessionId);
  if (!session || session.mode !== 'slitherbar' || isSlitherEnded(session)) {
    ws.close(4004, 'unknown session');
    return;
  }
  let playerId: string | null = null;
  let pseudo = '';
  let device = '';
  let skin = 0;
  if (token) {
    const player = await findPlayerByToken(sessionId, token);
    const seated = player ? seatedPlayer(session, player.id) : null;
    if (!player || !seated) {
      ws.close(4001, 'unknown player');
      return;
    }
    playerId = player.id;
    pseudo = seated.pseudo;
    device = seated.device;
    skin = seated.skin;
  }
  // le client a pu partir pendant les lectures en base, ou l'arène fermer
  if (ws.readyState !== WebSocket.OPEN || closedSessions.has(sessionId)) return;

  const room = roomFor(session);
  const arena = room.arena;
  const conn: Conn = {
    ws,
    playerId,
    tokens: MSG_BURST,
    lastRefill: Date.now(),
    violations: 0,
    alive: true,
    missedPongs: 0,
    rosterVersion: arena.rosterVersion,
    orbsStale: false,
  };
  if (playerId) {
    const slot = arena.ensureHuman(playerId, pseudo, device, skin);
    slot.conns += 1;
    conn.rosterVersion = arena.rosterVersion;
  }
  room.conns.add(conn);
  send(ws, {
    t: 'h',
    id: playerId,
    R: SL.WORLD_R,
    hz: SL.TICK_HZ,
    n: arena.tick,
    orbs: arena.allOrbs(),
    ro: arena.roster(),
    alive: playerId ? arena.slots.get(playerId)?.snake !== null : false,
  });

  ws.on('message', (raw, isBinary) => onMessage(room, conn, raw, isBinary));
  ws.on('pong', () => {
    conn.alive = true;
    conn.missedPongs = 0;
  });
  // deux pings sans pong : la dalle a disparu sans FIN (Wi-Fi, veille)
  const heartbeat = setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (!conn.alive) {
      conn.missedPongs += 1;
      if (conn.missedPongs >= 2) {
        ws.terminate();
        return;
      }
    }
    conn.alive = false;
    ws.ping();
  }, HEARTBEAT_MS);
  ws.on('close', () => {
    clearInterval(heartbeat);
    room.conns.delete(conn);
    if (conn.playerId) {
      const slot = room.arena.slots.get(conn.playerId);
      if (slot) slot.conns = Math.max(0, slot.conns - 1);
    }
  });
  ws.on('error', () => undefined);
}

// ---------------------------------------------------------------------------
// Événements de la machine à états
// ---------------------------------------------------------------------------

function bindFlowEvents(): void {
  onSlitherEvent('player_left', ({ sessionId, playerId }) => {
    const room = rooms.get(sessionId);
    if (!room) return;
    room.arena.removeHuman(playerId);
    for (const conn of connsOf(room, playerId)) conn.ws.close(4002, 'left');
  });

  onSlitherEvent('player_skin', ({ sessionId, playerId, skin }) => {
    const slot = rooms.get(sessionId)?.arena.slots.get(playerId);
    if (slot && !slot.snake && slot.skin !== skin) {
      slot.skin = skin;
      rooms.get(sessionId)!.arena.rosterVersion += 1;
    }
  });

  onSlitherEvent('session_ended', ({ sessionId }) => {
    closedSessions.add(sessionId);
    if (closedSessions.size > 500) closedSessions.clear();
    const room = rooms.get(sessionId);
    if (!room) return;
    for (const conn of room.conns) send(conn.ws, { t: 'bye' });
    dropRoom(room);
  });
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

export function initSlitherbarBridge(): void {
  if (initialized) return;
  initialized = true;

  // une entrée fait ~20 octets : tout dépassement est fermé par ws lui-même
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256, perMessageDeflate: false });
  registerWsPath(WS_PATH, wss);

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    acceptConnection(ws, req).catch((err) => {
      console.error('[slitherbar-ws] connexion refusée', err);
      try {
        ws.close(1011, 'server error');
      } catch {
        // déjà fermée
      }
    });
  });

  bindFlowEvents();
  console.log(`[ws] Slither Bar bridge ready on ${WS_PATH}`);
}
