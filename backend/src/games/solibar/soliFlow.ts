/**
 * Soli Bar : donnes signées et records au nombre de coups.
 *
 * Le jeu tourne entièrement sur la dalle ; le serveur n'intervient qu'à deux
 * moments, sans session ni état en base :
 *
 * 1. Donne (POST /public/solibar/deal) : le serveur tire la graine et la
 *    signe (HMAC). Une dalle ne peut donc pas choisir une donne facile pour le
 *    classement : seule une graine émise ici est acceptée, et pendant
 *    TICKET_TTL_MS seulement.
 *
 * 2. Record (POST /public/solibar/records) : la dalle envoie la graine, son
 *    ticket et le JOURNAL de la partie (soliRules.ts, LogEntry). Le serveur
 *    rejoue la partie avec la même copie des règles, exige une victoire, et
 *    compte lui-même les coups. Le nombre annoncé par la dalle n'est jamais
 *    cru. Un même ticket n'enregistre qu'un record (mémoire du processus).
 *
 * Classement : game_records, mode 'solibar', unité 'coups', le PLUS PETIT
 * nombre de coups gagne (better: 'low'). Le temps n'entre pas dans le
 * classement, il est gardé en détail pour l'affichage.
 *
 * Clé de signature : dérivée de SUPABASE_SERVICE_ROLE_KEY (déjà secrète et
 * stable d'un déploiement à l'autre) : aucune variable d'environnement à
 * ajouter, et une partie en cours survit à un redéploiement.
 */

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { rankOf, upsertRecord, type RecordOrder } from '../records.js';
import { broadcastTopic } from '../realtime.js';
import { replay, type LogEntry } from './soliRules.js';

export const SOLI_RECORDS_MODE = 'solibar';
export const SOLI_RECORDS_TOPIC = 'solibar:records';
export const SOLI_RECORDS_UNIT = 'coups';
export const SOLI_RECORDS_ORDER: RecordOrder = 'low';

/** une donne reste classable 6 h (une partie dure 5 à 15 min) */
const TICKET_TTL_MS = 6 * 3600_000;
/** une partie gagnée fait ~100 à 300 coups ; au-delà de 3000, c'est du bruit */
const MAX_LOG = 3000;
/** pioche d'une carte, seule règle jouée au bar */
const DRAW_COUNT = 1;

const KEY = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'solibar-dev')
  .update('solibar-deal-ticket-v1')
  .digest();

function sign(seed: number, issuedAt: number): string {
  return createHmac('sha256', KEY).update(`${seed}.${issuedAt}`).digest('base64url');
}

export interface SoliDeal {
  seed: number;
  /** "<issuedAt>.<signature>" */
  ticket: string;
}

export function issueDeal(): SoliDeal {
  const seed = randomInt(0, 2 ** 32 - 1);
  const issuedAt = Date.now();
  return { seed, ticket: `${issuedAt}.${sign(seed, issuedAt)}` };
}

function httpError(message: string, httpStatus: number): Error {
  return Object.assign(new Error(message), { httpStatus });
}

/** tickets déjà utilisés pour un record (purgés à l'expiration) */
const usedTickets = new Map<string, number>();

function checkTicket(seed: number, ticket: string): void {
  const [at, sig] = ticket.split('.');
  const issuedAt = Number(at);
  if (!Number.isSafeInteger(seed) || seed < 0 || !Number.isFinite(issuedAt) || !sig) {
    throw httpError('Donne non reconnue', 400);
  }
  const expected = Buffer.from(sign(seed, issuedAt));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw httpError('Donne non reconnue', 400);
  }
  if (Date.now() - issuedAt > TICKET_TTL_MS) throw httpError('Donne expirée', 410);
  if (usedTickets.has(ticket)) throw httpError('Partie déjà enregistrée', 409);
}

function markUsed(ticket: string): void {
  const now = Date.now();
  for (const [t, at] of usedTickets) if (now - at > TICKET_TTL_MS) usedTickets.delete(t);
  usedTickets.set(ticket, now);
}

export interface SoliRecordInput {
  seed: number;
  ticket: string;
  log: LogEntry[];
  pseudo: string;
  seconds?: number;
  device: string;
}

export interface SoliRecordResult {
  /** nombre de coups recompté par le serveur */
  moves: number;
  /** meilleure marque du pseudo améliorée (ou premier record) */
  improved: boolean;
  previous: number | null;
  /** rang de la meilleure marque du pseudo dans le classement du bar */
  rank: number;
}

export function isValidPseudo(pseudo: unknown): pseudo is string {
  if (typeof pseudo !== 'string') return false;
  const trimmed = pseudo.trim();
  return trimmed.length >= 2 && trimmed.length <= 16;
}

export async function submitSoliRecord(input: SoliRecordInput): Promise<SoliRecordResult> {
  if (!isValidPseudo(input.pseudo)) throw httpError('Pseudo invalide (2 à 16 caractères)', 400);
  if (!Array.isArray(input.log) || input.log.length === 0 || input.log.length > MAX_LOG) {
    throw httpError('Journal de partie invalide', 400);
  }
  if (!input.log.every((e) => typeof e === 'string' && e.length <= 12)) {
    throw httpError('Journal de partie invalide', 400);
  }
  checkTicket(input.seed, input.ticket);

  const final = replay(input.seed, DRAW_COUNT, input.log);
  if (!final) throw httpError('Partie invalide : un coup ne respecte pas les règles', 422);
  if (!final.won) throw httpError('Partie non terminée', 422);

  const moves = final.moves;
  const seconds =
    typeof input.seconds === 'number' && Number.isFinite(input.seconds)
      ? Math.max(0, Math.min(86_400, Math.round(input.seconds)))
      : null;

  const { improved, previous } = await upsertRecord({
    mode: SOLI_RECORDS_MODE,
    pseudo: input.pseudo,
    score: moves,
    unit: SOLI_RECORDS_UNIT,
    better: SOLI_RECORDS_ORDER,
    details: { seconds, seed: input.seed },
    device: input.device,
  });
  // ticket consommé seulement une fois le record écrit : une base
  // momentanément injoignable laisse le joueur réessayer
  markUsed(input.ticket);
  const best = improved || previous === null ? moves : previous;
  const rank = await rankOf(SOLI_RECORDS_MODE, best, SOLI_RECORDS_ORDER);
  if (improved) void broadcastTopic(SOLI_RECORDS_TOPIC, 'sync', {}).catch(() => undefined);
  return { moves, improved, previous, rank };
}
