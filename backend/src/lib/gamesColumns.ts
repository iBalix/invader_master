/**
 * Sonde de presence de la colonne games.active (fenetre de migration).
 *
 * Les migrations s'appliquent a la main dans le SQL Editor (convention du
 * projet), donc le code peut etre deploye AVANT la colonne. Or un push sur main
 * part immediatement en prod : filtrer sur une colonne absente ferait 500 sur
 * GET /public/games et la page des jeux du bar serait vide.
 *
 * Meme principe que colonneTagsPresente() dans routes/gameRoutes.ts : on
 * sonde (select limit 1) et seul le SUCCES est memorise, JAMAIS l'absence. La
 * migration s'applique en base sans redemarrer le backend, et un cache negatif
 * obligerait a redeployer pour que le filtre se mette a fonctionner. Le cout
 * est donc un select limit 1 par appel, uniquement pendant la fenetre degradee.
 * A retirer quand la migration sera passee partout.
 */

import { IS_STAGING } from '../config/runtime.js';
import { supabaseAdmin } from '../config/supabase.js';

/** colonnes vues presentes ("table.colonne") : seul le succes est memorise */
const colonnesVues = new Set<string>();
/** un seul avertissement par colonne : les tables interrogent ces routes en boucle */
const absencesSignalees = new Set<string>();

async function colonnePresente(table: string, colonne: string, migration: string): Promise<boolean> {
  const cle = `${table}.${colonne}`;
  if (colonnesVues.has(cle)) return true;
  const { error } = await supabaseAdmin.from(table).select(colonne).limit(1);
  if (error) {
    if (!absencesSignalees.has(cle)) {
      absencesSignalees.add(cle);
      console.warn(`[games] colonne ${cle} absente, option ignoree. Appliquer docs/${migration}.`);
    }
    return false;
  }
  colonnesVues.add(cle);
  return true;
}

/**
 * La colonne games.active existe-t-elle deja ?
 * false tant que docs/migration-050-games-v2-active.sql n'est pas appliquee
 * (ou sur erreur passagere : on prefere tout afficher plutot que rien).
 */
export function colonneActivePresente(): Promise<boolean> {
  return colonnePresente('games', 'active', 'migration-050-games-v2-active.sql');
}

/**
 * La colonne games.staging_only existe-t-elle deja ?
 * false tant que docs/migration-058-games-staging-only.sql n'est pas appliquee.
 */
export function colonneStagingOnlyPresente(): Promise<boolean> {
  return colonnePresente('games', 'staging_only', 'migration-058-games-staging-only.sql');
}

/**
 * Les colonnes game_categories.active et .staging_only existent-elles ?
 * Ajoutees ensemble par docs/migration-065-game-categories-visibilite.sql.
 */
export function colonnesVisibiliteCategoriesPresentes(): Promise<boolean> {
  return colonnePresente('game_categories', 'staging_only', 'migration-065-game-categories-visibilite.sql');
}

/**
 * Visibilite d'un jeu : `active` (visible au bar et en staging) et
 * `staging_only` (visible en staging seulement) ne sont jamais vrais ensemble.
 *
 * "Staging uniquement" force `active = false` : c'est ce qui masque le jeu au
 * bar, par le filtre que la production applique depuis toujours. Activer un
 * jeu retire a l'inverse "staging uniquement". Cf. filtreVisibiliteJeux plus bas.
 *
 * Colonnes absentes (migrations 050 / 058 pas encore appliquees) : le champ
 * est retire de l'ecriture au lieu de faire repondre 500 a PostgREST.
 */
export async function reglerVisibilite(fields: Record<string, unknown>): Promise<void> {
  if (!(await colonneStagingOnlyPresente())) {
    delete fields.staging_only;
  } else {
    exclureActifEtStaging(fields);
  }
  if (!(await colonneActivePresente())) delete fields.active;
}

