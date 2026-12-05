export interface Scene {
  title: string;
  line: string;
  mood: 'wave' | 'cheer' | 'focus' | 'think' | 'hello';
  background: string;
  ink: string;
  flame: number;
}

const TIERS = [
  { from: 0, background: '#1b405b', ink: '#f8f1dc', flame: 30, name: 'Spark' },
  { from: 3, background: '#7a4a12', ink: '#ffe3a6', flame: 36, name: 'Campfire' },
  { from: 7, background: '#a4461a', ink: '#fff0d6', flame: 42, name: 'Bonfire' },
  { from: 30, background: '#5b2a86', ink: '#f6e6ff', flame: 46, name: 'Beacon' },
  { from: 100, background: '#f5b841', ink: '#25180a', flame: 50, name: 'Legend' },
] as const;

/** Changes every four hours, so the same day greets you several ways. */
export function streakScene(streak: number, doneToday: boolean, now: Date): Scene {
  const tier = [...TIERS].reverse().find((t) => streak >= t.from) ?? TIERS[0];
  const turn = Math.floor((now.getDate() * 24 + now.getHours()) / 4);
  const pick = <T>(list: readonly T[]) => list[turn % list.length] as T;
  const hour = now.getHours();
  const colours = { background: tier.background, ink: tier.ink, flame: tier.flame };
  if (doneToday) {
    return {
      ...colours,
      mood: 'cheer',
      title: pick([`${tier.name} lit for today`, 'Today is yours', 'Flame fed']),
      line: pick(['Rest, or push your border a little further.', 'See you tomorrow, explorer.']),
    };
  }
  if (streak > 0 && hour >= 18) {
    return {
      ...colours,
      mood: 'think',
      title: pick(['Your flame is flickering', 'Do not let it go out']),
      line: `One session keeps your ${streak}-day streak.`,
    };
  }
  if (streak === 0) {
    return {
      ...colours,
      mood: 'wave',
      title: pick(['Light your first spark', 'A fresh start', 'Day one begins here']),
      line: 'Finish one focus session to start a streak.',
    };
  }
  return {
    ...colours,
    mood: hour < 12 ? 'wave' : 'focus',
    title:
      hour < 12
        ? pick(['Good morning, keeper', 'A new day on your land'])
        : pick(['Keep it burning', `${tier.name} waiting`]),
    line: `Day ${streak + 1} is one focus session away.`,
  };
}

const KEY = 'hexhold.streak';

/** Kept so the next launch can open on a screen that matches. */
export function rememberStreak(streak: number, doneToday: boolean) {
  const day = new Date().toDateString();
  void import('./storage').then(({ storage }) =>
    storage.set(KEY, JSON.stringify({ streak, doneToday, day })).catch(() => {}),
  );
}

export async function rememberedStreak(): Promise<{ streak: number; doneToday: boolean }> {
  try {
    const { storage } = await import('./storage');
    const saved = JSON.parse((await storage.get(KEY)) ?? 'null') as {
      streak: number;
      doneToday: boolean;
      day: string;
    } | null;
    if (!saved) return { streak: 0, doneToday: false };
    return { streak: saved.streak, doneToday: saved.doneToday && saved.day === new Date().toDateString() };
  } catch {
    return { streak: 0, doneToday: false };
  }
}
