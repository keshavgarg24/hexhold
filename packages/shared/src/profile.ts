import { z } from 'zod';

export const clean = (value: string) =>
  value
    .normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Like clean, but keeps line breaks for longer writing. */
export const cleanBlock = (value: string) =>
  value
    .split(/\r?\n/)
    .map(clean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const line = (max: number, min = 0) =>
  z
    .string()
    .max(max * 4)
    .transform(clean)
    .pipe(z.string().min(min).max(max));

export const block = (max: number, min = 0) =>
  z
    .string()
    .max(max * 4)
    .transform(cleanBlock)
    .pipe(z.string().min(min).max(max));

interface Social {
  label: string;
  pattern: RegExp;
  /** Absent for networks that have no public profile address. */
  url?: (handle: string) => string;
  hosts: readonly string[];
}

const social = (
  label: string,
  pattern: RegExp,
  url?: Social['url'],
  hosts: readonly string[] = [],
): Social => ({
  label,
  pattern,
  url,
  hosts,
});

// Only handles are stored and links are built here, so a profile can never carry an arbitrary or script URL.
export const SOCIALS = {
  x: social('X', /^[A-Za-z0-9_]{1,15}$/, (h) => `https://x.com/${h}`, ['x.com', 'twitter.com']),
  instagram: social('Instagram', /^[A-Za-z0-9._]{1,30}$/, (h) => `https://www.instagram.com/${h}`, [
    'instagram.com',
  ]),
  youtube: social('YouTube', /^[A-Za-z0-9._-]{3,30}$/, (h) => `https://www.youtube.com/@${h}`, [
    'youtube.com',
  ]),
  twitch: social('Twitch', /^[A-Za-z0-9_]{4,25}$/, (h) => `https://www.twitch.tv/${h}`, ['twitch.tv']),
  tiktok: social('TikTok', /^[A-Za-z0-9._]{2,24}$/, (h) => `https://www.tiktok.com/@${h}`, ['tiktok.com']),
  github: social('GitHub', /^[A-Za-z0-9-]{1,39}$/, (h) => `https://github.com/${h}`, ['github.com']),
  linkedin: social('LinkedIn', /^[A-Za-z0-9-]{3,100}$/, (h) => `https://www.linkedin.com/in/${h}`, [
    'linkedin.com',
  ]),
  reddit: social('Reddit', /^[A-Za-z0-9_-]{3,20}$/, (h) => `https://www.reddit.com/user/${h}`, [
    'reddit.com',
  ]),
  telegram: social('Telegram', /^[A-Za-z0-9_]{5,32}$/, (h) => `https://t.me/${h}`, ['t.me']),
  discord: social('Discord', /^[a-z0-9._]{2,32}$/),
} as const satisfies Record<string, Social>;

export type SocialId = keyof typeof SOCIALS;
export const SOCIAL_IDS = Object.keys(SOCIALS) as SocialId[];

/** Accepts a handle, an @handle or a pasted profile address, and returns the bare handle. */
export function socialHandle(id: SocialId, input: string): string | null {
  const { hosts, pattern } = SOCIALS[id];
  let value = clean(input);
  const address = /^(?:https?:\/\/)?(?:www\.)?([^/\s]+)\/(.+)$/i.exec(value);
  if (address && hosts.includes((address[1] as string).toLowerCase())) {
    const parts = (address[2] as string).split(/[?#]/)[0]?.split('/').filter(Boolean) ?? [];
    value = (['in', 'user', 'u'].includes(parts[0] ?? '') ? parts[1] : parts[0]) ?? '';
  }
  value = value.replace(/^@/, '');
  return pattern.test(value) ? value : null;
}

export function websiteUrl(input: string): string | null {
  const value = clean(input);
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    const safe = url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.');
    return safe && url.href.length <= 200 ? url.href : null;
  } catch {
    return null;
  }
}

export const LOOKING_FOR = {
  allies: 'Allies',
  rivals: 'A good rivalry',
  chat: 'Conversation',
  mentor: 'A mentor',
  students: 'Newcomers to guide',
} as const;

export const PLAY_STYLES = {
  explorer: 'Explorer',
  builder: 'Builder',
  raider: 'Raider',
  diplomat: 'Diplomat',
} as const;

export const MESSAGE_POLICIES = {
  everyone: 'Anyone',
  following: 'Only people I follow',
  nobody: 'Nobody',
} as const;

const keys = <T extends Record<string, unknown>>(record: T) =>
  Object.keys(record) as [keyof T & string, ...(keyof T & string)[]];

const isTimeZone = (zone: string) => {
  if (!zone) return true;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

const socialsSchema = z
  .record(z.string(), z.string().max(300))
  .superRefine((value, context) => {
    for (const [id, input] of Object.entries(value)) {
      if (!clean(input)) continue;
      const valid =
        id === 'website'
          ? websiteUrl(input)
          : SOCIAL_IDS.includes(id as SocialId) && socialHandle(id as SocialId, input);
      if (!valid) context.addIssue({ code: 'custom', path: [id], message: 'invalid' });
    }
  })
  .transform((value) => {
    const out: Partial<Record<SocialId | 'website', string>> = {};
    for (const [id, input] of Object.entries(value)) {
      if (!clean(input)) continue;
      const parsed = id === 'website' ? websiteUrl(input) : socialHandle(id as SocialId, input);
      if (parsed) out[id as SocialId | 'website'] = parsed;
    }
    return out;
  });

export const profileSchema = z.object({
  motto: line(80),
  about: block(600),
  pronouns: line(24),
  homeBase: line(40),
  languages: line(80),
  timeZone: line(60).refine(isTimeZone, 'invalid'),
  playStyle: z.enum(keys(PLAY_STYLES)).nullable(),
  lookingFor: z.array(z.enum(keys(LOOKING_FOR))).max(5),
  socials: socialsSchema,
  messagePolicy: z.enum(keys(MESSAGE_POLICIES)),
  showOnline: z.boolean(),
});

export type Profile = z.output<typeof profileSchema>;

export const EMPTY_PROFILE: Profile = {
  motto: '',
  about: '',
  pronouns: '',
  homeBase: '',
  languages: '',
  timeZone: '',
  playStyle: null,
  lookingFor: [],
  socials: {},
  messagePolicy: 'everyone',
  showOnline: true,
};
