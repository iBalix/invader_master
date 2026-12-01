/**
 * Labyrinthe de Bar-Man : 31 x 19 cases, au format paysage de la dalle.
 *
 * Tracé original, généré sous contraintes puis figé ici (treillis de piliers
 * fusionnés, symétrie gauche/droite, AUCUNE impasse, tout connexe) : la poursuite
 * reste lisible et personne ne se fait coincer au fond d'un cul-de-sac.
 *
 *   #  mur néon
 *   .  verre (pac-gomme, 10 pts)
 *   o  pinte (super pac-gomme, 50 pts, rend les Spiritueux vulnérables)
 *   ' ' couloir vide (sorties du tunnel)
 *   C  la cave : maison des Spiritueux
 *   -  le comptoir : porte de la cave, franchissable par les Spiritueux seulement
 *
 * La ligne 9 est un tunnel : sortir à gauche fait réapparaître à droite.
 */

export const MAZE_W = 31;
export const MAZE_H = 19;

const LAYOUT: readonly string[] = [
  '###############################',
  '#o..#...#.............#...#..o#',
  '#.#.#.#.#.###########.#.#.#.#.#',
  '#...#.#.#...#.....#...#.#.#...#',
  '#.###.#.###.#.###.#.###.#.###.#',
  '#.#...#.....#.....#.....#...#.#',
  '#.#.#.#.#######.#######.#.#.#.#',
  '#.....#...#.........#...#.....#',
  '#########.#.###-###.#.#########',
  '     .....#.#CCCCC#.#.....     ',
  '#.#####.###.#######.###.#####.#',
  '#.....#.................#.....#',
  '#####.#######.###.#######.#####',
  '#...#.#.....#.....#.....#.#...#',
  '#.#.#.#.###.###.###.###.#.#.#.#',
  '#.#...#...#...#.#...#...#...#.#',
  '#.#######.#.#.#.#.#.#.#######.#',
  '#o........#.........#........o#',
  '###############################',
];

export const TILE_WALL = 0;
export const TILE_PATH = 1;
export const TILE_CAVE = 2;
export const TILE_DOOR = 3;

export const ITEM_NONE = 0;
export const ITEM_GLASS = 1;
export const ITEM_PINT = 2;

/** sortie de la cave, juste au-dessus du comptoir */
export const CAVE_EXIT = { x: 15, y: 7 } as const;
/** cœur de la cave, là où un Spiritueux mangé revient se reformer */
export const CAVE_CENTER = { x: 15, y: 9 } as const;
/** places d'attente dans la cave */
export const CAVE_SLOTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 15, y: 9 },
  { x: 13, y: 9 },
  { x: 17, y: 9 },
  { x: 14, y: 9 },
];
/** départ des Bar-Men : le long couloir sous la cave */
export const PLAYER_SPAWNS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 14, y: 11 },
  { x: 16, y: 11 },
  { x: 12, y: 11 },
  { x: 18, y: 11 },
];
/** coins visés par les Spiritueux en phase de dispersion */
export const SCATTER_CORNERS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 29, y: 1 },
  { x: 1, y: 1 },
  { x: 29, y: 17 },
  { x: 1, y: 17 },
];

export interface MazeData {
  /** type de case, index y * MAZE_W + x */
  tiles: Uint8Array;
  /** objets de départ (verres, pintes), même index */
  items: Uint8Array;
  itemCount: number;
}

function parse(): MazeData {
  const tiles = new Uint8Array(MAZE_W * MAZE_H);
  const items = new Uint8Array(MAZE_W * MAZE_H);
  let itemCount = 0;
  const spawnKeys = new Set(PLAYER_SPAWNS.map((p) => p.y * MAZE_W + p.x));
  for (let y = 0; y < MAZE_H; y += 1) {
    const row = LAYOUT[y];
    for (let x = 0; x < MAZE_W; x += 1) {
      const i = y * MAZE_W + x;
      const ch = row[x];
      if (ch === '#') tiles[i] = TILE_WALL;
      else if (ch === 'C') tiles[i] = TILE_CAVE;
      else if (ch === '-') tiles[i] = TILE_DOOR;
      else tiles[i] = TILE_PATH;
      // pas de verre sous les Bar-Men au départ : ils le "mangeraient" à la frame 0
      if (ch === '.' && !spawnKeys.has(i)) {
        items[i] = ITEM_GLASS;
        itemCount += 1;
      } else if (ch === 'o') {
        items[i] = ITEM_PINT;
        itemCount += 1;
      }
    }
  }
  return { tiles, items, itemCount };
}

export const MAZE: MazeData = parse();

export function wrapX(x: number): number {
  return ((x % MAZE_W) + MAZE_W) % MAZE_W;
}

export function tileAt(x: number, y: number): number {
  if (y < 0 || y >= MAZE_H) return TILE_WALL;
  return MAZE.tiles[y * MAZE_W + wrapX(x)];
}

/** case praticable par un Bar-Man (jamais la cave ni le comptoir) */
export function openForPlayer(x: number, y: number): boolean {
  return tileAt(x, y) === TILE_PATH;
}

/** case praticable par un Spiritueux ; la cave seulement s'il y rentre ou en sort */
export function openForGhost(x: number, y: number, allowCave: boolean): boolean {
  const t = tileAt(x, y);
  if (t === TILE_PATH) return true;
  return allowCave && (t === TILE_CAVE || t === TILE_DOOR);
}
