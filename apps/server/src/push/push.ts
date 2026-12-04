import type { Db } from '../db/db';
import { log } from '../log';
import type { Fcm } from './fcm';

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const DEVICES_PER_ACCOUNT = 5;
const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{16,}\]$/;
// A phone's own Firebase token, as the Android app sends it.
const FCM_TOKEN = /^[A-Za-z0-9_-]{10,}:[A-Za-z0-9_-]{60,}$/;
const SEND_TIMEOUT_MS = 8000;

/** Each kind of notification has its own channel on the phone, with its own sound. */
export type Channel = 'presence' | 'messages' | 'rooms' | 'streak' | 'game';
export const CHANNEL_SOUNDS: Record<Channel, string> = {
  presence: 'hys_checkin',
  messages: 'hys_message',
  rooms: 'hys_room',
  streak: 'hys_streak',
  game: 'hys_game',
};

export interface Notification {
  title: string;
  /** Never the content of a message: a lock screen is public. */
  body: string;
  data?: Record<string, string>;
  /** Which notification channel the phone files it under, so people can tune each kind. */
  channel?: Channel;
  /** Seconds the push service keeps trying. A presence check is useless after it has expired. */
  ttl?: number;
}

/** Notifications to phones through Expo's free push service. */
export class Push {
  constructor(
    private readonly db: Db,
    private readonly send: typeof fetch = fetch,
    private readonly fcm: Fcm | null = null,
  ) {}

  static valid(token: string) {
    return TOKEN.test(token) || FCM_TOKEN.test(token);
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
      const direct = devices.filter((d) => FCM_TOKEN.test(d.token));
      if (this.fcm) for (const { token } of direct) await this.viaFirebase(token, note);
      const relayed = devices.filter((d) => TOKEN.test(d.token));
      if (relayed.length) await this.viaExpo(relayed, note);
    } catch (error) {
      log.warn('push failed', { error: (error as Error).message });
    }
  }

  private async viaFirebase(token: string, note: Notification) {
    const channel = note.channel ?? 'messages';
    const gone = await this.fcm?.deliver(token, {
      title: note.title,
      body: note.body,
      data: note.data ?? {},
      channel,
      sound: CHANNEL_SOUNDS[channel],
      ttl: note.ttl,
    });
    if (gone) await this.db.query('DELETE FROM push_devices WHERE token = $1', [token]);
  }

  private async viaExpo(devices: { token: string }[], note: Notification) {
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
  }
}
