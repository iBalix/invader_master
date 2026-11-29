/**
 * Les trois niveaux de Shooter Sweeper, nommés comme les verres du bar.
 * Dimensions et densités du Démineur classique (débutant, intermédiaire,
 * expert) : un joueur habitué retrouve ses repères, et ses temps restent
 * comparables à ceux qu'il connaît.
 */

export type LevelId = 'demi' | 'pinte' | 'girafe';

export interface Level {
  id: LevelId;
  cols: number;
  rows: number;
  mines: number;
  /** couleur du niveau (carte du lobby, badge de la partie) */
  accent: string;
}

export const LEVELS: Record<LevelId, Level> = {
  demi: { id: 'demi', cols: 9, rows: 9, mines: 10, accent: '#33E2FF' },
  pinte: { id: 'pinte', cols: 16, rows: 16, mines: 40, accent: '#FFE955' },
  girafe: { id: 'girafe', cols: 30, rows: 16, mines: 99, accent: '#FF2BD6' },
};

export const LEVEL_ORDER: LevelId[] = ['demi', 'pinte', 'girafe'];

export function isLevelId(value: string | undefined): value is LevelId {
  return value === 'demi' || value === 'pinte' || value === 'girafe';
}
