/**
 * Meilleurs temps de la dalle, par niveau, en localStorage.
 *
 * Volontairement local : le Démineur se joue seul et n'a pas de serveur de
 * partie, donc aucun moyen de vérifier un temps envoyé. Un classement du bar
 * (table game_records) demanderait une validation côté backend ; ce n'est pas
 * le rôle de cette première version.
 */

import type { LevelId } from './levels';

const KEY = 'shootersweeper:best:v1';

type BestTimes = Partial<Record<LevelId, number>>;

function readAll(): BestTimes {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as BestTimes) : {};
  } catch {
    return {};
  }
}

export function getBestTime(level: LevelId): number | null {
  const value = readAll()[level];
  return typeof value === 'number' && value > 0 ? value : null;
}

/** enregistre le temps s'il bat le record ; renvoie true si c'est un nouveau record */
export function submitTime(level: LevelId, ms: number): boolean {
  const all = readAll();
  const previous = all[level];
  if (typeof previous === 'number' && previous > 0 && previous <= ms) return false;
  all[level] = ms;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // stockage plein ou interdit : le record n'est simplement pas gardé
  }
  return true;
}

/** 83 456 ms -> « 83,4 s » ; au-delà de 10 min -> « 12:05 » */
export function formatTime(ms: number): string {
  if (ms >= 600_000) {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return `${(Math.floor(ms / 100) / 10).toFixed(1).replace('.', ',')} s`;
}
