import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small secrets, such as the sign-in token. On a phone they go in the Keychain or Android Keystore. The
 * web preview, which exists only for developing the screens, has neither and falls back to the browser.
 */
export const storage = {
  async get(key: string): Promise<string | null> {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
    return SecureStore.getItemAsync(key);
  },
  async set(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') return globalThis.localStorage?.setItem(key, value);
    return SecureStore.setItemAsync(key, value);
  },
  async remove(key: string): Promise<void> {
    if (Platform.OS === 'web') return globalThis.localStorage?.removeItem(key);
    return SecureStore.deleteItemAsync(key);
  },
};
