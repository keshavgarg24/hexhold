// Decides what one hexagon is, from real land cover and the things around it.
import type { LandTerrain } from '../../../packages/shared/src/terrain';

/** Classes of the Copernicus 100 m land cover map (CGLS-LC100, discrete classification). */
export const LC = {
  none: 0,
  shrubs: 20,
  herbaceous: 30,
  crops: 40,
  built: 50,
  bare: 60,
  snow: 70,
  freshWater: 80,
  wetland: 90,
  moss: 100,
  sea: 200,
} as const;

export const isForest = (cover: number) => cover >= 111 && cover <= 126;
export const isWater = (cover: number) => cover === LC.freshWater || cover === LC.sea;

/** What to assume where the land-cover map does not reach, by Köppen class. */
const BY_CLIMATE: Record<number, LandTerrain> = {
  1: 'rainforest',
  2: 'monsoon',
  3: 'savanna',
  4: 'desert',
  5: 'colddesert',
  6: 'steppe',
  7: 'coldsteppe',
  8: 'scrub',
  9: 'scrub',
  10: 'scrub',
  11: 'subtropical',
  12: 'woodland',
  13: 'woodland',
  14: 'subtropical',
  15: 'meadow',
  16: 'meadow',
  17: 'grassland',
  18: 'grassland',
  19: 'taiga',
  20: 'taiga',
  21: 'grassland',
  22: 'coldwoods',
  23: 'taiga',
  24: 'taiga',
  25: 'grassland',
  26: 'coldwoods',
  27: 'taiga',
  28: 'taiga',
  29: 'tundra',
  30: 'ice',
};

const tropical = (climate: number) => climate >= 1 && climate <= 3;
const continental = (climate: number) => climate >= 17 && climate <= 28;

function forest(cover: number, climate: number): LandTerrain {
  const open = cover >= 121;
  const leaf = cover % 10;
  if (open && (climate === 3 || climate === 6)) return 'savanna';
  if (open) return 'openwoods';
  if (leaf === 1) return 'taiga';
  if (leaf === 2) return climate === 3 ? 'monsoon' : tropical(climate) ? 'rainforest' : 'evergreen';
  if (leaf === 3) return 'larch';
  if (leaf === 4) return tropical(climate) ? 'monsoon' : 'broadleaf';
  if (leaf === 5) return 'coldwoods';
  if (climate === 1) return 'rainforest';
  if (tropical(climate)) return 'monsoon';
  return continental(climate) ? 'taiga' : 'woodland';
}

export interface Ground {
  /** The commonest land class among the samples, or 0 where there is no data. */
  cover: number;
  climate: number;
  /** Ruggedness class 0 to 7. */
  relief: number;
  elevation: number;
  latitude: number;
  coast: boolean;
  /** Inside a Natural Earth urban area or glacier. */
  urbanArea: boolean;
  glacier: boolean;
}

export function terrainOf(g: Ground): LandTerrain {
  const { cover, climate, relief, elevation, latitude } = g;
  if (cover === LC.built) return g.urbanArea ? 'city' : 'town';

  if (cover === LC.snow || g.glacier || (cover === LC.none && climate === 30)) {
    if (climate === 30 && (Math.abs(latitude) > 62 || relief < 6)) return 'ice';
    return relief >= 4 || elevation > 2000 ? 'glacier' : 'ice';
  }
  if ((elevation > 4800 && relief >= 6 && !isForest(cover)) || elevation > 6200) return 'peak';
  if (isForest(cover)) return relief >= 6 ? 'mountainforest' : forest(cover, climate);
  if (cover === LC.crops) return 'farmland';
  if (cover === LC.wetland) return tropical(climate) && g.coast ? 'mangrove' : 'wetland';
  if (relief >= 7 || (relief >= 6 && elevation > 1200)) return 'mountain';
  if (cover === LC.moss) return 'tundra';

  if (cover === LC.shrubs) {
    if (climate === 4 || climate === 5) return 'drylandscrub';
    if (climate === 29) return 'tundra';
    if (climate === 3 || climate === 6) return 'savanna';
    return 'scrub';
  }
  if (cover === LC.herbaceous) {
    if (climate === 29) return elevation > 2500 ? 'alpine' : 'tundra';
    if (climate === 30) return 'tundra';
    if (elevation > 3500 && relief <= 3) return 'plateau';
    if (elevation > 2500) return 'alpine';
    if (relief >= 5) return 'hills';
    if (climate === 3) return 'savanna';
    if (climate === 4 || climate === 5) return 'drylandscrub';
    if (climate === 6) return 'steppe';
    if (climate === 7) return 'coldsteppe';
    return climate >= 8 && climate <= 16 ? 'meadow' : 'grassland';
  }
  if (cover === LC.bare) {
    if (relief >= 4 || elevation > 2500 || climate >= 29) return 'barren';
    if (climate === 4 || climate === 6) return 'desert';
    if (climate === 5 || climate === 7) return 'colddesert';
    return 'barren';
  }

  const guess = BY_CLIMATE[climate] ?? 'grassland';
  if (guess !== 'ice' && relief >= 6) return 'mountain';
  return guess !== 'ice' && relief >= 5 ? 'hills' : guess;
}
