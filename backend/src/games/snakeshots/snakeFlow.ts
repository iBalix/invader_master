/**
 * Snake & Shots : parties signées et classement du bar, sur le modèle de
 * Soli Bar (parties signées, rejeu serveur).
 *
 * Le jeu tourne entièrement sur la dalle ; le serveur n'intervient qu'à deux
 * moments, sans session ni état en base :
 *
 * 1. Partie (POST /public/snakeshots/deal { mode }) : le serveur tire la
 *    graine (placement des pintes, citrons, shots) et la signe (HMAC avec le
 *    mode). Une dalle ne peut donc pas choisir une partie facile : seule une
 *    graine émise ici est classée, et pendant TICKET_TTL_MS seulement.
 *
 * 2. Record (POST /public/snakeshots/records) : la dalle envoie la graine, son
 *    ticket, le JOURNAL des virages (snakeEngine.ts, logEntry) et le pseudo.
 *    Le serveur rejoue la partie avec la même copie du moteur et recompte
 *    lui-même le score : le score annoncé par la dalle n'est jamais cru. Un
 *    même ticket n'enregistre qu'une partie (mémoire du processus).
 *
 * Classement : game_records (migration 051), un classement par mode de jeu
 * ('snakeshots-comptoir', 'snakeshots-sansfond'), unité 'pts', le plus grand
 * score gagne. Un pseudo n'y figure qu'une fois, avec sa meilleure partie.
 *
 * Clé de signature : dérivée de SUPABASE_SERVICE_ROLE_KEY (déjà secrète et
 * stable d'un déploiement à l'autre) : aucune variable d'environnement à
 * ajouter, et une partie en cours survit à un redéploiement.
 */

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '../../config/supabase.js';
import { broadcastTopic } from '../realtime.js';
import { upsertRecord } from '../records.js';
import { REPLAY_MAX_LOG, replay } from './snakeEngine.js';

export type SnakeMode = 'comptoir' | 'sansfond';

export const SNAKE_MODES: readonly SnakeMode[] = ['comptoir', 'sansfond'];
export const SNAKE_RECORDS_UNIT = 'pts';

export function isSnakeMode(value: unknown): value is SnakeMode {
  return value === 'comptoir' || value === 'sansfond';
}

/** mode de game_records d'un mode de jeu */
export function snakeRecordsMode(mode: SnakeMode): string {
  return `snakeshots-${mode}`;
}

/** topic temps réel lu par useBarRecords('snakeshots/<mode>') côté dalle */
function recordsTopic(mode: SnakeMode): string {
  return `snakeshots/${mode}:records`;
}

/** une partie reste classable 6 h */
const TICKET_TTL_MS = 6 * 3600_000;

const KEY = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'snakeshots-dev')
  .update('snakeshots-deal-ticket-v1')
  .digest();

function sign(mode: SnakeMode, seed: number, issuedAt: number): string {
  return createHmac('sha256', KEY).update(`${mode}.${seed}.${issuedAt}`).digest('base64url');
}

export interface SnakeDeal {
  seed: number;
  /** "<issuedAt>.<signature>" */
  ticket: string;
}

function httpError(message: string, httpStatus: number): Error {
  return Object.assign(new Error(message), { httpStatus });
}

export function issueDeal(mode: unknown): SnakeDeal {
  if (!isSnakeMode(mode)) throw httpError('Mode inconnu', 400);
  const seed = randomInt(0, 2 ** 32 - 1);
  const issuedAt = Date.now();
  return { seed, ticket: `${issuedAt}.${sign(mode, seed, issuedAt)}` };
}

/** tickets déjà utilisés pour un record (purgés à l'expiration) */
const usedTickets = new Map<string, number>();

function checkTicket(mode: SnakeMode, seed: number, ticket: string): void {
  const [at, sig] = ticket.split('.');
  const issuedAt = Number(at);
  if (!Number.isSafeInteger(seed) || seed < 0 || !Number.isFinite(issuedAt) || !sig) {
    throw httpError('Partie non reconnue', 400);
  }
  const expected = Buffer.from(sign(mode, seed, issuedAt));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw httpError('Partie non reconnue', 400);
  }
  if (Date.now() - issuedAt > TICKET_TTL_MS) throw httpError('Partie expirée', 410);
  if (usedTickets.has(ticket)) throw httpError('Partie déjà enregistrée', 409);
}

function markUsed(ticket: string): void {
  const now = Date.now();
  for (const [t, at] of usedTickets) if (now - at > TICKET_TTL_MS) usedTickets.delete(t);
  usedTickets.set(ticket, now);
}

export function isValidPseudo(pseudo: unknown): pseudo is string {
  if (typeof pseudo !== 'string') return false;
  const trimmed = pseudo.trim();
  return trimmed.length >= 2 && trimmed.length <= 16;
}

export interface SnakeRecordInput {
  mode: unknown;
  seed: number;
  ticket: string;
  log: unknown;
  pseudo: unknown;
  device: string;
}

export interface SnakeRecordResult {
  /** score recompté par le serveur */
  score: number;
  /** meilleure marque du pseudo améliorée (ou premier record) */
  improved: boolean;
  previous: number | null;
  /** meilleure marque du pseudo, après cette partie */
  best: number;
  /** rang de cette meilleure marque dans le classement du bar */
  rank: number;
}

/** rang d'un score : 1 + nombre de pseudos strictement devant */
async function rankOf(recordsMode: string, score: number): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from('game_records')
    .select('id', { count: 'exact', head: true })
    .eq('mode', recordsMode)
    .gt('score', score);
  if (error) throw error;
  return (count ?? 0) + 1;
}

export async function submitSnakeRecord(input: SnakeRecordInput): Promise<SnakeRecordResult> {
  if (!isSnakeMode(input.mode)) throw httpError('Mode inconnu', 400);
  const mode = input.mode;
  if (!isValidPseudo(input.pseudo)) throw httpError('Pseudo invalide (2 à 16 caractères)', 400);
  const pseudo = input.pseudo.trim();
  const log = input.log;
  if (!Array.isArray(log) || log.length > REPLAY_MAX_LOG || !log.every((e) => Number.isSafeInteger(e) && e >= 0)) {
    throw httpError('Journal de partie invalide', 400);
  }
  checkTicket(mode, input.seed, input.ticket);

  const final = replay(mode === 'sansfond', input.seed, log as number[]);
  if (!final) throw httpError('Partie invalide : le rejeu ne correspond pas aux règles', 422);
  const score = final.score;
  if (score <= 0) throw httpError('Aucun point marqué', 422);

  const recordsMode = snakeRecordsMode(mode);
  const { improved, previous } = await upsertRecord({
    mode: recordsMode,
    pseudo,
    score,
    unit: SNAKE_RECORDS_UNIT,
    details: { glasses: final.glasses, length: final.length, seed: input.seed },
    device: input.device,
  });
  // ticket consommé seulement une fois le record écrit : une base
  // momentanément injoignable laisse le joueur réessayer
  markUsed(input.ticket);
  const best = improved || previous === null ? score : previous;
  const rank = await rankOf(recordsMode, best);
  if (improved) void broadcastTopic(recordsTopic(mode), 'sync', {}).catch(() => undefined);
  return { score, improved, previous, best, rank };
}
