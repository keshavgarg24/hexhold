import { parseMusic } from '@hexhold/shared';
import { storage } from './storage';

export interface Playlist {
  name: string;
  url: string;
}

const KEY = 'hexhold.playlists';

export const READY_PLAYLISTS: Playlist[] = [
  { name: 'Lo-fi beats', url: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn' },
  { name: 'Deep focus', url: 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ' },
  { name: 'Peaceful piano', url: 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO' },
];

export async function savedPlaylists(): Promise<Playlist[]> {
  try {
    const list = JSON.parse((await storage.get(KEY)) ?? '[]') as Playlist[];
    return list.filter((p) => parseMusic(p.url));
  } catch {
    return [];
  }
}

export const savePlaylists = (list: Playlist[]) => storage.set(KEY, JSON.stringify(list)).catch(() => {});
