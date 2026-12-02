// Kept on the server so the app's own code cannot give the hiding places away.
import { cellAt, distance } from '@hexhold/shared';
import { cellToLatLng } from 'h3-js';

interface Secret {
  id: string;
  title: string;
  text: string;
  found: (cell: string, capital: string | null) => boolean;
}

const near = (lat: number, lng: number, radius: number) => {
  let target: string | null = null;
  return (cell: string) => {
    target ??= cellAt(lat, lng);
    return distance(cell, target) <= radius;
  };
};

function antipodeOf(cell: string): string {
  const [lat, lng] = cellToLatLng(cell);
  return cellAt(-lat, lng > 0 ? lng - 180 : lng + 180);
}

export const SECRETS: readonly Secret[] = [
  {
    id: 'null-island',
    title: 'Null Island',
    text: 'Zero north, zero east. No island is here, only a weather buoy, yet countless broken maps send people to this spot.',
    found: near(0, 0, 56),
  },
  {
    id: 'point-nemo',
    title: 'Point Nemo',
    text: 'The place in the ocean farthest from any land. The nearest people are often astronauts passing overhead.',
    found: near(-48.877, -123.393, 370),
  },
  {
    id: 'triangle',
    title: 'The Triangle',
    text: 'Your compass spins for a moment, then settles. The records show ships here sink no more often than elsewhere.',
    found: near(25.8, -70.5, 518),
  },
  {
    id: 'deep',
    title: 'The Deepest Place',
    text: 'Almost eleven kilometres of water lie below you. Everest would vanish here with room to spare.',
    found: near(11.35, 142.2, 259),
  },
  {
    id: 'far-from-sea',
    title: 'Farthest From Any Sea',
    text: 'No point on land is farther from an ocean than this one. You would walk over 2,000 kilometres to reach a beach.',
    found: near(46.28, 86.67, 259),
  },
  {
    id: 'dragons',
    title: 'Here Be Dragons',
    text: 'Old mapmakers filled empty water with monsters. This one seems pleased that somebody finally came looking.',
    found: near(-57, 84, 777),
  },
  {
    id: 'antipode',
    title: 'The Other Side',
    text: 'Dig straight down from your capital and this is where you would come out.',
    found: (cell, capital) => !!capital && distance(cell, antipodeOf(capital)) <= 370,
  },
];

export const secretById = (id: string) => SECRETS.find((s) => s.id === id);
