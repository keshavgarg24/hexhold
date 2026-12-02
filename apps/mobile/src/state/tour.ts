import { router } from 'expo-router';
import type { RefObject } from 'react';
import type { HostInstance } from 'react-native';
import { create } from 'zustand';
import { api } from '../api/client';
import type { Mood } from '../ui/Pip';
import { useSession } from './session';

export interface TourStep {
  id: string;
  title: string;
  body: string;
  mood: Mood;
  /** The screen to be on for this step. */
  route: '/(tabs)/focus' | '/(tabs)/map' | '/(tabs)/rooms' | '/(tabs)/chat' | '/(tabs)/me';
  /** The control to light up, registered by the screen with `useTourTarget`. */
  target?: string;
}

export const STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Hoo-hello! I’m Pip',
    body: 'I keep watch over this hold. It’s the real Earth, cut into 1.4 billion hexagons, and everyone shares it. Shall I show you round?',
    mood: 'hello',
    route: '/(tabs)/focus',
  },
  {
    id: 'focus',
    title: 'My favourite part',
    body: 'Set one goal and start a timer. I’ll hush the map while you work, and now and then check you’re still there. Your work earns supplies.',
    mood: 'focus',
    route: '/(tabs)/focus',
    target: 'start',
  },
  {
    id: 'map',
    title: 'The whole Earth',
    body: 'Pinch to swoop down until single hexagons show. Search any place, or press the target to find yourself.',
    mood: 'point',
    route: '/(tabs)/map',
    target: 'nav-map',
  },
  {
    id: 'claim',
    title: 'Raise your keep',
    body: 'Tap any wild hexagon to see its ground, then claim it. Your capital starts with the land around it, and every move after must touch land you hold.',
    mood: 'think',
    route: '/(tabs)/map',
    target: 'energy',
  },
  {
    id: 'rooms',
    title: 'Bring your people',
    body: 'Rooms are your own holds: study halls, coding sprints, classrooms. One shared timer, a goal each, and a report at the end.',
    mood: 'wave',
    route: '/(tabs)/rooms',
    target: 'nav-rooms',
  },
  {
    id: 'chat',
    title: 'Talk it over',
    body: 'Lounges for everyone, a channel for each of your rooms, and private messages. Press and hold nothing: just tap a message to react or reply.',
    mood: 'wave',
    route: '/(tabs)/chat',
    target: 'nav-chat',
  },
  {
    id: 'me',
    title: 'Make it yours',
    body: 'Your figure, colour and motto live here, along with your streak, your rhythm, and your focus buddies.',
    mood: 'point',
    route: '/(tabs)/me',
    target: 'nav-me',
  },
  {
    id: 'end',
    title: 'You’re ready',
    body: 'Find this tour again under Help. One last whisper: this world hides secrets, some on land and some far out at sea.',
    mood: 'cheer',
    route: '/(tabs)/focus',
  },
];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Tour {
  active: boolean;
  index: number;
  targets: Record<string, RefObject<HostInstance | null>>;
  register: (id: string, ref: RefObject<HostInstance | null>) => () => void;
  start: () => void;
  next: () => void;
  back: () => void;
  finish: () => void;
}

export const useTour = create<Tour>((set, get) => ({
  active: false,
  index: 0,
  targets: {},
  register: (id, ref) => {
    set((state) => ({ targets: { ...state.targets, [id]: ref } }));
    return () =>
      set((state) => {
        if (state.targets[id] !== ref) return state;
        const { [id]: _gone, ...rest } = state.targets;
        return { targets: rest };
      });
  },
  start: () => {
    set({ active: true, index: 0 });
    router.navigate(STEPS[0]?.route ?? '/(tabs)/focus');
  },
  next: () => {
    const index = get().index + 1;
    const step = STEPS[index];
    if (!step) return get().finish();
    set({ index });
    router.navigate(step.route);
  },
  back: () => {
    const index = Math.max(0, get().index - 1);
    set({ index });
    router.navigate(STEPS[index]?.route ?? '/(tabs)/focus');
  },
  finish: () => {
    set({ active: false, index: 0 });
    router.navigate('/(tabs)/focus');
    void api
      .settings({ tourDone: true })
      .then(() => useSession.getState().refresh())
      .catch(() => {});
  },
}));
