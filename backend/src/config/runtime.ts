/**
 * Travaux de fond du backend : ordonnanceur des lancements de jeux sur les
 * tables, balayage des sessions de jeu arrivees a echeance, rattrapage des
 * parties d'echecs de tournoi.
 *
 * Ces travaux relisent leurs echeances en base. Deux backends branches sur la
 * meme base les feraient donc tourner en double, et celui qui n'a ni les
 * tables ni les joueurs connectes pourrait faire avancer une soiree a la place
 * de l'autre.
 *
 * L'environnement staging partage la base de la production : il coupe ces
 * travaux avec BACKGROUND_JOBS=off. Sans la variable (production, poste de
 * dev), ils tournent comme avant.
 */
export const BACKGROUND_JOBS_ENABLED =
  (process.env.BACKGROUND_JOBS ?? '').trim().toLowerCase() !== 'off';

/**
 * Nom de l'environnement : "production", "staging", ou "local" quand rien ne
 * le dit (poste de dev). Railway renseigne tout seul RAILWAY_ENVIRONMENT_NAME ;
 * APP_ENV permet de forcer la valeur ailleurs, par exemple APP_ENV=staging sur
 * un poste de dev. IS_STAGING est vrai sur l'environnement staging.
 */
export const APP_ENV_NAME =
  (process.env.APP_ENV ?? process.env.RAILWAY_ENVIRONMENT_NAME ?? '').trim().toLowerCase() || 'local';

export const IS_STAGING = APP_ENV_NAME === 'staging';
