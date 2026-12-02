/**
 * Whether a live connection may be opened. Browsers always send the site they are on, and that must be
 * ours. A native app sends none, so none is allowed: that is safe because a connection proves who it
 * belongs to by the token in its first message, never by a cookie another site could borrow.
 */
export function isOriginAllowed(input: {
  origin: string | undefined;
  host: string | undefined;
  allowed: readonly string[];
  /** True only when running on a developer's own computer. */
  development: boolean;
}): boolean {
  const { origin, host, allowed, development } = input;
  if (!origin) return true;
  // While developing, a page served from another local port, such as the app's web preview, may connect.
  if (development) return true;
  if (allowed.length) return allowed.includes(origin);
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
