/** Change this date whenever the terms or the privacy notice change. Each account records what it agreed to. */
export const TERMS_VERSION = '2026-11-29';

/**
 * The youngest age that may hold an account. Several countries, India among them, ask for a parent's
 * checked consent below 18, and there is no way here to check it.
 */
export const MIN_AGE = 18;

export const SUPPORT_REASONS = {
  server_full: 'I could not get in',
  problem: 'Something is not working',
  abuse: 'Report abuse or unsafe content',
  privacy: 'My data or privacy',
} as const;

export type SupportReason = keyof typeof SUPPORT_REASONS;
export const SUPPORT_MESSAGE_MAX = 2000;
