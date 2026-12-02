import type { MapSpec } from '@hexhold/shared/map';

export type TileView = 'atlas' | 'elevation';

export type ToWorker =
  | { type: 'map'; key: string; spec: MapSpec }
  | { type: 'draw'; id: number; key: string; view: TileView; z: number; x: number; y: number; scale: number }
  | { type: 'cancel'; id: number };

export type FromWorker =
  | { type: 'drawn'; id: number; image: ImageBitmap; cells: number; milliseconds: number }
  | { type: 'failed'; id: number; message: string };
