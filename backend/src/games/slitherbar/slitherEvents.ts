/**
 * Slither Bar — bus d'événements entre la machine à états (slitherFlow) et le
 * pont WebSocket (slitherbar-bridge), plus le registre des arènes vivantes.
 *
 * Module NEUTRE : importé par les deux, il n'importe aucun des deux (sinon
 * cycle d'import). Les routes REST y lisent aussi l'état en direct des arènes
 * (meneur, serpents en vie) pour décorer le lobby, sans toucher à la base.
 */

import { EventEmitter } from 'events';
import type { Arena } from './arena.js';

export interface SlitherEvents {
  /** un joueur quitte l'arène (bouton Quitter) : son serpent disparaît */
  player_left: { sessionId: string; playerId: string };
  /** un joueur change de skin depuis le lobby de la salle */
  player_skin: { sessionId: string; playerId: string; skin: number };
  /** la partie est fermée : le pont coupe les sockets et oublie l'arène */
  session_ended: { sessionId: string };
}

const bus = new EventEmitter();
bus.setMaxListeners(20);

export function emitSlitherEvent<K extends keyof SlitherEvents>(name: K, payload: SlitherEvents[K]): void {
  bus.emit(name, payload);
}

export function onSlitherEvent<K extends keyof SlitherEvents>(name: K, fn: (payload: SlitherEvents[K]) => void): void {
  bus.on(name, fn);
}

/** arènes vivantes en mémoire, par session (alimenté par le pont) */
export const liveArenas = new Map<string, Arena>();

export interface ArenaLiveInfo {
  /** serpents humains en vie */
  alive: number;
  /** humains connectés */
  online: number;
  bots: number;
  leader: { pseudo: string; score: number } | null;
}

export function arenaLiveInfo(sessionId: string): ArenaLiveInfo | null {
  const arena = liveArenas.get(sessionId);
  if (!arena) return null;
  let alive = 0;
  let online = 0;
  let bots = 0;
  for (const slot of arena.slots.values()) {
    if (slot.bot) {
      bots += 1;
      continue;
    }
    if (slot.conns > 0) online += 1;
    if (slot.snake) alive += 1;
  }
  const top = arena.ranking()[0];
  return {
    alive,
    online,
    bots,
    leader: top ? { pseudo: top.slot.pseudo, score: Math.floor(top.score) } : null,
  };
}
