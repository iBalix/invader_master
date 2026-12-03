/**
 * Machine à états de SLITHER BAR (arène ouverte entre les tables).
 *
 * Cycle d'une partie :
 *   création (le créateur entre, arène ouverte : 'playing')
 *   ─► les tables rejoignent et quittent quand elles veulent
 *   ─► end (plus personne, plus aucune dalle connectée depuis
 *      SLITHER_IDLE_MS, ou arrêt staff).
 *
 * Principes hérités du moteur (échecs, blackjack, Flappy Bar, Bar Invaders) :
 *   - salle (joueurs, hôte, invitations) dans runtime.slitherbar, toute
 *     mutation sous withSession ;
 *   - phase_ends_at porte l'échéance d'inactivité, repoussée par le
 *     keep-alive du pont tant qu'une dalle est en ligne ;
 *   - le broadcast 'sync' porte un SNAPSHOT complet de la vue publique.
 *
 * Ce qui est propre à ce jeu : la partie elle-même (serpents, orbes, morts)
 * tourne en mémoire dans le pont WebSocket (arena.ts), jamais en base. Les
 * records du bar sont écrits par le pont à chaque mort d'un humain.
 */

import crypto from 'crypto';
import { supabaseAdmin } from '../../config/supabase.js';
import {
  generatePlayerToken,
  insertSession,
  isAdvanceDue,
  listOpenSessions,
  loadPlayers,
  loadSession,
  markDirty,
  registerAdvancer,
  registerSyncPayload,
  validatePseudo,
  withSession,
} from '../engine.js';
import { broadcastTopic } from '../realtime.js';
import type { PlayerRow, SessionRow } from '../types.js';
import { emitSlitherEvent } from './slitherEvents.js';
import { SKIN_COUNT } from './slitherShared.js';
import { buildSlitherPublicState } from './slitherViews.js';
import {
  SLITHER_DEFAULT_BOTS,
  SLITHER_DEFAULT_PLAYERS,
  SLITHER_IDLE_MS,
  SLITHER_INVITE_COOLDOWN_MS,
  SLITHER_LOBBY_TOPIC,
  SLITHER_MAX_BOTS,
  SLITHER_MAX_PLAYERS,
  presentPlayers,
  slitherConfigOf,
  slitherStateOf,
  type SlitherConfig,
  type SlitherEndReason,
  type SlitherPlayer,
  type SlitherState,
} from './types.js';

function httpErr(message: string, httpStatus: number): Error {
  return Object.assign(new Error(message), { httpStatus });
}

function notifyLobby(): void {
  void broadcastTopic(SLITHER_LOBBY_TOPIC, 'sync', {}).catch(() => undefined);
}

function nowIso(): string {
  return new Date().toISOString();
}

function ensureSlither(session: SessionRow): void {
  if (session.mode !== 'slitherbar') throw httpErr('Session introuvable', 404);
}

export function isSlitherEnded(session: SessionRow): boolean {
  return session.status === 'end' || session.ended_at !== null;
}

function pushIdleDeadline(session: SessionRow): void {
  session.phase_started_at = nowIso();
  session.phase_ends_at = new Date(Date.now() + SLITHER_IDLE_MS).toISOString();
}

export function normSkin(skin: unknown): number {
  const n = Number(skin);
  return Number.isInteger(n) && n >= 0 && n < SKIN_COUNT ? n : 0;
}

function makePlayer(state: SlitherState, row: PlayerRow, skin: number): SlitherPlayer {
  state.joinCounter += 1;
  return {
    playerId: row.id,
    pseudo: row.pseudo,
    device: row.device,
    skin,
    joinedSeq: state.joinCounter,
    joinedAt: Date.now(),
    status: 'active',
  };
}

/**
 * Insert d'un joueur. Deux « Alex » dans la même arène sont acceptés (comme
 * à Bar Invaders) : suffixe technique sur pseudo_norm, pseudo affiché intact.
 */
async function insertSlitherPlayer(sessionId: string, pseudo: string, device: string): Promise<PlayerRow> {
  const validationError = validatePseudo(pseudo);
  if (validationError) throw httpErr(validationError, 400);
  const trimmed = pseudo.trim();
  for (let attempt = 0; attempt < 3; attempt++) {
    const norm =
      attempt === 0 ? trimmed.toLowerCase() : `${trimmed.toLowerCase()}~${crypto.randomBytes(3).toString('hex')}`;
    const { data, error } = await supabaseAdmin
      .from('game_players')
      .insert({
        session_id: sessionId,
        pseudo: trimmed,
        pseudo_norm: norm,
        device: device || 'unknown',
        player_token: generatePlayerToken(),
        bonuses: {},
        stats: {},
      })
      .select('*')
      .single();
    if (!error) return data as PlayerRow;
    if (!(`${error.message}`.includes('duplicate') || error.code === '23505')) throw error;
  }
  throw httpErr('error_player_already_exists', 409);
}

