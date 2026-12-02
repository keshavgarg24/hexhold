import { leadingZeroBits } from '@hexhold/shared';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * Solves the sign-up proof of work. A phone's JavaScript engine has no WebCrypto, so the hash is done
 * in plain code, in short slices that let the screen keep animating.
 */
export async function solve(challenge: string, bits: number): Promise<number> {
  if (!bits) return 0;
  for (let n = 0; ; n++) {
    if (leadingZeroBits(sha256(utf8ToBytes(`${challenge}:${n}`))) >= bits) return n;
    if (n % 2000 === 1999) await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
