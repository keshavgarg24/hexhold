import type { Account, Me } from '@hexhold/shared';
import { create } from 'zustand';
import { ApiError, api, useToken } from '../api/client';
import { disablePush } from '../lib/push';
import { storage } from '../lib/storage';
import { cachedMe, forgetCache, rememberMe, restoreCache } from './cache';

const KEY = 'hexhold.session';

interface Session {
  /** 'loading' until the saved sign-in has been looked up. */
  status: 'loading' | 'out' | 'in';
  me: Me | null;
  /** A new account's key, held only until the player confirms they saved it. */
  pending: Account | null;
  start: () => Promise<void>;
  signedUp: (account: Account) => Promise<void>;
  confirmSaved: () => void;
  signedIn: (token: string) => Promise<void>;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

/** The token lives in the phone's secure storage (the Keychain, or the Android Keystore), never in plain files. */
const save = (token: string | null) => (token ? storage.set(KEY, token) : storage.remove(KEY));

export const useSession = create<Session>((set, get) => {
  const apply = async (token: string) => {
    useToken(token, () => void get().signOut());
    await save(token);
    set({ me: await fetchMe(), status: 'in' });
  };
  const fetchMe = async () => {
    const me = await api.me();
    rememberMe(me);
    return me;
  };
  return {
    status: 'loading',
    me: null,
    pending: null,
    async start() {
      try {
        const token = await storage.get(KEY);
        if (!token) {
          forgetCache();
          return set({ status: 'out' });
        }
        useToken(token, () => void get().signOut());
        await restoreCache();
        const saved = cachedMe();
        // Open on what was there last time, and bring it up to date behind the screen.
        if (saved) set({ me: saved, status: 'in' });
        set({ me: await fetchMe(), status: 'in' });
      } catch (error) {
        // Offline is not signed out: the saved sign-in is kept and tried again.
        if (error instanceof ApiError && error.status === 401) await get().signOut();
        else set({ status: get().me ? 'in' : 'out' });
      }
    },
    async signedUp(account) {
      await apply(account.token);
      set({ pending: account });
    },
    confirmSaved: () => set({ pending: null }),
    signedIn: (token) => apply(token),
    async refresh() {
      set({ me: await fetchMe() });
    },
    async signOut() {
      // Stop notifications for this account while the token still works.
      await disablePush().catch(() => {});
      useToken(null, () => {});
      await save(null);
      forgetCache();
      set({ status: 'out', me: null, pending: null });
    },
  };
});
