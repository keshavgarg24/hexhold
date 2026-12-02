import { createHmac } from 'node:crypto';
import type { SupportReason } from '@hexhold/shared';
import type { Db } from '../db/db';
import { HttpError } from '../http/errors';

/** How many reports are taken in a day, from one email, from one address and from everyone. */
const PER_EMAIL = 5;
const PER_SOURCE = 20;
const PER_DAY = 3000;
/** Reports are kept this long, as the privacy notice says. */
export const SUPPORT_DAYS_KEPT = 180;
const INBOX_SIZE = 100;

export interface SupportInput {
  reason: SupportReason;
  email: string;
  message: string;
  context: Record<string, unknown>;
  accountId: string | null;
  address: string;
}

/** Reports from people to whoever runs the site. */
export class Support {
  constructor(
    private readonly db: Db,
    private readonly secret: string,
  ) {}

  async create(input: SupportInput): Promise<void> {
    const source = createHmac('sha256', this.secret).update(input.address).digest('base64url').slice(0, 22);
    const [seen] = await this.db.query<{ email: string; source: string; everyone: string }>(
      `SELECT count(*) FILTER (WHERE email = $1) AS email,
              count(*) FILTER (WHERE source = $2) AS source,
              count(*) AS everyone
         FROM support_requests WHERE created_at > now() - interval '1 day'`,
      [input.email, source],
    );
    if (Number(seen?.email) >= PER_EMAIL || Number(seen?.source) >= PER_SOURCE) {
      throw new HttpError(429, 'We already have your reports. Please give us time to answer.');
    }
    if (Number(seen?.everyone) >= PER_DAY) {
      throw new HttpError(429, 'Too many reports today. Please try again tomorrow.');
    }
    await this.db.query(
      `INSERT INTO support_requests (reason, email, message, account_id, context, source)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [input.reason, input.email, input.message, input.accountId, JSON.stringify(input.context), source],
    );
  }

  open() {
    return this.db.query(
      `SELECT s.id, s.reason, s.email, s.message, a.game_id AS "gameId", s.context,
              s.created_at AS "createdAt"
         FROM support_requests s LEFT JOIN accounts a ON a.id = s.account_id
        WHERE s.status = 'open' ORDER BY s.created_at LIMIT $1`,
      [INBOX_SIZE],
    );
  }

  async close(id: number) {
    const rows = await this.db.query(
      `UPDATE support_requests SET status = 'closed', closed_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'open' RETURNING id`,
      [id],
    );
    if (!rows.length) throw new HttpError(404, 'No open report has that number.');
  }

  async prune() {
    await this.db.query('DELETE FROM support_requests WHERE created_at < now() - make_interval(days => $1)', [
      SUPPORT_DAYS_KEPT,
    ]);
  }
}
