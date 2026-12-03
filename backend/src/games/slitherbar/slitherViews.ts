/**
 * Vues Slither Bar : ce que voient les dalles hors de l'arène (lobby, salle).
 * Jamais exposés : les player_token et le pseudo du créateur dans la config.
 * L'état en direct (meneur, serpents en vie) vient de la mémoire du pont
 * quand l'arène tourne dans ce process.
 */

import type { PlayerRow, SessionRow } from '../types.js';
import { arenaLiveInfo, type ArenaLiveInfo } from './slitherEvents.js';
import {
  presentPlayers,
  slitherConfigOf,
  slitherStateOf,
  type SlitherConfig,
  type SlitherEndReason,
} from './types.js';

export type SlitherSessionStatus = 'playing' | 'end';

export interface SlitherPlayerView {
  playerId: string;
  pseudo: string;
  device: string;
  skin: number;
  joinedSeq: number;
  isHost: boolean;
}

export interface SlitherPublicState {
  id: string;
  joinCode: string;
  mode: 'slitherbar';
  status: SlitherSessionStatus;
  v: number;
  serverNow: number;
  phaseEndsAt: number | null;
  config: Omit<SlitherConfig, 'creatorPseudo'>;
  hostPlayerId: string;
  players: SlitherPlayerView[];
  live: ArenaLiveInfo | null;
  ended: boolean;
  endReason: SlitherEndReason | null;
}

export interface SlitherYou {
  playerId: string;
  pseudo: string;
  skin: number;
  isHost: boolean;
}

export interface SlitherLobbyItem {
  sessionId: string;
  joinCode: string;
  status: 'playing';
  pseudos: string[];
  playerCount: number;
  maxPlayers: number;
  bots: number;
  joinable: boolean;
  leader: { pseudo: string; score: number } | null;
  createdAt: string;
}

function statusOf(session: SessionRow): SlitherSessionStatus {
  return session.ended_at || session.status === 'end' ? 'end' : 'playing';
}

export function buildSlitherPublicState(session: SessionRow): SlitherPublicState {
  const state = slitherStateOf(session);
  const { creatorPseudo: _omit, ...config } = slitherConfigOf(session);
  void _omit;
  const status = statusOf(session);
  return {
    id: session.id,
    joinCode: session.join_code,
    mode: 'slitherbar',
    status,
    v: session.state_version,
    serverNow: Date.now(),
    phaseEndsAt: session.phase_ends_at ? Date.parse(session.phase_ends_at) : null,
    config,
    hostPlayerId: state.hostPlayerId,
    players: presentPlayers(state).map((p) => ({
      playerId: p.playerId,
      pseudo: p.pseudo,
      device: p.device,
      skin: p.skin,
      joinedSeq: p.joinedSeq,
      isHost: p.playerId === state.hostPlayerId,
    })),
    live: status === 'playing' ? arenaLiveInfo(session.id) : null,
    ended: status === 'end',
    endReason: state.endReason ?? null,
  };
}

export function buildSlitherYou(session: SessionRow, player: PlayerRow): SlitherYou | null {
  const state = slitherStateOf(session);
  const me = state.players[player.id];
  if (!me || me.status === 'left') return null;
  return { playerId: me.playerId, pseudo: me.pseudo, skin: me.skin, isHost: state.hostPlayerId === me.playerId };
}

export function buildSlitherLobbyItem(session: SessionRow): SlitherLobbyItem {
  const state = slitherStateOf(session);
  const config = slitherConfigOf(session);
  const present = presentPlayers(state);
  return {
    sessionId: session.id,
    joinCode: session.join_code,
    status: 'playing',
    pseudos: present.map((p) => p.pseudo),
    playerCount: present.length,
    maxPlayers: config.maxPlayers,
    bots: config.bots,
    joinable: statusOf(session) === 'playing' && present.length < config.maxPlayers,
    leader: arenaLiveInfo(session.id)?.leader ?? null,
    createdAt: session.created_at,
  };
}
