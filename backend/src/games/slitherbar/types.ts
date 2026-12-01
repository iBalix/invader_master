/**
 * Slither Bar — types du module et réglages de salle.
 *
 * Ce qui vit en base (game_sessions.runtime.slitherbar) : la liste des
 * joueurs de l'arène (pseudo, table, skin), l'hôte, l'anti-spam des
 * invitations. Ce qui vit en mémoire (arena.ts) : la simulation elle-même,
 * qui n'a rien à faire en base (20 pas par seconde). Railway tourne en
 * instance unique : un redémarrage repart d'une arène neuve, les joueurs
 * gardent leur place et renaissent.
 *
 * Statuts de session : 'playing' (arène ouverte, on entre et on sort quand
 * on veut) | 'end'. Pas de 4e statut, pour la même raison que les autres jeux
 * des tables (bundle en cache sur les dalles en kiosque).
 */

import type { SessionRow } from '../types.js';

/** plafond dur d'humains par arène (10 tables x 2 dalles, avec de la marge) */
export const SLITHER_MAX_PLAYERS = 16;
export const SLITHER_DEFAULT_PLAYERS = 12;
/** bots au plus (ils s'effacent quand les tables arrivent) */
export const SLITHER_MAX_BOTS = 10;
export const SLITHER_DEFAULT_BOTS = 6;
/**
 * Arène sans aucune dalle connectée depuis ce délai : la partie est fermée.
 * Repoussé par le pont tant qu'une dalle est en ligne (keep-alive).
 */
export const SLITHER_IDLE_MS = 5 * 60_000;
/** cadence du keep-alive (écriture en base) tant qu'une dalle est connectée */
export const SLITHER_KEEPALIVE_MS = 60_000;
export const SLITHER_INVITE_COOLDOWN_MS = 45_000;
export const SLITHER_LOBBY_TOPIC = 'slitherbar:lobby';
export const SLITHER_RECORDS_TOPIC = 'slitherbar:records';
export const SLITHER_RECORDS_MODE = 'slitherbar';

export interface SlitherConfig {
  maxPlayers: number;
  bots: number;
  /** jamais exposé en vue publique */
  creatorPseudo: string;
}

export type SlitherPlayerStatus = 'active' | 'left';

export interface SlitherPlayer {
  playerId: string;
  pseudo: string;
  device: string;
  skin: number;
  joinedSeq: number;
  joinedAt: number;
  status: SlitherPlayerStatus;
}

export type SlitherEndReason = 'idle' | 'empty' | 'terminated';

export interface SlitherState {
  hostPlayerId: string;
  players: Record<string, SlitherPlayer>;
  joinCounter: number;
  inviteAt: number | null;
  endReason?: SlitherEndReason;
}

export function slitherStateOf(session: SessionRow): SlitherState {
  const state = (session.runtime as { slitherbar?: SlitherState }).slitherbar;
  if (!state) throw Object.assign(new Error('Session sans état slitherbar'), { httpStatus: 500 });
  return state;
}

export function slitherConfigOf(session: SessionRow): SlitherConfig {
  return session.config as unknown as SlitherConfig;
}

export function presentPlayers(state: SlitherState): SlitherPlayer[] {
  return Object.values(state.players)
    .filter((p) => p.status !== 'left')
    .sort((a, b) => a.joinedSeq - b.joinedSeq);
}
