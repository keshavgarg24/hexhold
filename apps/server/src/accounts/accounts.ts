import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  type Account,
  EMPTY_PROFILE,
  TERMS_VERSION,
  avatarKey,
  makeGameId,
  makeRecoveryKey,
  nameKey,
  nameProblem,
  normalizeRecoveryKey,
  parseGameId,
  randomAvatar,
} from '@hexhold/shared';
import { SignJWT, jwtVerify } from 'jose';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';
import type { Rooms } from '../rooms/rooms';

const ISSUER = 'hexhold';
const scryptAsync = promisify(scrypt) as (secret: string, salt: Buffer, length: number) => Promise<Buffer>;

const HASHES_AT_ONCE = 3;
const HASHES_WAITING = 60;
let hashing = 0;
const queue: (() => void)[] = [];

/** Key hashing is deliberately slow, so only a few run at once and the line has an end. */
async function derive(secret: string, salt: Buffer, length: number): Promise<Buffer> {
  if (hashing >= HASHES_AT_ONCE) {
    if (queue.length >= HASHES_WAITING)
      throw new HttpError(503, 'Sign-ins are very busy. Try again in a moment.');
    await new Promise<void>((resolve) => queue.push(resolve));
  } else hashing++;
  try {
    return await scryptAsync(secret, salt, length);
  } finally {
    const next = queue.shift();
    if (next) next();
    else hashing--;
  }
}

async function hashKey(key: string, salt = randomBytes(16)) {
  const hash = await derive(normalizeRecoveryKey(key), salt, 32);
  return `${salt.toString('base64url')}:${hash.toString('base64url')}`;
}

async function keyMatches(key: string, stored: string) {
  const [salt, expected] = stored.split(':') as [string, string];
  const actual = await hashKey(key, Buffer.from(salt, 'base64url'));
  return timingSafeEqual(Buffer.from(actual.split(':')[1] as string), Buffer.from(expected));
}

// Compared against when no account matches, so timing does not reveal which game IDs exist.
const DECOY = `${randomBytes(16).toString('base64url')}:${randomBytes(32).toString('base64url')}`;

export class Accounts {
  private readonly secret: Uint8Array;

  constructor(
    private readonly db: Db,
    private readonly rooms: Rooms,
    secret: string,
  ) {
    this.secret = new TextEncoder().encode(secret);
  }

  /** Accounts being erased right now, which must not be let back in meanwhile. */
  private readonly closing = new Set<string>();

  shut(id: string) {
    this.closing.add(id);
  }

  reopen(id: string) {
    this.closing.delete(id);
  }

  async nameStatus(name: string): Promise<{ available: boolean; problem: string | null }> {
    const problem = nameProblem(name);
    if (problem) return { available: false, problem };
    const taken = await this.db.query('SELECT 1 FROM accounts WHERE name_key = $1', [nameKey(name)]);
    return taken.length
      ? { available: false, problem: 'That name is taken.' }
      : { available: true, problem: null };
  }

  /** The caller must have confirmed their age and accepted the terms. */
  async register(name: string, color: string): Promise<Account> {
    const id = randomBytes(12).toString('base64url');
    const recoveryKey = makeRecoveryKey(randomInt);
    const recoveryHash = await hashKey(recoveryKey);

    // The database's unique indexes are the authority; retry if a random ID or look collides.
    for (let attempt = 0; attempt < 5; attempt++) {
      const status = await this.nameStatus(name);
      if (!status.available) throw new HttpError(409, status.problem as string);
      const gameId = makeGameId(randomInt);
      const avatar = randomAvatar(randomInt);
      try {
        await this.db.query(
          `INSERT INTO accounts (id, game_id, name, name_key, color, recovery_hash, profile, avatar, avatar_key,
             created_at, terms_version, terms_agreed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())`,
          [
            id,
            gameId,
            name,
            nameKey(name),
            color,
            recoveryHash,
            JSON.stringify(EMPTY_PROFILE),
            JSON.stringify(avatar),
            avatarKey(avatar),
            Date.now(),
            TERMS_VERSION,
          ],
        );
      } catch (error) {
        if ((error as { code?: string }).code === '23505') continue;
        throw error;
      }
      await this.rooms.enroll(this.rooms.publicWorld, id);
      return { token: await this.sign(id, 1), gameId, recoveryKey };
    }
    throw new HttpError(503, 'Could not create the account. Please try again.');
  }

  async signIn(gameId: string, recoveryKey: string): Promise<{ token: string }> {
    const canonical = parseGameId(gameId);
    const [row] = canonical
      ? await this.db.query<{
          id: string;
          recovery_hash: string;
          token_version: number;
          suspended_at: Date | null;
        }>('SELECT id, recovery_hash, token_version, suspended_at FROM accounts WHERE game_id = $1', [
          canonical,
        ])
      : [];
    const matches = await keyMatches(recoveryKey, row?.recovery_hash ?? DECOY);
    if (!row || !matches) throw new HttpError(401, 'That game ID and recovery key do not match.');
    // Said only to someone who holds the key.
    if (row.suspended_at) {
      throw new HttpError(
        403,
        'This account is suspended. Use "Report a problem" if you think that is wrong.',
      );
    }
    return { token: await this.sign(row.id, row.token_version) };
  }

  /** Asks for the recovery key again before something that cannot be undone. */
  async assertKey(id: string, recoveryKey: string) {
    const [row] = await this.db.query<{ recovery_hash: string }>(
      'SELECT recovery_hash FROM accounts WHERE id = $1',
      [id],
    );
    if (!(await keyMatches(recoveryKey, row?.recovery_hash ?? DECOY)) || !row) {
      throw new HttpError(401, 'That recovery key is not right.');
    }
  }

  /** Replacing the key also signs out every other session. */
  async rotateKey(id: string): Promise<Account> {
    const recoveryKey = makeRecoveryKey(randomInt);
    const [row] = await this.db.query<{ game_id: string; token_version: number }>(
      `UPDATE accounts SET recovery_hash = $2, token_version = token_version + 1 WHERE id = $1
       RETURNING game_id, token_version`,
      [id, await hashKey(recoveryKey)],
    );
    if (!row) throw new HttpError(404, 'Account not found.');
    // Every other session just signed out, so their phones must stop getting notifications.
    await this.db.query('DELETE FROM push_devices WHERE account_id = $1', [id]);
    return { token: await this.sign(id, row.token_version), gameId: row.game_id, recoveryKey };
  }

  async verify(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.secret, { issuer: ISSUER, algorithms: ['HS256'] });
      if (!payload.sub || this.closing.has(payload.sub)) return null;
      const [row] = await this.db.query<{ token_version: number }>(
        'SELECT token_version FROM accounts WHERE id = $1 AND suspended_at IS NULL',
        [payload.sub],
      );
      if (!row || row.token_version !== payload.ver) return null;
      // An account whose registration was interrupted is completed here.
      await this.rooms.enroll(this.rooms.publicWorld, payload.sub);
      return payload.sub;
    } catch {
      return null;
    }
  }

  private sign(id: string, version: number) {
    return new SignJWT({ ver: version })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(id)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime('90d')
      .sign(this.secret);
  }
}
