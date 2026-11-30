/**
 * Sonde de presence de la colonne table_devices.interface_env (fenetre de
 * migration).
 *
 * Meme principe que lib/gamesColumns.ts : les migrations s'appliquent a la
 * main, donc le code peut etre deploye AVANT la colonne. Or le battement de
 * coeur des dalles ecrit dans table_devices toutes les 30 s : y glisser une
 * colonne absente ferait echouer la mise a jour de last_seen_at de toutes les
 * tables du bar. On sonde donc (select limit 1) et seul le SUCCES est
 * memorise, jamais l'absence : la migration prend effet sans redeploiement.
 * A retirer quand la migration 063 sera passee partout.
 */

import { supabaseAdmin } from '../config/supabase.js';

let colonneVue = false;
/** un seul avertissement : les dalles battent toutes les 30 s */
let absenceSignalee = false;

/**
 * La colonne table_devices.interface_env existe-t-elle deja ?
 * false tant que docs/migration-063-table-devices-interface-env.sql n'est pas
 * appliquee (ou sur erreur passagere : le battement continue sans elle).
 */
export async function colonneInterfaceEnvPresente(): Promise<boolean> {
  if (colonneVue) return true;
  const { error } = await supabaseAdmin.from('table_devices').select('interface_env').limit(1);
  if (error) {
    if (!absenceSignalee) {
      absenceSignalee = true;
      console.warn(
        '[tables] colonne interface_env absente, environnement des dalles non suivi. Appliquer docs/migration-063-table-devices-interface-env.sql.',
      );
    }
    return false;
  }
  colonneVue = true;
  return true;
}
