import { z } from 'zod';

/**
 * Music is played by the streaming service's own player inside the browser or phone. The server only
 * remembers which link a room chose, so it carries no audio at all.
 */
export type MusicProvider = 'youtube' | 'spotify' | 'apple' | 'soundcloud';

export interface Track {
  provider: MusicProvider;
  /** The address to open in the service's own app or site. */
  url: string;
  /** The official player for that address. Built from checked parts, never copied from input. */
  embed: string;
  /** Height the player needs, in pixels. */
  height: number;
}

export interface RoomMusic {
  url: string;
  setBy: string;
  at: number;
}

export const MUSIC_NAMES: Record<MusicProvider, string> = {
  youtube: 'YouTube',
  spotify: 'Spotify',
  apple: 'Apple Music',
  soundcloud: 'SoundCloud',
};

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_LIST = /^[A-Za-z0-9_-]{10,64}$/;
const SPOTIFY = /^\/(?:intl-[a-z]{2}\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{22})\/?$/;
const APPLE = /^\/[a-z]{2}\/(album|playlist|song)\/[^/]{0,200}\/(?:pl\.)?[A-Za-z0-9.-]{1,60}$/;
const SOUNDCLOUD = /^\/[A-Za-z0-9_-]{1,60}(?:\/sets)?\/[A-Za-z0-9_-]{1,100}\/?$/;

export function parseMusic(input: string): Track | null {
  let link: URL;
  try {
    link = new URL(input.trim());
  } catch {
    return null;
  }
  if (link.protocol !== 'https:' || link.username || link.password || link.port) return null;
  const host = link.hostname.replace(/^(www|m|music)\./, (prefix) =>
    link.hostname === 'music.apple.com' ? prefix : '',
  );

  if (host === 'youtube.com' || host === 'youtu.be') {
    const id =
      host === 'youtu.be'
        ? link.pathname.slice(1)
        : link.pathname === '/watch'
          ? (link.searchParams.get('v') ?? '')
          : (/^\/(?:shorts|live|embed)\/([^/]+)/.exec(link.pathname)?.[1] ?? '');
    const list = link.searchParams.get('list') ?? '';
    if (YT_ID.test(id)) {
      const extra = YT_LIST.test(list) ? `?list=${list}` : '';
      return {
        provider: 'youtube',
        url: `https://www.youtube.com/watch?v=${id}${extra ? `&list=${list}` : ''}`,
        embed: `https://www.youtube-nocookie.com/embed/${id}${extra}`,
        height: 180,
      };
    }
    if (link.pathname === '/playlist' && YT_LIST.test(list)) {
      return {
        provider: 'youtube',
        url: `https://www.youtube.com/playlist?list=${list}`,
        embed: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`,
        height: 180,
      };
    }
    return null;
  }

  if (host === 'open.spotify.com') {
    const found = SPOTIFY.exec(link.pathname);
    if (!found) return null;
    const [, kind, id] = found;
    return {
      provider: 'spotify',
      url: `https://open.spotify.com/${kind}/${id}`,
      embed: `https://open.spotify.com/embed/${kind}/${id}`,
      height: kind === 'track' || kind === 'episode' ? 152 : 232,
    };
  }

  if (host === 'music.apple.com') {
    if (!APPLE.test(link.pathname)) return null;
    const song = link.searchParams.get('i') ?? '';
    const query = /^\d{1,20}$/.test(song) ? `?i=${song}` : '';
    return {
      provider: 'apple',
      url: `https://music.apple.com${link.pathname}${query}`,
      embed: `https://embed.music.apple.com${link.pathname}${query}`,
      height: query ? 175 : 300,
    };
  }

  if (host === 'soundcloud.com') {
    if (!SOUNDCLOUD.test(link.pathname)) return null;
    const url = `https://soundcloud.com${link.pathname}`;
    return {
      provider: 'soundcloud',
      url,
      embed: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&visual=false`,
      height: 166,
    };
  }
  return null;
}

/** The player hosts a page must be allowed to frame. */
export const MUSIC_FRAMES = [
  'https://www.youtube-nocookie.com',
  'https://open.spotify.com',
  'https://embed.music.apple.com',
  'https://w.soundcloud.com',
];

export const musicBody = z.object({
  /** Empty stops the room's music. */
  url: z
    .string()
    .max(300)
    .refine((value) => value === '' || parseMusic(value) !== null),
});

export const nudgesBody = z.object({ on: z.boolean() });
export const askBody = z.object({
  question: z.string().trim().min(1).max(300),
  /** The last few turns, so follow-up questions make sense. */
  history: z
    .array(z.object({ mine: z.boolean(), text: z.string().max(1200) }))
    .max(8)
    .default([]),
});

export const musicAccessBody = z.object({ everyone: z.boolean() });

/** Addresses that open one room directly, from a browser or from the app. */
export const SITE_URL = 'https://holdyour.space';
export const roomLink = (id: string) => `${SITE_URL}/r/${id}`;
export const inviteLink = (code: string) => `${SITE_URL}/join/${code}`;
export function parseRoomLink(path: string): { room: string } | { code: string } | null {
  const room = /^\/r\/([A-Za-z0-9_-]{1,40})\/?$/.exec(path)?.[1];
  if (room) return { room };
  const code = /^\/join\/([A-Za-z0-9]{8})\/?$/.exec(path)?.[1];
  return code ? { code: code.toUpperCase() } : null;
}

export interface Castle {
  roomId: string;
  roomName: string;
  cell: string;
  lands: number;
}

export interface RoomMusicState {
  music: RoomMusic | null;
  /** Whether members, not only the people running the room, may change it. */
  everyone: boolean;
  canChange: boolean;
  canSetAccess: boolean;
}
