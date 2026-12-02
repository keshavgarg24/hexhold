import type { SupportReason } from '@hexhold/shared';
import { api } from './api';

/** The report form, and whether the server is currently turning newcomers away. */
export const support = $state({
  /** Which form is open, if any. */
  open: null as null | { reason: SupportReason; cause: string },
  /** Set while the server is full, so the form can say so and then say when that ends. */
  full: false,
});

export const askForHelp = (reason: SupportReason = 'problem', cause = 'manual') => {
  support.open = { reason, cause };
};

let dismissed = false;

export function closeSupport() {
  // Someone who closed the notice is not shown it again until they have been let in.
  if (support.open?.reason === 'server_full') dismissed = true;
  support.open = null;
}

function showFull(cause: string) {
  support.full = true;
  if (!dismissed && !support.open) support.open = { reason: 'server_full', cause };
}

/** Called when sign-up is turned away because the server is very busy. */
export const turnedAway = (cause: string) => {
  dismissed = false;
  showFull(cause);
};

/** Asks why a live connection could not be made. */
export async function checkCapacity() {
  try {
    if ((await api.status()).full) showFull('connection_refused');
  } catch {
    // Not reachable at all, which is a different problem; the header already says "Reconnecting".
  }
}

export function connected() {
  support.full = false;
  dismissed = false;
}
