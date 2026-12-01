/**
 * Palette de Bar-Man : le néon du bar (magenta, cyan, violet) sur fond nuit,
 * comme les autres jeux maison des tables.
 */

export const BM_COLORS = {
  ink: '#05040b',
  night: '#070512',
  magenta: '#ff2bd6',
  cyan: '#33e2ff',
  violet: '#7b2bff',
  white: '#f2ecff',
  amber: '#ffb52e',
  foam: '#fff6dc',
  fright: '#2438ff',
  danger: '#ff3d6e',
} as const;

/** accent du jeu (pop-up de présentation, lobby) */
export const BM_ACCENT = BM_COLORS.magenta;

/** couleurs des 4 joueurs (J1..J4) : jamais celles des Spiritueux */
export const PLAYER_COLORS: readonly string[] = ['#ff2bd6', '#33e2ff', '#ffe23d', '#9dff4f'];
export const PLAYER_NAMES: readonly string[] = ['J1', 'J2', 'J3', 'J4'];

/** les Spiritueux : Rhum, Gin, Absinthe, Tequila */
export const SPIRIT_COLORS: readonly string[] = ['#ff4b3d', '#d7f6ff', '#3dffb0', '#ff9a1f'];
export const SPIRIT_NAMES: readonly string[] = ['RHUM', 'GIN', 'ABSINTHE', 'TEQUILA'];

/** néon des murs, un par niveau (boucle) */
export const WALL_COLORS: readonly string[] = ['#ff2bd6', '#33e2ff', '#a664ff', '#3dff8a', '#ffb52e'];

export const FONT_TITLE = '"Orbitron", "Bebas Neue", sans-serif';
export const FONT_PIXEL = '"Press Start 2P", "Silkscreen", monospace';
export const FONT_HUD = '"Silkscreen", "Press Start 2P", monospace';
