/**
 * Affichage des scores de Snake & Shots. Les records ne sont plus gardés par
 * la dalle : ils vivent dans le classement du bar (game_records, côté
 * serveur), commun à toutes les tables.
 */

/** 1234 -> « 001234 », façon afficheur de borne */
export function formatScore(score: number): string {
  return String(Math.max(0, Math.min(999_999, score))).padStart(6, '0');
}
