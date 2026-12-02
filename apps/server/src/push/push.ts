import type { Db } from '../db/db';
import { log } from '../log';

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const DEVICES_PER_ACCOUNT = 5;
const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{16,}\]$/;
const SEND_TIMEOUT_MS = 8000;

export interface Notification {
  title: string;
  /** Never the content of a message: a lock screen is public. */
  body: string;
  data?: Record<string, string>;
  /** Which notification channel the phone files it under, so people can tune each kind. */
  channel?: 'presence' | 'messages';
  /** Seconds the push service keeps trying. A presence check is useless after it has expired. */
  ttl?: number;
}

/** Notifications to phones through Expo's free push service. */
export class Push {
  constructor(
    private readonly db: Db,
    private readonly send: typeof fetch = fetch,
  ) {}

  static valid(token: string) {
    return TOKEN.test(token);
  }

  /** A device belongs to whoever signed in on it last. */
  async register(accountId: string, token: string, platform: 'ios' | 'android') {
    await this.db.query(
      `INSERT INTO push_devices (token, account_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET account_id = EXCLUDED.account_id, platform = EXCLUDED.platform, last_seen = now()`,
      [token, accountId, platform],
    );
    // Only the newest few devices are kept, so an old phone does not keep getting messages.
    await this.db.query(
      `DELETE FROM push_devices WHERE account_id = $1 AND token NOT IN (
         SELECT token FROM push_devices WHERE account_id = $1 ORDER BY last_seen DESC LIMIT $2)`,
      [accountId, DEVICES_PER_ACCOUNT],
    );
  }

  async unregister(accountId: string, token: string) {
    await this.db.query('DELETE FROM push_devices WHERE token = $1 AND account_id = $2', [token, accountId]);
  }

  /** Best effort: a failure here is logged and never reaches the game. */
  async toAccount(accountId: string, note: Notification): Promise<void> {
    try {
      const devices = await this.db.query<{ token: string }>(
        'SELECT token FROM push_devices WHERE account_id = $1',
        [accountId],
      );
      if (!devices.length) return;
      const response = await this.send(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(
          devices.map((d) => ({
            to: d.token,
            title: note.title,
            body: note.body,
            data: note.data,
            sound: 'default',
            priority: 'high',
            channelId: note.channel ?? 'messages',
            ...(note.ttl ? { ttl: note.ttl } : {}),
            // A presence check must break through a focus mode that mutes everything else.
            ...(note.channel === 'presence' ? { interruptionLevel: 'time-sensitive' } : {}),
          })),
        ),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`push service answered ${response.status}`);
      const { data } = (await response.json()) as {
        data?: { status: string; details?: { error?: string } }[];
      };
      const gone = devices
        .filter((_, i) => data?.[i]?.details?.error === 'DeviceNotRegistered')
        .map((d) => d.token);
      for (const token of gone) await this.db.query('DELETE FROM push_devices WHERE token = $1', [token]);
    } catch (error) {
      log.warn('push failed', { error: (error as Error).message });
    }
  }
}
