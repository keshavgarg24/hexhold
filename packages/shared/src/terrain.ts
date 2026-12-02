export interface TerrainRule {
  label: string;
  color: string;
  /** Energy to claim a wild cell. */
  cost: number;
  points: number;
  defense: number;
  /** How hard it is to carry supplies across, used by the Lifeline network. */
  friction: number;
}

const rule = (
  label: string,
  color: string,
  cost: number,
  points: number,
  defense: number,
  friction: number,
): TerrainRule => ({
  label,
  color,
  cost,
  points,
  defense,
  friction,
});

export const TERRAIN = {
  city: rule('City', '#b9aca0', 3, 8, 2, 0.6),
  town: rule('Town', '#c8b59a', 2, 6, 1, 0.7),
  farmland: rule('Farmland', '#b8bf5a', 1, 4, 0, 0.9),
  ice: rule('Ice sheet', '#e9f1f0', 3, 1, 0, 3.4),
  glacier: rule('Mountain glacier', '#cfe6ee', 4, 2, 2, 3.8),
  tundra: rule('Tundra', '#a7a98f', 2, 1, 0, 2.2),
  taiga: rule('Needleleaf forest', '#3f6a4c', 2, 2, 1, 2.2),
  larch: rule('Larch forest', '#6c7f4a', 2, 2, 1, 2),
  broadleaf: rule('Broadleaf forest', '#4f8a3a', 2, 3, 1, 1.8),
  evergreen: rule('Evergreen forest', '#35784a', 2, 3, 1, 2),
  openwoods: rule('Open woodland', '#7fa052', 1, 3, 0, 1.3),
  mountainforest: rule('Mountain forest', '#4f6446', 3, 4, 3, 3),
  wetland: rule('Wetland', '#5f9884', 2, 3, 1, 2.6),
  mangrove: rule('Coastal swamp', '#3d7a68', 3, 3, 2, 2.8),
  coldwoods: rule('Mixed forest', '#587f4b', 2, 3, 1, 1.8),
  woodland: rule('Temperate woodland', '#689649', 1, 3, 1, 1.5),
  meadow: rule('Meadow', '#82aa4f', 1, 3, 0, 1),
  grassland: rule('Continental grassland', '#98ad55', 1, 3, 0, 1),
  subtropical: rule('Subtropical plain', '#78a44a', 1, 3, 0, 1.2),
  scrub: rule('Mediterranean scrub', '#9d9f58', 1, 2, 0, 1.2),
  steppe: rule('Dry steppe', '#c3a965', 1, 2, 0, 1.2),
  coldsteppe: rule('Cold steppe', '#b6ac7c', 1, 2, 0, 1.3),
  savanna: rule('Savanna', '#b3ab52', 1, 2, 0, 1.3),
  monsoon: rule('Monsoon forest', '#4d8d43', 2, 4, 1, 2.2),
  rainforest: rule('Rainforest', '#2d7240', 3, 4, 2, 2.8),
  desert: rule('Sand desert', '#e6c688', 2, 1, 0, 2.4),
  drylandscrub: rule('Desert scrub', '#c9b274', 1, 1, 0, 1.8),
  barren: rule('Bare rock', '#a99a88', 2, 1, 1, 2),
  alpine: rule('Alpine meadow', '#a3b27a', 2, 2, 1, 1.8),
  colddesert: rule('Cold desert', '#cfbb93', 2, 1, 0, 2.2),
  hills: rule('Hills', '#9b8d57', 2, 3, 1, 1.8),
  plateau: rule('High plateau', '#ac9668', 2, 2, 1, 1.9),
  mountain: rule('Mountains', '#8c7a68', 4, 4, 3, 3.2),
  peak: rule('High peaks', '#cfd2d0', 6, 6, 4, 4.5),
} as const satisfies Record<string, TerrainRule>;

export type LandTerrain = keyof typeof TERRAIN;
export type Terrain = 'ocean' | 'lake' | LandTerrain;

/** The byte stored for each cell is an index into this list, so only ever append to it. */
export const TERRAIN_ORDER: readonly Terrain[] = [
  'ocean',
  'lake',
  ...(Object.keys(TERRAIN) as LandTerrain[]),
];

export const TERRAIN_BITS = 0x3f;
export const COAST_BIT = 0x40;
/** Fresh water in or beside the cell: a river, stream or lake shore. */
export const RIVER_BIT = 0x80;

/** The grid the game is played on: hexagons about 350 m across. */
export const WORLD_RESOLUTION = 9;
/** A coarser copy of the Earth, used when zoomed out and for climate and ruggedness. */
export const OVERVIEW_RESOLUTION = 7;
/** Overview files and detail packs each cover one cell of this resolution. */
export const TILE_RESOLUTION = 2;
/** Fine terrain is read in blocks covering one cell of this resolution, about 16,800 hexagons. */
export const BLOCK_RESOLUTION = 4;
/** Heights are stored at this resolution, which is as fine as the elevation data really is. */
export const HEIGHT_RESOLUTION = 8;
export const WORLD_VERSION = 5;
export const TILE_FILE = 'hxt';
export const PACK_FILE = 'hxd';

export const isLand = (terrain: Terrain): terrain is LandTerrain => terrain !== 'ocean' && terrain !== 'lake';

/** The Köppen-Geiger climate classes, in the order the climate map numbers them. */
export const CLIMATES: readonly (readonly [code: string, name: string])[] = [
  ['', 'Unrecorded'],
  ['Af', 'Tropical rainforest'],
  ['Am', 'Tropical monsoon'],
  ['Aw', 'Tropical savanna'],
  ['BWh', 'Hot desert'],
  ['BWk', 'Cold desert'],
  ['BSh', 'Hot steppe'],
  ['BSk', 'Cold steppe'],
  ['Csa', 'Mediterranean, hot summers'],
  ['Csb', 'Mediterranean, warm summers'],
  ['Csc', 'Mediterranean, cool summers'],
  ['Cwa', 'Humid subtropical, dry winters'],
  ['Cwb', 'Subtropical highland'],
  ['Cwc', 'Cold subtropical highland'],
  ['Cfa', 'Humid subtropical'],
  ['Cfb', 'Oceanic'],
  ['Cfc', 'Subpolar oceanic'],
  ['Dsa', 'Continental, dry hot summers'],
  ['Dsb', 'Continental, dry warm summers'],
  ['Dsc', 'Subarctic, dry summers'],
  ['Dsd', 'Subarctic, extreme winters'],
  ['Dwa', 'Continental, dry winters, hot summers'],
  ['Dwb', 'Continental, dry winters, warm summers'],
  ['Dwc', 'Subarctic, dry winters'],
  ['Dwd', 'Subarctic, extreme dry winters'],
  ['Dfa', 'Humid continental, hot summers'],
  ['Dfb', 'Humid continental, warm summers'],
  ['Dfc', 'Subarctic'],
  ['Dfd', 'Subarctic, extreme winters'],
  ['ET', 'Tundra'],
  ['EF', 'Ice cap'],
];

/** Upper bounds, in metres, of the eight ruggedness classes stored for each cell. */
export const RELIEF_STEPS = [15, 40, 80, 150, 250, 400, 700, Number.POSITIVE_INFINITY] as const;
export const RELIEF_NAMES = [
  'Flat',
  'Nearly flat',
  'Gently rolling',
  'Rolling',
  'Hilly',
  'Rugged',
  'Very rugged',
  'Precipitous',
] as const;
export const CLIMATE_BITS = 0x1f;
export const RELIEF_SHIFT = 5;
