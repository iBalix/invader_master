/**
 * Meilleurs scores de la dalle, par mode, en localStorage.
 *
 * Même choix que Bar Mined (lib/bestTimes.ts) : le jeu tourne seul dans le
 * navigateur, sans serveur de partie, donc aucun moyen de vérifier un score
 * envoyé. Un classement du bar (table game_records) demanderait une
 * validation côté backend : hors du périmètre de cette première version.
 */

import type { ModeId } from './modes';

const KEY = 'snakeshots:best:v1';

type BestScores = Partial<Record<ModeId, number>>;

function readAll(): BestScores {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as BestScores) : {};
  } catch {
    return {};
  }
}

export function getBestScore(mode: ModeId): number | null {
  const value = readAll()[mode];
  return typeof value === 'number' && value > 0 ? value : null;
}

/** enregistre le score s'il bat le record ; renvoie true si c'est un nouveau record */
export function submitScore(mode: ModeId, score: number): boolean {
  if (score <= 0) return false;
  const all = readAll();
  const previous = all[mode];
  if (typeof previous === 'number' && previous >= score) return false;
  all[mode] = score;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // stockage plein ou interdit : le record n'est simplement pas gardé
  }
  return true;
}

/** 1234 -> « 001234 », façon afficheur de borne */
export function formatScore(score: number): string {
  return String(Math.max(0, Math.min(999_999, score))).padStart(6, '0');
}
