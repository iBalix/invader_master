/**
 * Record de la dalle (localStorage). Le Solitaire se joue seul : pas de
 * session serveur ni de table game_records, le meilleur score reste sur la
 * borne qui l'a vu naître. Une donnée illisible est ignorée, jamais bloquante.
 */

export interface SoliRecord {
  score: number;
  seconds: number;
  moves: number;
  /** horodatage ISO */
  at: string;
}

const KEY = 'solibar.best.v1';

export function readRecord(): SoliRecord | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<SoliRecord>;
    return typeof r.score === 'number' && typeof r.seconds === 'number'
      ? { score: r.score, seconds: r.seconds, moves: r.moves ?? 0, at: r.at ?? '' }
      : null;
  } catch {
    return null;
  }
}

/** enregistre si c'est mieux ; renvoie true pour un nouveau record */
export function submitRecord(r: SoliRecord): boolean {
  const best = readRecord();
  if (best && best.score >= r.score) return false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // stockage plein ou interdit : la partie reste gagnée, le record non conservé
  }
  return true;
}

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
