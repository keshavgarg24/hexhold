import { cellAt, distance } from '@hexhold/shared';
import { gridDisk, gridRingUnsafe } from 'h3-js';
import { game } from './game.svelte';
import { type City, worldData } from './world.svelte';

/** About 25 km, searched in steps so the terrain is fetched as it is needed. */
const SEARCH_RINGS = 72;
const SEARCH_STEP = 8;
/** A private start is moved this many cells away: roughly 5 to 12 km. */
const PRIVATE_NEAR = 15;
const PRIVATE_FAR = 34;

export class LocateError extends Error {}

/** Asks the browser, which asks the player. The position never leaves this device. */
export function position(): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new LocateError('This browser cannot find your location. Search for your town instead.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(coords),
      (failure) =>
        reject(
          new LocateError(
            failure.code === failure.PERMISSION_DENIED
              ? 'Location is switched off for this site. That is fine: search for your town, or just tap the map.'
              : 'Your location could not be found just now. Search for your town instead.',
          ),
        ),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 600_000 },
    );
  });
}

function ring(origin: string, radius: number): string[] {
  try {
    return gridRingUnsafe(origin, radius);
  } catch {
    // H3 cannot walk a ring across a pentagon.
    return gridDisk(origin, radius);
  }
}

/** The closest land hexagon to a point, searched ring by ring outwards. */
export async function nearestLand(lat: number, lng: number): Promise<string | null> {
  const origin = cellAt(lat, lng);
  await worldData.need([], [origin]);
  if (game.atlas.get(origin)) return origin;
  for (let radius = 1; radius <= SEARCH_RINGS; radius++) {
    // The whole next band is fetched at once, not ring by ring.
    if (radius % SEARCH_STEP === 1) await worldData.need([], gridDisk(origin, radius + SEARCH_STEP - 1));
    const found = ring(origin, radius).find((c) => game.atlas.get(c));
    if (found) return found;
  }
  return null;
}

/** A random land hexagon a short way off, so the capital does not mark where someone really is. */
export async function privateSpot(cell: string): Promise<string> {
  const around = gridDisk(cell, PRIVATE_FAR);
  await worldData.need([], around);
  const choices = around.filter(
    (c) => distance(cell, c) >= PRIVATE_NEAR && game.atlas.get(c) && !game.cells.has(c),
  );
  const random = crypto.getRandomValues(new Uint32Array(1))[0] as number;
  return choices[random % choices.length] ?? cell;
}

export function nearestCity(lat: number, lng: number): { city: City; km: number } | null {
  let best: City | null = null;
  let closest = Number.POSITIVE_INFINITY;
  const shrink = Math.cos((lat * Math.PI) / 180);
  for (const city of worldData.cities) {
    const gap = (city.lat - lat) ** 2 + ((city.lng - lng) * shrink) ** 2;
    if (gap < closest) {
      closest = gap;
      best = city;
    }
  }
  return best ? { city: best, km: Math.round(Math.sqrt(closest) * 111) } : null;
}
