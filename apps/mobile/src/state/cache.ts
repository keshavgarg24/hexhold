import type { Me } from '@hexhold/shared';
import { QueryClient, dehydrate, focusManager, hydrate } from '@tanstack/react-query';
import { AppState } from 'react-native';
import { disk } from '../lib/disk';

const DAY_MS = 86_400_000;
const SAVE_AFTER_MS = 1500;
/** What is worth showing from last time. Searches and sign-up checks are not. */
const KEPT = new Set([
  'channels',
  'chat',
  'conversations',
  'thread',
  'rooms',
  'room',
  'focus',
  'player',
  'buddies',
  'insights',
]);

export const queries = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, gcTime: DAY_MS } },
});

focusManager.setEventListener((focus) => {
  const sub = AppState.addEventListener('change', (state) => focus(state === 'active'));
  return () => sub.remove();
});

let me: Me | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let saving = false;

export const cachedMe = () => me;

export function rememberMe(next: Me) {
  me = next;
  saving = true;
  schedule();
}

function schedule() {
  if (!saving || timer) return;
  timer = setTimeout(() => {
    timer = null;
    if (!saving) return;
    const state = dehydrate(queries, {
      shouldDehydrateQuery: (q) => q.state.status === 'success' && KEPT.has(String(q.queryKey[0])),
    });
    disk.write(JSON.stringify({ at: Date.now(), me, state }));
  }, SAVE_AFTER_MS);
}

/** Reads last time's copy. Call once, before the first screen. */
export async function restoreCache(): Promise<void> {
  const text = await disk.read();
  if (!text) return;
  try {
    const saved = JSON.parse(text) as { at: number; me: Me | null; state: Parameters<typeof hydrate>[1] };
    if (Date.now() - saved.at > DAY_MS * 7) return;
    me = saved.me;
    hydrate(queries, saved.state);
  } catch {
    disk.clear();
  }
}

/** Signing out leaves nothing of that account on the phone. */
export function forgetCache() {
  saving = false;
  if (timer) clearTimeout(timer);
  timer = null;
  me = null;
  queries.clear();
  disk.clear();
}

queries.getQueryCache().subscribe((event) => {
  if (event.type === 'updated') schedule();
});
