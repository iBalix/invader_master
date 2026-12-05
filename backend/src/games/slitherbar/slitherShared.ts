/**
 * Slither Bar — constantes et formules PARTAGÉES serveur / dalles.
 *
 * MIROIR EXACT de frontend/src/tables/games/slitherbar/sim/slitherShared.ts :
 * les deux fichiers doivent bouger ensemble (même convention que la sim de
 * Bar Invaders). Le serveur s'en sert pour simuler l'arène et découper ce que
 * chaque dalle voit ; la dalle pour dessiner (rayon, zoom de la caméra) avec
 * exactement les mêmes nombres.
 *
 * Unités : la carte est en « unités monde » (1 unité = 1 px au zoom 1), le
 * temps en ticks de simulation (TICK_HZ par seconde).
 */

export const SL = {
  /** cadence de la simulation serveur */
  TICK_HZ: 20,
  /** un instantané réseau tous les N ticks (10 par seconde) */
  SNAP_EVERY: 2,
  /** rayon de l'arène circulaire : sortir du cercle, c'est mourir */
  WORLD_R: 2600,
  /** score (masse) d'un serpent qui naît */
  START_SCORE: 10,
  /** pas de boost en dessous de cette masse */
  BOOST_MIN_SCORE: 20,
  /** vitesse de croisière et en boost, unités par seconde */
  SPEED: 185,
  BOOST_SPEED: 370,
  /** masse perdue par seconde de boost */
  BOOST_DRAIN: 9,
  /** masse brûlée avant de lâcher une orbe de traînée */
  BOOST_DROP_MASS: 3,
  /** valeur de l'orbe de traînée (le reste de la masse brûlée est perdu) */
  BOOST_DROP_VALUE: 2,
  /** points du corps au maximum (le score, lui, continue de monter) */
  MAX_POINTS: 300,
  MIN_POINTS: 10,
  /** orbes « naturelles » maintenues sur la carte */
  NATURAL_ORBS: 1100,
  /** plafond absolu d'orbes (naturelles + dépouilles + traînées) */
  MAX_ORBS: 3200,
  /** durée de vie d'une orbe de dépouille ou de traînée */
  DROP_ORB_TTL_MS: 50_000,
  /** part de la masse d'un serpent mort rendue en orbes */
  DEATH_MASS_RATIO: 0.75,
  /** invulnérabilité à la naissance (ni tué, ni tueur) */
  SPAWN_GUARD_MS: 2_000,
  /** angle de direction quantifié sur ce nombre de pas (0..1023) */
  ANGLE_STEPS: 1024,
  /** écran des dalles, la caméra en dérive son champ */
  VIEW_W: 1920,
  VIEW_H: 1080,
  /** zoom de départ et zoom mini (dézoom progressif quand on grossit) */
  ZOOM_MAX: 1.15,
  ZOOM_MIN: 0.55,
  /** taille d'une case de la mini-carte transmise (positions divisées par ce pas) */
  MINIMAP_Q: 16,
} as const;

/** nombre de skins (index 0..SKIN_COUNT-1) ; noms et couleurs côté dalles */
export const SKIN_COUNT = 8;

// sortes d'orbes
export const ORB_BUBBLE = 0;
export const ORB_ICE = 1;
export const ORB_SHOT = 2;
export const ORB_DEATH = 3;
export const ORB_TRAIL = 4;

/** valeur des orbes naturelles par sorte */
export const NATURAL_VALUE: Readonly<Record<number, number>> = {
  [ORB_BUBBLE]: 1,
  [ORB_ICE]: 2,
  [ORB_SHOT]: 6,
};

/** rayon du serpent selon sa masse */
export function radiusOf(score: number): number {
  return 8 + Math.min(18, Math.sqrt(Math.max(0, score)) * 0.6);
}

/** nombre de points du corps selon la masse */
export function pointsOf(score: number): number {
  return Math.max(SL.MIN_POINTS, Math.min(SL.MAX_POINTS, 10 + Math.floor(Math.max(0, score) / 3.5)));
}

/** écart entre deux points du corps */
export function spacingOf(radius: number): number {
  return Math.max(6, radius * 0.62);
}

/** vitesse de rotation (rad/s) : un gros serpent tourne plus large */
export function turnRateOf(radius: number): number {
  return 5.5 / (1 + (radius - 8) / 10);
}

/** zoom de la caméra : dézoom progressif avec la taille */
export function zoomOf(score: number): number {
  const r = radiusOf(score);
  const t = Math.min(1, (r - 8) / 18);
  return SL.ZOOM_MAX - (SL.ZOOM_MAX - SL.ZOOM_MIN) * t;
}

/** taille affichée d'une orbe de dépouille selon sa valeur (0..3) */
export function dropSizeClass(value: number): number {
  if (value >= 12) return 3;
  if (value >= 6) return 2;
  if (value >= 3) return 1;
  return 0;
}
