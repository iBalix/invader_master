/**
 * Pont WebSocket Bar-Man (/ws/barman) : miroir de l'écran du master sur le slave.
 *
 * Bar-Man tourne sur le PC master d'une table. La dalle du slave peut basculer
 * sur l'image du master par DDC (agent/tables/WebCall.ps1), mais ce chemin
 * dépend de scripts posés à la main sur chaque PC. Ce pont est le second
 * chemin, purement logiciel : le master envoie ~20 fois par seconde l'état à
 * dessiner (positions, verres, scores, calques du lobby), le slave le redessine
 * avec le même moteur de rendu. Les deux écrans montrent donc la même partie,
 * même sans la bascule matérielle.
 *
 * Rôle volontairement étroit :
 *   - une "salle" par table (TABLExx), un seul master, des slaves ;
 *   - master -> slaves : les messages sont relayés tels quels, le dernier de
 *     chaque type est gardé pour qu'un slave qui (re)arrive s'affiche aussitôt ;
 *   - slave -> master : seul {"t":"quit"} passe (bouton « Quitter » du lobby
 *     touché sur la dalle du slave) ; le master décide s'il l'accepte.
 * Rien n'est écrit en base, rien n'est décidé ici.
 *
 * Accès : l'URL porte table, role et order. La connexion n'est acceptée que si
 * `order` est l'ordre de lancement VIVANT de cette table et qu'il porte un jeu
 * web dupliqué. Hors partie de Bar-Man, personne ne peut pousser une image sur
 * le slave d'une table.
 */

import type { IncomingMessage } from 'http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { getLiveOrderFor, webPathOf } from '../services/tableLaunch.js';
import { registerWsPath } from './upgrade-router.js';

const WS_PATH = '/ws/barman';
const TABLE_RE = /^TABLE\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** une image fait ~2 Ko (dont les 851 cases de verres) */
const MAX_MESSAGE_CHARS = 32_000;
/** seau à jetons du master : 20 images/s + calques, avec de la marge */
const MASTER_PER_SEC = 40;
const MASTER_BURST = 80;
const SLAVE_PER_SEC = 2;
const MAX_VIOLATIONS = 50;
const HEARTBEAT_MS = 15_000;
/** l'ordre est revérifié de temps en temps : une partie finie ferme la salle */
const ORDER_RECHECK_MS = 30_000;

type Role = 'master' | 'slave';

interface Conn {
  ws: WebSocket;
  role: Role;
  tokens: number;
  lastRefill: number;
  violations: number;
  alive: boolean;
}

interface Room {
  tableId: string;
  orderId: string;
  master: Conn | null;
  slaves: Set<Conn>;
  /** dernier message de chaque type ('f' image, 'u' calques) */
  last: Map<string, string>;
  checkedAt: number;
}

const rooms = new Map<string, Room>();

async function orderIsLive(tableId: string, orderId: string): Promise<boolean> {
  const order = await getLiveOrderFor(`${tableId}-1`);
  return !!order && order.id === orderId && order.status === 'dispatched' && !!webPathOf(order);
}

function take(conn: Conn): boolean {
  const now = Date.now();
  const rate = conn.role === 'master' ? MASTER_PER_SEC : SLAVE_PER_SEC;
  const burst = conn.role === 'master' ? MASTER_BURST : SLAVE_PER_SEC * 2;
  conn.tokens = Math.min(burst, conn.tokens + ((now - conn.lastRefill) / 1000) * rate);
  conn.lastRefill = now;
  if (conn.tokens < 1) return false;
  conn.tokens -= 1;
  return true;
}

function violation(conn: Conn): void {
  conn.violations += 1;
  if (conn.violations > MAX_VIOLATIONS) conn.ws.close(4408, 'trop de messages');
}

function send(conn: Conn, data: string): void {
  if (conn.ws.readyState === WebSocket.OPEN) conn.ws.send(data);
}

function closeRoom(room: Room, code: number, reason: string): void {
  room.master?.ws.close(code, reason);
  for (const s of room.slaves) s.ws.close(code, reason);
  rooms.delete(room.tableId);
}

