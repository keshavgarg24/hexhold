/*
 * Named places from GeoNames (CC BY 4.0). The order is stored in the map files, so only append.
 * `weight` decides which names win when there is not room for all of them.
 */
export const PLACE_KINDS = [
  { id: 'capital', name: 'Capital city', group: 'settlement', weight: 100 },
  { id: 'city', name: 'City', group: 'settlement', weight: 90 },
  { id: 'town', name: 'Town', group: 'settlement', weight: 70 },
  { id: 'village', name: 'Village', group: 'settlement', weight: 30 },
  { id: 'peak', name: 'Mountain', group: 'nature', weight: 55 },
  { id: 'volcano', name: 'Volcano', group: 'nature', weight: 75 },
  { id: 'pass', name: 'Mountain pass', group: 'nature', weight: 40 },
  { id: 'island', name: 'Island', group: 'nature', weight: 50 },
  { id: 'cape', name: 'Cape', group: 'nature', weight: 35 },
  { id: 'valley', name: 'Valley or gorge', group: 'nature', weight: 25 },
  { id: 'desert', name: 'Desert', group: 'nature', weight: 60 },
  { id: 'lake', name: 'Lake', group: 'water', weight: 45 },
  { id: 'waterfall', name: 'Waterfall', group: 'water', weight: 50 },
  { id: 'spring', name: 'Spring', group: 'water', weight: 15 },
  { id: 'glacier', name: 'Glacier', group: 'water', weight: 40 },
  { id: 'bay', name: 'Bay', group: 'water', weight: 30 },
  { id: 'park', name: 'Park or reserve', group: 'nature', weight: 48 },
  { id: 'airport', name: 'Airport', group: 'landmark', weight: 65 },
  { id: 'station', name: 'Railway station', group: 'landmark', weight: 20 },
  { id: 'port', name: 'Port', group: 'landmark', weight: 38 },
  { id: 'castle', name: 'Castle, fort or palace', group: 'landmark', weight: 52 },
  { id: 'monument', name: 'Monument or ruin', group: 'landmark', weight: 46 },
  { id: 'museum', name: 'Museum', group: 'landmark', weight: 28 },
  { id: 'university', name: 'University', group: 'landmark', weight: 42 },
  { id: 'stadium', name: 'Stadium', group: 'landmark', weight: 32 },
  { id: 'lighthouse', name: 'Lighthouse', group: 'landmark', weight: 26 },
  { id: 'dam', name: 'Dam', group: 'landmark', weight: 22 },
  { id: 'forest', name: 'Forest', group: 'nature', weight: 36 },
  { id: 'shrine', name: 'Temple, shrine or monastery', group: 'landmark', weight: 34 },
  // Found by search only: an area this large has no single point worth labelling on the map.
  { id: 'country', name: 'Country', group: 'region', weight: 95 },
  { id: 'region', name: 'State or province', group: 'region', weight: 62 },
] as const;

export type PlaceKindId = (typeof PLACE_KINDS)[number]['id'];
export const placeKind = (index: number) => PLACE_KINDS[index] ?? PLACE_KINDS[3];

/** One entry in the map files: name, kind (index into PLACE_KINDS), latitude, longitude, population. */
export type PlaceRow = [name: string, kind: number, lat: number, lng: number, population: number];

/** Strips accents and punctuation, so "Zürich" is found by typing "zurich". */
export const searchText = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A name as it is matched: spaces are ignored, so "Machu Picchu" finds "Machupicchu". */
export const searchKey = (name: string) => searchText(name).replaceAll(' ', '');

/**
 * Which search file a name belongs in: its first two letters. Prefixes too common for one file
 * (listed in `search/split.json`) are divided again by one more letter, as often as needed.
 */
export const searchShard = (name: string, letters = 2): string | null => {
  const key = [...searchKey(name)].slice(0, letters);
  if (key.length < letters) return null;
  // Latin letters get a readable file name; other scripts are grouped by their character codes.
  return key.map((c) => (/[a-z0-9]/.test(c) ? c : `u${(c.codePointAt(0) as number) >> 8}-`)).join('');
};