/** soft delete (jamais de DELETE dur) : le jeton cesse d'être reconnu */
async function removeSlitherPlayer(player: PlayerRow): Promise<void> {
  await supabaseAdmin
    .from('game_players')
    .update({ status: 'removed', pseudo_norm: `${player.pseudo_norm}:left:${player.id}` })
    .eq('id', player.id);
}

function closeArena(session: SessionRow, state: SlitherState, reason: SlitherEndReason): void {
  state.endReason = reason;
  session.status = 'end';
  session.ended_at = nowIso();
  session.phase_ends_at = null;
  markDirty(session);
  notifyLobby();
  emitSlitherEvent('session_ended', { sessionId: session.id });
}

// ---------------------------------------------------------------------------
// Création / join
// ---------------------------------------------------------------------------

export interface CreateSlitherInput {
  pseudo: string;
  device: string;
  skin?: unknown;
  maxPlayers?: unknown;
  bots?: unknown;
}

export async function createSlitherSession(
  input: CreateSlitherInput,
): Promise<{ session: SessionRow; player: PlayerRow }> {
  const validationError = validatePseudo(input.pseudo ?? '');
  if (validationError) throw httpErr(validationError, 400);
  const maxPlayers = input.maxPlayers === undefined || input.maxPlayers === null ? SLITHER_DEFAULT_PLAYERS : Number(input.maxPlayers);
  const bots = input.bots === undefined || input.bots === null ? SLITHER_DEFAULT_BOTS : Number(input.bots);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > SLITHER_MAX_PLAYERS) {
    throw httpErr('error_slither_bad_config', 400);
  }
  if (!Number.isInteger(bots) || bots < 0 || bots > SLITHER_MAX_BOTS) throw httpErr('error_slither_bad_config', 400);

  const config: SlitherConfig = { maxPlayers, bots, creatorPseudo: input.pseudo.trim() };
  const state: SlitherState = { hostPlayerId: '', players: {}, joinCounter: 0, inviteAt: null };
  const session = await insertSession({
    mode: 'slitherbar',
    status: 'playing',
    config,
    runtime: { slitherbar: state },
    phaseStartedAt: nowIso(),
    phaseEndsAt: new Date(Date.now() + SLITHER_IDLE_MS).toISOString(),
  });
  const player = await insertSlitherPlayer(session.id, input.pseudo, input.device);
  const committed = await withSession(session.id, async (s) => {
    const st = slitherStateOf(s);
    st.hostPlayerId = player.id;
    st.players[player.id] = makePlayer(st, player, normSkin(input.skin));
    s.started_at = nowIso();
    markDirty(s);
    return s;
  });
  notifyLobby();
  return { session: committed, player };
}

