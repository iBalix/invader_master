/**
 * Routes publiques de Snake & Shots (dalles tactiles, sans auth), montées sur
 * /public/snakeshots. Pas de session : une partie signée au début, la
 * validation d'un record à la fin (cf. games/snakeshots/snakeFlow.ts).
 *
 *   POST /deal              { mode }                              -> { seed, ticket }
 *   POST /records           { mode, seed, ticket, log, pseudo }   -> { score, improved, previous, best, rank }
 *   GET  /:mode/records     ?limit=10 -> classement du bar (meilleur score d'abord)
 *
 * GET /:mode/records suit la convention de useBarRecords('snakeshots/<mode>')
 * et du panneau BarRecordsPanel des tables.
 */

import { Router, type Request, type Response } from 'express';
import { listRecords } from '../games/records.js';
import { isSnakeMode, issueDeal, snakeRecordsMode, submitSnakeRecord } from '../games/snakeshots/snakeFlow.js';

export const snakeshotsPublicRoutes = Router();

function httpError(res: Response, err: unknown): void {
  const status = (err as { httpStatus?: number }).httpStatus ?? 500;
  const message = err instanceof Error ? err.message : 'Erreur interne';
  if (status >= 500) console.error('[snakeshotsPublic]', err);
  res.status(status).json({ status: 'error', message });
}

function deviceOf(req: Request): string {
  const fromHeader = req.header('x-hostname')?.trim();
  return fromHeader ? fromHeader.slice(0, 32) : 'unknown';
}

snakeshotsPublicRoutes.post('/deal', (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    res.json({ status: 'success', data: issueDeal(body.mode) });
  } catch (err) {
    httpError(res, err);
  }
});

snakeshotsPublicRoutes.post('/records', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data = await submitSnakeRecord({
      mode: body.mode,
      seed: Number(body.seed),
      ticket: typeof body.ticket === 'string' ? body.ticket : '',
      log: body.log,
      pseudo: body.pseudo,
      device: deviceOf(req),
    });
    res.json({ status: 'success', data });
  } catch (err) {
    httpError(res, err);
  }
});

snakeshotsPublicRoutes.get('/:mode/records', async (req, res) => {
  try {
    const mode = req.params.mode;
    if (!isSnakeMode(mode)) {
      res.status(404).json({ status: 'error', message: 'Mode inconnu' });
      return;
    }
    const raw = Number(req.query.limit ?? 10);
    const limit = Number.isInteger(raw) ? Math.min(50, Math.max(1, raw)) : 10;
    const items = await listRecords(snakeRecordsMode(mode), limit);
    res.json({ status: 'success', items });
  } catch (err) {
    httpError(res, err);
  }
});
