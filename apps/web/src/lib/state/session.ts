const TOKEN_KEY = 'hexhold.token';

/** Storage can be blocked; every read and write then simply does nothing. */
export const stored = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // The value then lasts only as long as the tab.
    }
  },
};

let current = stored.get(TOKEN_KEY);

export const token = {
  get: () => current,
  set(value: string | null) {
    current = value;
    stored.set(TOKEN_KEY, value);
  },
};
