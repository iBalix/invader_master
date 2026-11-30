/**
 * Pseudo du joueur pour le classement du bar.
 *
 * Volontairement JAMAIS enregistré sur la dalle (ni localStorage, ni
 * sessionStorage) : il ne vit que dans la page de partie, le temps que le
 * joueur enchaîne ses parties, et s'efface dès qu'on quitte le jeu. La table
 * suivante ne retrouve pas le nom de la précédente.
 */

export function isValidPseudo(pseudo: string): boolean {
  const trimmed = pseudo.trim();
  return trimmed.length >= 2 && trimmed.length <= 16;
}