/** Meme regle pour une categorie de jeux (migration 065). */
export async function reglerVisibiliteCategorie(fields: Record<string, unknown>): Promise<void> {
  if (!(await colonnesVisibiliteCategoriesPresentes())) {
    delete fields.active;
    delete fields.staging_only;
    return;
  }
  exclureActifEtStaging(fields);
}

function exclureActifEtStaging(fields: Record<string, unknown>): void {
  if (fields.staging_only === true) fields.active = false;
  else if (fields.active === true) fields.staging_only = false;
}

/**
 * Normalise les booleens active / staging_only d'un corps de requete : on
 * tolere 'true'/'false' et 1/0, toute autre valeur est retiree plutot que de
 * laisser PostgREST repondre un 500 opaque.
 */
export function normaliserDrapeaux(out: Record<string, unknown>): void {
  for (const flag of ['active', 'staging_only'] as const) {
    if (!(flag in out)) continue;
    const v = out[flag];
    if (v === true || v === 'true' || v === 1) out[flag] = true;
    else if (v === false || v === 'false' || v === 0) out[flag] = false;
    else delete out[flag];
  }
}

/**
 * Quels jeux une liste publique (tables, accueil, site) doit-elle montrer ?
 *   - 'aucun'             : colonne active absente, on montre tout
 *   - 'actifs'            : active = true. C'est toujours le cas en production.
 *   - 'actifs-ou-staging' : active = true OU staging_only = true. Uniquement
 *                           sur l'environnement staging.
 *
 * Un jeu "staging uniquement" est TOUJOURS inactif (gameRoutes le garantit a
 * l'ecriture) : la production le masque donc par son filtre habituel, sans
 * avoir a connaitre la colonne staging_only. Staging et production partagent
 * la base ; cette regle fait qu'aucune version du code de production, meme
 * anterieure a cette option, ne peut montrer au bar un jeu en cours d'essai.
 */
export type FiltreVisibiliteJeux = 'aucun' | 'actifs' | 'actifs-ou-staging';

export async function filtreVisibiliteJeux(): Promise<FiltreVisibiliteJeux> {
  if (!(await colonneActivePresente())) return 'aucun';
  if (IS_STAGING && (await colonneStagingOnlyPresente())) return 'actifs-ou-staging';
  return 'actifs';
}

/** Expression PostgREST du filtre 'actifs-ou-staging', a passer a .or(). */
export const OR_ACTIFS_OU_STAGING = 'active.eq.true,staging_only.eq.true';

/**
 * Meme filtre pour les categories de jeux (migration 065). 'aucun' tant que
 * les colonnes manquent : toutes les categories restent visibles.
 */
export async function filtreVisibiliteCategories(): Promise<FiltreVisibiliteJeux> {
  if (!(await colonnesVisibiliteCategoriesPresentes())) return 'aucun';
  return IS_STAGING ? 'actifs-ou-staging' : 'actifs';
}

/**
 * Identifiants des categories qui ont au moins un jeu dans la liste renvoyee.
 *
 * Une categorie sans aucun jeu LISTE n'est pas servie aux tables : leur menu
 * affiche toutes les categories recues, donc une categorie vide y devient un
 * ecran sans rien a toucher. Le cas se presente des qu'une categorie ne contient
 * que des jeux inactifs ou "staging uniquement" (la categorie Solo a ses debuts :
 * visible sur staging, absente du bar tant qu'aucun de ses jeux n'est actif).
 * La regle suit donc toute seule la visibilite des jeux, sans option a cocher.
 */
export function categoriesAvecJeuListe(
  liens: Array<{ game_id: string; category_id: string }>,
  jeuxListes: Iterable<string>,
): Set<string> {
  const listes = new Set(jeuxListes);
  const categories = new Set<string>();
  for (const lien of liens) {
    if (listes.has(lien.game_id)) categories.add(lien.category_id);
  }
  return categories;
}
