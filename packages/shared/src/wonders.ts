import { cellAt } from './atlas';

export interface Wonder {
  id: string;
  name: string;
  lore: string;
  lat: number;
  lng: number;
}

/** Real natural landmarks. Holding one feeds your energy. */
export const WONDERS: readonly Wonder[] = [
  { id: 'everest', name: 'Everest', lore: 'The highest ground on Earth.', lat: 27.988, lng: 86.925 },
  {
    id: 'kilimanjaro',
    name: 'Kilimanjaro',
    lore: 'A snow-capped volcano above the savanna.',
    lat: -3.067,
    lng: 37.355,
  },
  {
    id: 'grand-canyon',
    name: 'Grand Canyon',
    lore: 'Two billion years of rock cut open by a river.',
    lat: 36.1,
    lng: -112.11,
  },
  {
    id: 'victoria-falls',
    name: 'Victoria Falls',
    lore: 'The smoke that thunders.',
    lat: -17.924,
    lng: 25.856,
  },
  {
    id: 'uluru',
    name: 'Uluru',
    lore: 'A red monolith in the heart of the outback.',
    lat: -25.344,
    lng: 131.036,
  },
  {
    id: 'angel-falls',
    name: 'Angel Falls',
    lore: 'The tallest uninterrupted waterfall.',
    lat: 5.97,
    lng: -62.536,
  },
  { id: 'matterhorn', name: 'Matterhorn', lore: 'The sharpest summit of the Alps.', lat: 45.976, lng: 7.658 },
  { id: 'fuji', name: 'Mount Fuji', lore: 'A near-perfect volcanic cone.', lat: 35.361, lng: 138.727 },
  {
    id: 'uyuni',
    name: 'Salar de Uyuni',
    lore: 'A salt flat that turns into a mirror.',
    lat: -20.134,
    lng: -67.489,
  },
  {
    id: 'iguazu',
    name: 'Iguazu Falls',
    lore: 'Nearly three hundred falls in one gorge.',
    lat: -25.6923,
    lng: -54.4354,
  },
  {
    id: 'baikal',
    name: 'Lake Baikal shore',
    lore: 'Beside the deepest lake on the planet.',
    lat: 52.622,
    lng: 106.297,
  },
  { id: 'dead-sea', name: 'Dead Sea shore', lore: 'The lowest dry land on Earth.', lat: 31.437, lng: 35.363 },
  { id: 'serengeti', name: 'Serengeti', lore: 'The plain of the great migration.', lat: -2.333, lng: 34.833 },
  {
    id: 'yellowstone',
    name: 'Yellowstone',
    lore: 'Geysers over a sleeping supervolcano.',
    lat: 44.46,
    lng: -110.83,
  },
  { id: 'geysir', name: 'Great Geysir', lore: 'The spring that named every geyser.', lat: 64.31, lng: -20.3 },
  {
    id: 'fiordland',
    name: 'Fiordland',
    lore: 'Glacier-carved sounds under constant rain.',
    lat: -45.4,
    lng: 167.4,
  },
  {
    id: 'richat',
    name: 'Eye of the Sahara',
    lore: 'A ringed dome you can see from orbit.',
    lat: 21.124,
    lng: -11.4,
  },
  { id: 'denali', name: 'Denali', lore: 'The roof of North America.', lat: 63.069, lng: -151.007 },
  {
    id: 'aconcagua',
    name: 'Aconcagua',
    lore: 'The highest summit outside Asia.',
    lat: -32.653,
    lng: -70.011,
  },
  { id: 'okavango', name: 'Okavango Delta', lore: 'A river that ends in the desert.', lat: -19.3, lng: 22.8 },
  {
    id: 'amazon-meet',
    name: 'Meeting of Waters',
    lore: 'Two rivers run side by side without mixing.',
    lat: -3.1408,
    lng: -59.9046,
  },
  {
    id: 'cappadocia',
    name: 'Fairy Chimneys',
    lore: 'Towers of soft rock shaped by the wind.',
    lat: 38.64,
    lng: 34.83,
  },
  {
    id: 'zhangjiajie',
    name: 'Sandstone Pillars',
    lore: 'Stone columns rising out of the mist.',
    lat: 29.33,
    lng: 110.44,
  },
  {
    id: 'kamchatka',
    name: 'Valley of Geysers',
    lore: 'Steam vents on a far volcanic coast.',
    lat: 54.43,
    lng: 160.14,
  },
];

let byCell: Map<string, Wonder> | null = null;
export const wonderCells = (): ReadonlyMap<string, Wonder> => {
  byCell ??= new Map(WONDERS.map((w) => [cellAt(w.lat, w.lng), w]));
  return byCell;
};
export const wonderAt = (cell: string) => wonderCells().get(cell);
