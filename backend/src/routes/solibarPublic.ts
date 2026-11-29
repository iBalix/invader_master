/**
 * Routes publiques de Soli Bar (dalles tactiles, sans auth), montées sur
 * /public/solibar. Pas de session : une donne signée au début, la validation
 * d'un record à la fin (cf. games/solibar/soliFlow.ts).
 *
 *   POST /deal      -> { seed, ticket }
 *   POST /records   { seed, ticket, log, pseudo, seconds? } -> { moves, improved, previous, rank }
 *   GET  /records   ?limit=10 -> classement (le moins de coups d'abord)
 */

import { Router, type Request, type Response } from 'express';
import { listRecords } from '../games/records.js';
import {
  SOLI_RECORDS_MODE,
  SOLI_RECORDS_ORDER,
  issueDeal,
  submitSoliRecord,
} from '../games/solibar/soliFlow.js';

export const solibarPublicRoutes = Router();

function httpError(res: Response, err: unknown): void {
  const status = (err as { httpStatus?: number }).httpStatus ?? 500;
  const message = err instanceof Error ? err.message : 'Erreur interne';
  if (status >= 500) console.error('[solibarPublic]', err);
  res.status(status).json({ status: 'error', message });
}

function deviceOf(req: Request): string {
  const fromHeader = req.header('x-hostname')?.trim();
  return fromHeader ? fromHeader.slice(0, 32) : 'unknown';
}

solibarPublicRoutes.post('/deal', (_req, res) => {
  res.json({ status: 'success', data: issueDeal() });
});

solibarPublicRoutes.post('/records', async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const data = await submitSoliRecord({
      seed: Number(body.seed),
      ticket: typeof body.ticket === 'string' ? body.ticket : '',
      log: Array.isArray(body.log) ? (body.log as string[]) : [],
      pseudo: typeof body.pseudo === 'string' ? body.pseudo : '',
      seconds: typeof body.seconds === 'number' ? body.seconds : undefined,
      device: deviceOf(req),
    });
    res.json({ status: 'success', data });
  } catch (err) {
    httpError(res, err);
  }
});

solibarPublicRoutes.get('/records', async (req, res) => {
  try {
    const raw = Number(req.query.limit ?? 10);
    const limit = Number.isInteger(raw) ? Math.min(50, Math.max(1, raw)) : 10;
    const items = await listRecords(SOLI_RECORDS_MODE, limit, SOLI_RECORDS_ORDER);
    res.json({ status: 'success', items });
  } catch (err) {
    httpError(res, err);
  }
});
