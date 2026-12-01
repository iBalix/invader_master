/**
 * Types Slither Bar côté dalles : miroir des vues du backend
 * (backend/src/games/slitherbar/slitherViews.ts) et des messages du pont
 * WebSocket (backend/src/websocket/slitherbar-bridge.ts).
 */

import type { BarRecordItem } from '../../flappybar/lib/flapTypes';

export type { BarRecordItem };

export interface SlitherPlayerView {
  playerId: string;
  pseudo: string;
  device: string;
  skin: number;
  joinedSeq: number;
  isHost: boolean;
}

export interface SlitherLiveInfo {
  alive: number;
  online: number;
  bots: number;
  leader: { pseudo: string; score: number } | null;
}

export interface SlitherPublicState {
  id: string;
  joinCode: string;
  mode: 'slitherbar';
  status: 'playing' | 'end';
  v: number;
  serverNow: number;
  phaseEndsAt: number | null;
  config: { maxPlayers: number; bots: number };
  hostPlayerId: string;
  players: SlitherPlayerView[];
  live: SlitherLiveInfo | null;
  ended: boolean;
  endReason: 'idle' | 'empty' | 'terminated' | null;
}

export interface SlitherYou {
  playerId: string;
  pseudo: string;
  skin: number;
  isHost: boolean;
}

export interface SlitherStateResponse {
  state: SlitherPublicState;
  you: SlitherYou | null;
}

export interface SlitherJoinResponse extends SlitherStateResponse {
  sessionId: string;
  playerToken: string;
}

export interface SlitherCreateResponse extends SlitherJoinResponse {
  joinCode: string;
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

export interface CreateSlitherInput {
  pseudo: string;
  skin: number;
  maxPlayers: number;
  bots: number;
}

export type SlitherAction = 'leave' | 'invite';

/* ---------- WebSocket /ws/slitherbar ---------- */

/** [id, pseudo, skin, device, bot 0|1, best] */
export type RosterEntry = [string, string, number, string, number, number];

export interface WsHello {
  t: 'h';
  id: string | null;
  R: number;
  hz: number;
  n: number;
  orbs: number[];
  ro: RosterEntry[];
  alive: boolean;
}

export interface WsMe {
  alive: boolean;
  x: number;
  y: number;
  score: number;
  kills: number;
  rank: number;
  boost: boolean;
  best: number;
}

export interface WsSnapshot {
  t: 's';
  n: number;
  ao: number[];
  do: number[];
  ids: string[];
  mm: number[];
  top: Array<[string, number]>;
  sn: number[][];
  me: WsMe | null;
  cx: number;
  cy: number;
}

export interface WsDeath {
  t: 'd';
  score: number;
  kills: number;
  ms: number;
  by: string | null;
  byBot: boolean;
}

export interface WsRecord {
  t: 'r';
  improved: boolean;
  previous: number | null;
  rank: number;
  barRecord: boolean;
}
