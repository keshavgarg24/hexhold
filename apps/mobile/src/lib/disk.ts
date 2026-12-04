import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const NAME = 'holdyour-cache.json';
const file = () => new File(Paths.document, NAME);

/** One small file of things already seen, so screens fill before the network answers. */
export const disk = {
  async read(): Promise<string | null> {
    try {
      if (Platform.OS === 'web') return globalThis.localStorage?.getItem(NAME) ?? null;
      return file().exists ? await file().text() : null;
    } catch {
      return null;
    }
  },
  write(text: string): void {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(NAME, text);
      else file().write(text);
    } catch {
      // A full disk only costs the head start on the next launch.
    }
  },
  clear(): void {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.removeItem(NAME);
      else if (file().exists) file().delete();
    } catch {}
  },
};