export async function joinSlitherSession(
  sessionId: string,
  pseudo: string,
  device: string,
  skin: unknown,
): Promise<{ session: SessionRow; player: PlayerRow }> {
  const existing = await loadSession(sessionId);
  if (!existing || existing.mode !== 'slitherbar') throw httpErr('Session introuvable', 404);
  if (isSlitherEnded(existing)) throw httpErr('error_slither_game_over', 409);

  // reprise par dalle : l'écran EST l'identité physique au bar (cf. Bar Invaders)
  const dev = (device || 'unknown').toUpperCase();
  if (dev !== 'UNKNOWN') {
    const seated = presentPlayers(slitherStateOf(existing)).find((p) => p.device.toUpperCase() === dev);
    if (seated) {
      const owner = (await loadPlayers(sessionId)).find((p) => p.id === seated.playerId);
      if (owner) {
        const fresh = await withSession(sessionId, async (s) => {
          const me = slitherStateOf(s).players[owner.id];
          const wanted = normSkin(skin);
          if (me && skin !== undefined && me.skin !== wanted) {
            me.skin = wanted;
            markDirty(s);
            emitSlitherEvent('player_skin', { sessionId, playerId: owner.id, skin: wanted });
          }
          return s;
        });
        return { session: fresh, player: owner };
      }
    }
  }

  const player = await insertSlitherPlayer(sessionId, pseudo, device);
  try {
    const session = await withSession(sessionId, async (s) => {
      ensureSlither(s);
      if (isSlitherEnded(s)) throw httpErr('error_slither_game_over', 409);
      const state = slitherStateOf(s);
      const present = presentPlayers(state);
      if (present.length >= slitherConfigOf(s).maxPlayers) throw httpErr('error_slither_full', 409);
      if (dev !== 'UNKNOWN' && present.some((p) => p.device.toUpperCase() === dev)) {
        throw httpErr('error_slither_device_seated', 409);
      }
      state.players[player.id] = makePlayer(state, player, normSkin(skin));
      pushIdleDeadline(s);
      markDirty(s);
      return s;
    });
    notifyLobby();
    return { session, player };
  } catch (err) {
    await removeSlitherPlayer(player).catch(() => undefined);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Actions joueur
// ---------------------------------------------------------------------------

export type SlitherPlayerAction = 'leave' | 'invite';

export async function slitherPlayerAction(
  sessionId: string,
  player: PlayerRow,
  action: SlitherPlayerAction,
): Promise<SessionRow> {
  return withSession(sessionId, async (s) => {
    ensureSlither(s);
    const state = slitherStateOf(s);
    const me = state.players[player.id];
    if (!me || me.status === 'left') throw httpErr('error_slither_not_seated', 403);

    if (action === 'leave') {
      if (isSlitherEnded(s)) return s;
      me.status = 'left';
      await removeSlitherPlayer(player).catch(() => undefined);
      emitSlitherEvent('player_left', { sessionId, playerId: player.id });
      if (state.hostPlayerId === player.id) {
        state.hostPlayerId = presentPlayers(state)[0]?.playerId ?? '';
      }
      if (presentPlayers(state).length === 0) {
        closeArena(s, state, 'empty');
        return s;
      }
      markDirty(s);
      notifyLobby();
      return s;
    }

    // invitation générale : bandeau sur toutes les dalles hors partie
    if (isSlitherEnded(s)) throw httpErr('error_slither_game_over', 409);
    const now = Date.now();
    if (state.inviteAt !== null && now - state.inviteAt < SLITHER_INVITE_COOLDOWN_MS) {
      throw httpErr('error_slither_invite_cooldown', 429);
    }
    state.inviteAt = now;
    markDirty(s);
    void broadcastTopic('tables:invites', 'invite', {
      game: 'slitherbar',
      sessionId: s.id,
      pseudo: me.pseudo,
      at: now,
    }).catch(() => undefined);
    return s;
  });
}

/**
 * Keep-alive du pont : une dalle est en ligne, l'arène ne doit pas expirer.
 * Une écriture par minute au plus (SLITHER_KEEPALIVE_MS côté pont).
 */
export async function touchSlitherArena(sessionId: string): Promise<void> {
  await withSession(sessionId, async (s) => {
    if (s.mode !== 'slitherbar' || isSlitherEnded(s)) return s;
    pushIdleDeadline(s);
    markDirty(s);
    return s;
  });
}

/** action staff (console /api/game) : terminer l'arène */
export async function slitherGmAction(sessionId: string, action: string): Promise<SessionRow> {
  if (action !== 'terminate') throw httpErr(`Action inconnue pour une arène Slither Bar: ${action}`, 400);
  return withSession(sessionId, async (session) => {
    ensureSlither(session);
    if (isSlitherEnded(session)) return session;
    closeArena(session, slitherStateOf(session), 'terminated');
    return session;
  });
}

/**
 * Arènes ouvertes du bar. Une arène dont l'échéance d'inactivité est passée
 * est fermée au passage : le balayage de fond est coupé en staging
 * (BACKGROUND_JOBS=off), le lobby ne doit pas lister des arènes fantômes.
 */
export async function listOpenSlitherSessions(): Promise<SessionRow[]> {
  const sessions = await listOpenSessions('slitherbar', 30);
  const open: SessionRow[] = [];
  for (const s of sessions) {
    if (isAdvanceDue(s)) {
      const fresh = await withSession(s.id, async (x) => x).catch(() => null);
      if (fresh && !isSlitherEnded(fresh)) open.push(fresh);
      continue;
    }
    open.push(s);
  }
  return open;
}

/** joueur assis dans l'arène (pour le pont : skin à la connexion) */
export function seatedPlayer(session: SessionRow, playerId: string): SlitherPlayer | null {
  const p = slitherStateOf(session).players[playerId];
  return p && p.status !== 'left' ? p : null;
}

// ---------------------------------------------------------------------------
// Transitions automatiques
// ---------------------------------------------------------------------------

function slitherAdvance(session: SessionRow): boolean {
  if (isSlitherEnded(session)) return false;
  // échéance d'inactivité : plus aucune dalle depuis SLITHER_IDLE_MS
  closeArena(session, slitherStateOf(session), 'idle');
  return true;
}

registerAdvancer('slitherbar', slitherAdvance);

/** snapshot complet dans le signal 'sync' (cf. Bar Invaders) */
registerSyncPayload('slitherbar', (session) => ({ snapshot: buildSlitherPublicState(session) }));
