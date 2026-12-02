import { gunzipSync } from 'fflate';

/** Unpacks a gzip file, or returns plain bytes untouched when the server already did it. */
export function unpackBytes(data: Uint8Array): Uint8Array {
  return data[0] === 0x1f && data[1] === 0x8b ? gunzipSync(data) : data;
}
