/**
 * Client REST de Soli Bar (routes /public/solibar, X-Hostname automatique
 * via publicApi). Deux appels seulement : une donne signée au début, la
 * demande de record à la fin (cf. backend/src/games/solibar/soliFlow.ts).
 */

import { publicApi } from '../../../lib/tablesApi';
import type { LogEntry } from './soliRules';

export interface SoliDeal {
  seed: number;
  ticket: string;
}

export interface SoliRecordResponse {
  /** coups recomptés par le serveur */
  moves: number;
  improved: boolean;
  previous: number | null;
  rank: number;
}

export interface SoliRecordInput {
  seed: number;
  ticket: string;
  log: readonly LogEntry[];
  pseudo: string;
  seconds: number;
}

/** au-delà, la dalle donne en local (partie hors classement) plutôt que d'attendre */
const DEAL_TIMEOUT_MS = 2500;

export const soliApi = {
  async deal(): Promise<SoliDeal> {
    const { data } = await publicApi.post('/solibar/deal', {}, { timeout: DEAL_TIMEOUT_MS });
    const d = (data?.data ?? data) as Partial<SoliDeal>;
    if (typeof d?.seed !== 'number' || typeof d?.ticket !== 'string') throw new Error('donne invalide');
    return { seed: d.seed, ticket: d.ticket };
  },

  async submitRecord(input: SoliRecordInput): Promise<SoliRecordResponse> {
    const { data } = await publicApi.post('/solibar/records', input);
    return (data?.data ?? data) as SoliRecordResponse;
  },

  /** meilleure marque du bar (le moins de coups), null si aucune */
  async best(): Promise<{ pseudo: string; score: number } | null> {
    const { data } = await publicApi.get('/solibar/records', { params: { limit: 1 } });
    const list = data?.items ?? data?.data?.items ?? data;
    const top = Array.isArray(list) ? list[0] : null;
    return top && typeof top.score === 'number' ? { pseudo: String(top.pseudo), score: top.score } : null;
  },
};

/** message lisible d'une erreur axios (le backend renvoie { message }) */
export function apiMessage(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: unknown } }; message?: string };
  const m = e?.response?.data?.message;
  return typeof m === 'string' && m ? m : fallback;
}
