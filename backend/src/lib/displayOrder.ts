/**
 * Renumerotation de display_order apres un glisser-deposer du back-office.
 *
 * Le back-office envoie la liste COMPLETE des ids dans l'ordre voulu ; on
 * reecrit display_order = 10, 20, 30... Le pas de 10 laisse de la place pour
 * une saisie manuelle entre deux elements sans tout renumeroter.
 *
 * Seules les lignes dont la valeur change sont ecrites (une requete par
 * ligne : PostgREST n'a pas d'UPDATE ... CASE en masse).
 */

import { supabaseAdmin } from '../config/supabase.js';

export const PAS_ORDRE = 10;

export function idsValides(body: unknown): string[] | null {
  const ids = (body as { ids?: unknown })?.ids;
  if (!Array.isArray(ids) || ids.length === 0) return null;
  if (!ids.every((id) => typeof id === 'string' && id.length > 0)) return null;
  if (new Set(ids).size !== ids.length) return null;
  return ids as string[];
}

export async function renumeroter(table: 'games' | 'game_categories', ids: string[]): Promise<void> {
  const { data, error } = await supabaseAdmin.from(table).select('id, display_order').in('id', ids);
  if (error) throw error;
  const actuel = new Map((data ?? []).map((r) => [r.id as string, r.display_order as number]));

  const maj = ids
    .map((id, i) => ({ id, ordre: (i + 1) * PAS_ORDRE }))
    .filter(({ id, ordre }) => actuel.has(id) && actuel.get(id) !== ordre);

  // par paquets pour ne pas ouvrir 200 connexions d'un coup
  for (let i = 0; i < maj.length; i += 20) {
    const resultats = await Promise.all(
      maj.slice(i, i + 20).map(({ id, ordre }) =>
        supabaseAdmin.from(table).update({ display_order: ordre }).eq('id', id),
      ),
    );
    const echec = resultats.find((r) => r.error);
    if (echec?.error) throw echec.error;
  }
}
