import { OfflineManager, type OfflinePack } from '@maplibre/maplibre-react-native';
import { WORLD_URL } from '../config';
import { storage } from './storage';

const KEY = 'hexhold.offline-world';
/** Every zoom level up to this one: the whole planet, a few megabytes, enough to look around without a signal. */
const MAX_ZOOM = 4;

export const worldStyle = {
  version: 8 as const,
  sources: {
    relief: {
      type: 'raster' as const,
      tiles: [`${WORLD_URL}/tiles/{z}/{x}/{y}.webp`],
      tileSize: 256,
      maxzoom: 6,
    },
    rivers: { type: 'geojson' as const, data: `${WORLD_URL}/rivers.geojson` },
  },
  layers: [
    { id: 'sea', type: 'background' as const, paint: { 'background-color': '#0b2234' } },
    { id: 'relief', type: 'raster' as const, source: 'relief' },
    {
      id: 'rivers',
      type: 'line' as const,
      source: 'rivers',
      minzoom: 5,
      paint: { 'line-color': '#41a0dc', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 10, 2] },
    },
  ],
};

/** Keep far more recently viewed tiles on the phone, so places you have been open instantly. */
export const raiseCache = () =>
  OfflineManager.setMaximumAmbientCacheSize?.(300 * 1024 * 1024)?.catch(() => {});

export async function offlineState(): Promise<'none' | 'ready'> {
  return (await storage.get(KEY)) ? 'ready' : 'none';
}

/** Downloads the world overview after the app is installed, never as part of it. Reports 0 to 100. */
export async function downloadWorld(onProgress: (percent: number) => void): Promise<void> {
  await removeWorld();
  await new Promise<void>((resolve, reject) => {
    OfflineManager.createPack(
      {
        mapStyle: JSON.stringify(worldStyle),
        bounds: [-180, -85, 180, 85],
        minZoom: 0,
        maxZoom: MAX_ZOOM,
        metadata: { name: 'world' },
      },
      (_pack: OfflinePack, status) => {
        onProgress(Math.round(status.percentage));
        if (status.state === 'complete') {
          void storage.set(KEY, '1').then(resolve);
        }
      },
      (_pack: OfflinePack, error) => reject(new Error(error.message)),
    ).catch(reject);
  });
}

export async function removeWorld(): Promise<void> {
  const packs = await OfflineManager.getPacks();
  for (const pack of packs) if (pack.metadata?.name === 'world') await OfflineManager.deletePack(pack.id);
  await storage.remove(KEY);
}
