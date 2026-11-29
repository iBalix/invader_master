/**
 * Pseudo du joueur de la dalle, pour le classement du bar. Même clé que les
 * échecs, le blackjack et Flappy Bar (cf. flappybar/lib/identity.ts) : le
 * joueur qui a déjà saisi son pseudo à une table le retrouve ici.
 */

const LAST_PSEUDO_KEY = 'invaderChessPseudo';

export function getPseudo(): string {
  try {
    return window.localStorage.getItem(LAST_PSEUDO_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePseudo(pseudo: string): void {
  try {
    window.localStorage.setItem(LAST_PSEUDO_KEY, pseudo.trim());
  } catch {
    // stockage interdit : le pseudo vaut pour cette visite seulement
  }
}

export function isValidPseudo(pseudo: string): boolean {
  const trimmed = pseudo.trim();
  return trimmed.length >= 2 && trimmed.length <= 16;
}
