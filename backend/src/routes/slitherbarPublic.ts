/**
 * Routes publiques de Slither Bar (dalles tactiles, sans auth).
 * Montées sur /public/slitherbar (AVANT le CORS restrictif, comme les autres
 * jeux des tables).
 *
 * Le HTTP porte le cycle de vie de l'arène (création, join, départ,
 * invitation) et le classement du bar. La partie elle-même passe par le
 * WebSocket /ws/slitherbar (slitherbar-bridge), qui fait aussi foi pour les
 * records. Un spectateur n'a aucune inscription : GET /state sans
 * playerToken renvoie la vue publique.
 */

import { Router } from 'express';
import { findPlayerByToken, loadSession, withSession, isAdvanceDue } from '../games/engine.js';
// import à effet de bord indispensable : enregistre l'advancer 'slitherbar'
import {
  createSlitherSession,
  joinSlitherSession,
  listOpenSlitherSessions,
  slitherPlayerAction,
  type SlitherPlayerAction,
} from '../games/slitherbar/slitherFlow.js';
import {
  buildSlitherLobbyItem,
  buildSlitherPublicState,
  buildSlitherYou,
} from '../games/slitherbar/slitherViews.js';
import { SLITHER_RECORDS_MODE } from '../games/slitherbar/types.js';
import { listRecords } from '../games/records.js';
import type { SessionRow } from '../games/types.js';

export const slitherbarPublicRoutes = Router();

function httpError(res: Parameters<Parameters<typeof slitherbarPublicRoutes.get>[1]>[1], err: unknown): void {
  const status = (err as { httpStatus?: number }).httpStatus ?? 500;
  const message = err instanceof Error ? err.message : 'Erreur interne';
  if (status >= 500) console.error('[slitherPublic]', err);
  res.status(status).json({ status: 'error', message });
}

const ACTIONS = new Set<SlitherPlayerAction>(['leave', 'invite']);

function ensureSlither(session: SessionRow | null): SessionRow {
  if (!session || session.mode !== 'slitherbar') {
    throw Object.assign(new Error('Session introuvable'), { httpStatus: 404 });
  }
  return session;
}

function deviceOf(req: { header(name: string): string | undefined }, body?: { device?: string }): string {
  const fromBody = body?.device?.trim();
  if (fromBody) return fromBody.slice(0, 32);
  const fromHeader = req.header('x-hostname')?.trim();
  return fromHeader ? fromHeader.slice(0, 32) : 'unknown';
}

/** échéance d'inactivité dépassée : la fermeture s'applique avant de répondre */
async function freshen(session: SessionRow): Promise<SessionRow> {
  return isAdvanceDue(session) ? withSession(session.id, async (s) => s) : session;
}

/** Lobby : arènes ouvertes, les plus récentes d'abord */
slitherbarPublicRoutes.get('/sessions', async (_req, res) => {
  try {
    const sessions = await listOpenSlitherSessions();
    const items = sessions.map(buildSlitherLobbyItem).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ status: 'success', items });
  } catch (err) {
    httpError(res, err);
  }
});

/** Création d'une arène (le créateur y entre, hôte de la salle) */
slitherbarPublicRoutes.post('/sessions', async (req, res) => {
  try {
    const body = req.body as { pseudo?: string; device?: string; skin?: unknown; maxPlayers?: unknown; bots?: unknown };
    const { session, player } = await createSlitherSession({
      pseudo: body.pseudo ?? '',
      device: deviceOf(req, body),
      skin: body.skin,
      maxPlayers: body.maxPlayers,
      bots: body.bots,
    });
    res.json({
      status: 'success',
      data: {
        sessionId: session.id,
        joinCode: session.join_code,
        playerToken: player.player_token,
        state: buildSlitherPublicState(session),
        you: buildSlitherYou(session, player),
      },
    });
  } catch (err) {
    httpError(res, err);
  }
});

/** Classement général du bar (Hall of Fame), toutes arènes confondues */
slitherbarPublicRoutes.get('/records', async (req, res) => {
  try {
    const raw = Number(req.query.limit ?? 10);
    const limit = Number.isInteger(raw) ? Math.min(50, Math.max(1, raw)) : 10;
    const items = await listRecords(SLITHER_RECORDS_MODE, limit);
    res.json({ status: 'success', items });
  } catch (err) {
    httpError(res, err);
  }
});

/** État de la salle (vue publique) + bloc "you" si playerToken fourni */
slitherbarPublicRoutes.get('/:idOrCode/state', async (req, res) => {
  try {
    const session = await freshen(ensureSlither(await loadSession(req.params.idOrCode)));
    const token = (req.query.playerToken as string) || undefined;
    const player = await findPlayerByToken(session.id, token);
    res.json({
      status: 'success',
      data: { state: buildSlitherPublicState(session), you: player ? buildSlitherYou(session, player) : null },
    });
  } catch (err) {
    httpError(res, err);
  }
});

/** Rejoindre l'arène (pseudo + skin), ou reprise par jeton */
slitherbarPublicRoutes.post('/:idOrCode/join', async (req, res) => {
  try {
    const session = ensureSlither(await loadSession(req.params.idOrCode));
    const body = req.body as { pseudo?: string; device?: string; skin?: unknown; playerToken?: string };
    if (body.playerToken) {
      const existing = await findPlayerByToken(session.id, body.playerToken);
      if (!existing) {
        res.status(401).json({ status: 'error', message: 'error_unknown_player' });
        return;
      }
      const fresh = await freshen(session);
      res.json({
        status: 'success',
        data: {
          playerToken: existing.player_token,
          sessionId: fresh.id,
          state: buildSlitherPublicState(fresh),
          you: buildSlitherYou(fresh, existing),
        },
      });
      return;
    }
    const { session: committed, player } = await joinSlitherSession(
      session.id,
      body.pseudo ?? '',
      deviceOf(req, body),
      body.skin,
    );
    res.json({
      status: 'success',
      data: {
        playerToken: player.player_token,
        sessionId: committed.id,
        state: buildSlitherPublicState(committed),
        you: buildSlitherYou(committed, player),
      },
    });
  } catch (err) {
    httpError(res, err);
  }
});

/** Actions de salle : quitter l'arène, inviter tout le bar */
slitherbarPublicRoutes.post('/:idOrCode/action', async (req, res) => {
  try {
    const session = ensureSlither(await loadSession(req.params.idOrCode));
    const body = req.body as { playerToken?: string; action?: string };
    const player = await findPlayerByToken(session.id, body.playerToken);
    if (!player) {
      res.status(401).json({ status: 'error', message: 'error_unknown_player' });
      return;
    }
    if (!body.action || !ACTIONS.has(body.action as SlitherPlayerAction)) {
      res.status(400).json({ status: 'error', message: 'Action inconnue' });
      return;
    }
    const committed = await slitherPlayerAction(session.id, player, body.action as SlitherPlayerAction);
    res.json({
      status: 'success',
      data: { state: buildSlitherPublicState(committed), you: buildSlitherYou(committed, player) },
    });
  } catch (err) {
    httpError(res, err);
  }
});
