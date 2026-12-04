import { createSign } from 'node:crypto';
import { z } from 'zod';

// Firebase Cloud Messaging over its HTTP interface, signed here with Node's own crypto.
const account = z.object({
  project_id: z.string().min(1),
  client_email: z.string().min(1),
  private_key: z.string().min(1),
});
export type ServiceAccount = z.infer<typeof account>;

/** The setting holds the service account file, as base64 or as the JSON itself. */
export function readServiceAccount(setting: string): ServiceAccount | null {
  if (!setting) return null;
  const text = setting.trim().startsWith('{') ? setting : Buffer.from(setting, 'base64').toString('utf8');
  try {
    return account.parse(JSON.parse(text));
  } catch {
    // The text is a secret, so it is never repeated in the error.
    throw new Error('FCM_SERVICE_ACCOUNT is not a Firebase service account file.');
  }
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export interface FcmMessage {
  title: string;
  body: string;
  data: Record<string, string>;
  channel: string;
  sound: string;
  ttl?: number;
}

export class Fcm {
  private access: { token: string; until: number } | null = null;

  constructor(
    private readonly key: ServiceAccount,
    private readonly send: typeof fetch = fetch,
  ) {}

  private async accessToken() {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url({
      iss: this.key.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(this.key.private_key, 'base64url');
    const response = await this.send(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`Firebase sign-in answered ${response.status}`);
    const { access_token, expires_in } = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    // Renewed five minutes early.
    this.access = { token: access_token, until: Date.now() + (expires_in - 300) * 1000 };
    return access_token;
  }

  /** True when the token belongs to an app that is no longer installed. */
  async deliver(token: string, message: FcmMessage): Promise<boolean> {
    const response = await this.send(
      `https://fcm.googleapis.com/v1/projects/${this.key.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await this.accessToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data: message.data,
            android: {
              priority: 'HIGH',
              ...(message.ttl ? { ttl: `${message.ttl}s` } : {}),
              notification: {
                channel_id: message.channel,
                sound: message.sound,
                color: '#f5b841',
                visibility: 'PRIVATE',
              },
            },
          },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (response.ok) return false;
    if (response.status === 404) return true;
    throw new Error(`Firebase answered ${response.status}`);
  }
}
