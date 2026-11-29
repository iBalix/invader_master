/**
 * Client REST de Snake & Shots (routes /public/snakeshots, X-Hostname
 * automatique via publicApi). Cf. backend/src/games/snakeshots/snakeFlow.ts.
 */

import { publicApi } from '../../../lib/tablesApi';
import type { ModeId } from './modes';

export interface SnakeDeal {
  seed: number;
  ticket: string;
}

export interface SnakeRecordResult {
  score: number;
  improved: boolean;
  previous: number | null;
  best: number;
  rank: number;
}

/** identifiant du classement pour useBarRecords / BarRecordsPanel : GET /public/snakeshots/<mode>/records */
export function recordsKey(mode: ModeId): string {
  return `snakeshots/${mode}`;
}

export const snakeApi = {
  async deal(mode: ModeId): Promise<SnakeDeal> {
    const { data } = await publicApi.post('/snakeshots/deal', { mode });
    const deal = (data?.data ?? data) as SnakeDeal;
    if (typeof deal?.seed !== 'number' || typeof deal?.ticket !== 'string') throw new Error('deal');
    return deal;
  },

  async submit(input: { mode: ModeId; seed: number; ticket: string; log: number[]; pseudo: string }): Promise<SnakeRecordResult> {
    const { data } = await publicApi.post('/snakeshots/records', input);
    return (data?.data ?? data) as SnakeRecordResult;
  },
};
