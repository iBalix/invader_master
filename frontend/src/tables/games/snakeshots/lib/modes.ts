/**
 * Les deux modes de Snake & Shots.
 *   - Comptoir : Snake arcade classique, les bords du comptoir sont mortels.
 *   - Sans fond : on traverse les bords (on ressort en face), comme un verre
 *     qu'on ne finit jamais.
 * Chaque mode a son propre record de la table.
 */

export type ModeId = 'comptoir' | 'sansfond';

export interface Mode {
  id: ModeId;
  wrap: boolean;
  /** couleur du mode (carte du lobby, badge de la partie) */
  accent: string;
}

export const MODES: Record<ModeId, Mode> = {
  comptoir: { id: 'comptoir', wrap: false, accent: '#33E2FF' },
  sansfond: { id: 'sansfond', wrap: true, accent: '#FF2BD6' },
};

export const MODE_ORDER: ModeId[] = ['comptoir', 'sansfond'];

export function isModeId(value: string | undefined): value is ModeId {
  return value === 'comptoir' || value === 'sansfond';
}
