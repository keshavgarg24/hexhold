import type { FoundPlace } from '@hexhold/shared';
import { storage } from './storage';

const KEY = 'hexhold.recent-places';

export async function recentPlaces(): Promise<FoundPlace[]> {
  try {
    return JSON.parse((await storage.get(KEY)) ?? '[]') as FoundPlace[];
  } catch {
    return [];
  }
}

export async function rememberPlace(place: FoundPlace): Promise<void> {
  const others = (await recentPlaces()).filter((p) => p.lat !== place.lat || p.lng !== place.lng);
  await storage.set(KEY, JSON.stringify([place, ...others].slice(0, 4))).catch(() => {});
}
