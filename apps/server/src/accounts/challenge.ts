import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { leadingZeroBits } from '@hexhold/shared';
import { HttpError } from '../http/errors';

const LIFETIME_MS = 5 * 60_000;
const REMEMBERED = 100_000;

/**
 * A small proof of work asked of anyone creating an account. It costs a person a moment and a
 * mass sign-up bot real money, with no outside service, tracking or puzzle to solve by hand.
 */
export class Challenges {
  private readonly used = new Set<string>();

  constructor(
    private readonly secret: string,
    readonly bits: number,
    private readonly now: () => number = Date.now,
  ) {}

  private sign(body: string) {
    return createHmac('sha256', this.secret).update(`challenge:${body}`).digest('base64url');
  }

  issue() {
    const body = `${randomBytes(12).toString('base64url')}.${this.now() + LIFETIME_MS}`;
    return { challenge: `${body}.${this.sign(body)}`, bits: this.bits };
  }

  verify(proof: { challenge: string; solution: number } | undefined) {
    if (!this.bits) return;
    const fail = () => new HttpError(400, 'The sign-up check expired or failed. Please try again.');
    if (!proof) throw fail();
    const [nonce, expires, signature] = proof.challenge.split('.');
    const expected = this.sign(`${nonce}.${expires}`);
    if (
      !signature ||
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ||
      Number(expires) < this.now() ||
      this.used.has(proof.challenge)
    ) {
      throw fail();
    }
    const digest = createHash('sha256').update(`${proof.challenge}:${proof.solution}`).digest();
    if (leadingZeroBits(digest) < this.bits) throw fail();
    // Each challenge works once.
    if (this.used.size >= REMEMBERED) this.used.clear();
    this.used.add(proof.challenge);
  }
}
