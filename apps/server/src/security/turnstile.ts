import { HttpError } from '../http/errors';
import { log } from '../log';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5000;

/** Checks the token Cloudflare Turnstile gave a browser. Each token works once. */
export type HumanCheck = (token: string | undefined, address: string, action: string) => Promise<void>;

export function turnstile(
  secret: string,
  hostnames: readonly string[],
  send: typeof fetch = fetch,
): HumanCheck {
  const refused = () =>
    new HttpError(400, 'The check that you are not a bot did not pass. Please try again.');
  return async (token, address, action) => {
    if (!token) throw refused();
    let result: { success?: boolean; action?: string; hostname?: string; 'error-codes'?: string[] };
    try {
      const response = await send(VERIFY_URL, {
        method: 'POST',
        body: new URLSearchParams({ secret, response: token, remoteip: address }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
      result = (await response.json()) as typeof result;
    } catch (error) {
      // Refused rather than waved through, so an outage cannot be used to get bots in.
      log.warn('could not reach the bot check', { error: (error as Error).message });
      throw new HttpError(503, 'The sign-up check is unavailable just now. Please try again in a minute.');
    }
    // A token won on another site, or for another form, is no use here.
    const wrongPlace = hostnames.length > 0 && !hostnames.includes(result.hostname ?? '');
    if (!result.success || wrongPlace || (result.action && result.action !== action)) throw refused();
  };
}
