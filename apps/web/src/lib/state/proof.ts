import { leadingZeroBits } from '@hexhold/shared';

const BATCH = 512;

/** Solves the sign-up proof of work. Typically takes a second or so, in small slices that keep the page alive. */
export async function solve(challenge: string, bits: number): Promise<number> {
  if (!bits) return 0;
  const encoder = new TextEncoder();
  for (let start = 0; ; start += BATCH) {
    const digests = await Promise.all(
      Array.from({ length: BATCH }, (_, i) =>
        crypto.subtle.digest('SHA-256', encoder.encode(`${challenge}:${start + i}`)),
      ),
    );
    const found = digests.findIndex((digest) => leadingZeroBits(new Uint8Array(digest)) >= bits);
    if (found >= 0) return start + found;
  }
}