function onMessage(room: Room, conn: Conn, raw: RawData): void {
  const text = raw.toString();
  if (text.length > MAX_MESSAGE_CHARS || !take(conn)) {
    violation(conn);
    return;
  }
  let type: string | undefined;
  try {
    type = (JSON.parse(text) as { t?: unknown }).t as string | undefined;
  } catch {
    violation(conn);
    return;
  }
  if (conn.role === 'master') {
    if (type !== 'f' && type !== 'u') {
      violation(conn);
      return;
    }
    room.last.set(type, text);
    for (const s of room.slaves) send(s, text);
    // revérification paresseuse de l'ordre, au fil des images
    if (Date.now() - room.checkedAt > ORDER_RECHECK_MS) {
      room.checkedAt = Date.now();
      void orderIsLive(room.tableId, room.orderId).then((ok) => {
        if (!ok && rooms.get(room.tableId) === room) closeRoom(room, 4410, 'partie terminee');
      });
    }
    return;
  }
  // slave : seule la demande de sortie du lobby remonte au master
  if (type === 'quit' && room.master) send(room.master, '{"t":"quit"}');
  else violation(conn);
}

async function onConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
  // NE JAMAIS logger req.url
  const url = new URL(req.url ?? '/', 'http://x');
  const tableId = (url.searchParams.get('table') ?? '').toUpperCase();
  const role = url.searchParams.get('role') as Role | null;
  const orderId = url.searchParams.get('order') ?? '';
  if (!TABLE_RE.test(tableId) || (role !== 'master' && role !== 'slave') || !UUID_RE.test(orderId)) {
    ws.close(4400, 'parametres invalides');
    return;
  }
  // messages arrivés pendant la vérification de l'ordre : ignorés
  let ok = false;
  try {
    ok = await orderIsLive(tableId, orderId);
  } catch {
    ok = false;
  }
  if (!ok) {
    ws.close(4403, 'aucune partie de Bar-Man en cours sur cette table');
    return;
  }
  if (ws.readyState !== WebSocket.OPEN) return;

  let room = rooms.get(tableId);
  if (room && room.orderId !== orderId) {
    // nouvelle partie sur la table : l'ancienne salle est périmée
    closeRoom(room, 4410, 'nouvelle partie');
    room = undefined;
  }
  if (!room) {
    room = { tableId, orderId, master: null, slaves: new Set(), last: new Map(), checkedAt: Date.now() };
    rooms.set(tableId, room);
  }
  const conn: Conn = { ws, role, tokens: role === 'master' ? MASTER_BURST : 2, lastRefill: Date.now(), violations: 0, alive: true };
  const theRoom = room;

  if (role === 'master') {
    // un seul master : un rechargement de page remplace l'ancienne connexion
    theRoom.master?.ws.close(4409, 'remplace');
    theRoom.master = conn;
  } else {
    theRoom.slaves.add(conn);
    // le slave s'affiche tout de suite avec la dernière image connue
    for (const type of ['u', 'f']) {
      const last = theRoom.last.get(type);
      if (last) send(conn, last);
    }
  }

  ws.on('message', (raw) => onMessage(theRoom, conn, raw));
  ws.on('pong', () => {
    conn.alive = true;
  });
  ws.on('close', () => {
    if (theRoom.master === conn) theRoom.master = null;
    theRoom.slaves.delete(conn);
    if (!theRoom.master && theRoom.slaves.size === 0 && rooms.get(tableId) === theRoom) rooms.delete(tableId);
  });
}

export function initBarmanBridge(): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_CHARS * 2 });
  registerWsPath(WS_PATH, wss);
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    void onConnection(ws, req);
  });
  // battement : une socket morte (wifi coupé) est fermée au lieu de traîner
  setInterval(() => {
    for (const room of rooms.values()) {
      for (const conn of [room.master, ...room.slaves]) {
        if (!conn) continue;
        if (!conn.alive) {
          conn.ws.terminate();
          continue;
        }
        conn.alive = false;
        try {
          conn.ws.ping();
        } catch {
          /* déjà fermée */
        }
      }
    }
  }, HEARTBEAT_MS).unref();
  console.log(`[barman] pont WebSocket prêt sur ${WS_PATH}`);
}
