import type { Mood } from '../brand/Pip.svelte';
import { PLAY_ZOOM } from '../map/controller';
import { api } from './api';
import { game } from './game.svelte';
import { stored, token } from './session';
import { closePanel, ui } from './ui.svelte';

export interface Step {
  id: string;
  title: string;
  /** What Pip says. */
  body: string;
  mood: Mood;
  /** The `data-tour` element to point at; omitted steps sit in the middle. */
  target?: string;
  /** The step finishes by itself once the player has done it. */
  done?: () => boolean;
  /** Steps that need an account wait until there is one. */
  needsPlayer?: boolean;
  action?: string;
}

const STEPS: Step[] = [
  {
    id: 'welcome',
    title: 'Hoo-hello! I’m Pip',
    body: 'I keep watch over this hold. It’s the real Earth, cut into 1.4 billion hexagons, each the size of a few streets, and everyone shares it. Shall I show you round?',
    mood: 'hello',
    action: 'Lead the way',
  },
  {
    id: 'zoom',
    title: 'Swoop down',
    body: 'Drag to spin the globe. Scroll, pinch or press + until you can pick out single hexagons, with their forests, peaks and towns.',
    mood: 'point',
    target: 'tools',
    done: () => ui.zoom >= PLAY_ZOOM + 0.2,
  },
  {
    id: 'join',
    title: 'Who goes there?',
    body: 'Pick a name nobody else has. You’ll get a game ID of your own, so friends can find the right you.',
    mood: 'wave',
    target: 'welcome',
    done: () => !!game.self,
  },
  {
    id: 'capital',
    title: 'Raise your keep',
    body: 'Press the target button to find yourself, with a private option, or tap any wild hexagon twice. Your capital starts with the land around it.',
    mood: 'point',
    target: 'locate',
    needsPlayer: true,
    done: () => !!game.me?.capital,
  },
  {
    id: 'focus',
    title: 'My favourite part',
    body: 'Set one goal and start a timer. I’ll hush the map while you work. Now and then I’ll check you’re still there; answer, and your work earns supplies.',
    mood: 'focus',
    target: 'nav-focus',
    needsPlayer: true,
  },
  {
    id: 'expand',
    title: 'Spread your wings',
    body: 'Dots show what you can take next. Tap one to see its ground, then Claim it, or Sweep a whole cluster.',
    mood: 'think',
    needsPlayer: true,
    done: () => (game.self?.stats.cells ?? 0) > 61,
  },
  {
    id: 'energy',
    title: 'Energy and supplies',
    body: 'Moves use energy, which trickles back. Supplies from focusing are spent once energy runs out.',
    mood: 'think',
    target: 'energy',
    needsPlayer: true,
  },
  {
    id: 'lifeline',
    title: 'Don’t get cut off',
    body: 'Land must stay linked to your capital. Supply shows how well it is, and which single hexagon would split you if taken.',
    mood: 'point',
    target: 'nav-lifeline',
    needsPlayer: true,
  },
  {
    id: 'views',
    title: 'A bird’s-eye view',
    body: 'Switch between globe and flat map. The heat views show who holds what, where land is filling up, and where battles rage.',
    mood: 'point',
    target: 'views',
  },
  {
    id: 'rooms',
    title: 'Bring your people',
    body: 'Rooms are your own holds, public or private: study halls, coding sprints, classrooms. One shared timer, a goal each, a report, and tools to run it all.',
    mood: 'wave',
    target: 'nav-rooms',
    needsPlayer: true,
  },
  {
    id: 'chat',
    title: 'Talk it over',
    body: 'Chat lives down here: lounges for everyone, a channel for each of your rooms and banners, and private messages.',
    mood: 'wave',
    target: 'chat',
    needsPlayer: true,
  },
  {
    id: 'end',
    title: 'You’re ready',
    body: 'The full guide is under Help. One last whisper: this world hides secrets, some on land and some far out at sea.',
    mood: 'cheer',
    action: 'Start exploring',
  },
];

const KEY = 'hexhold.tour';

class Tour {
  private index = $state(0);
  private readonly visited: number[] = [];
  active = $state(false);

  /** The current step, or null while waiting for something it depends on. */
  step = $derived.by((): Step | null => {
    if (!this.active) return null;
    const step = STEPS[this.index];
    if (!step || (step.needsPlayer && !game.self)) return null;
    return step;
  });

  get position() {
    return { at: this.index + 1, of: STEPS.length };
  }

  get canGoBack() {
    return this.visited.length > 0;
  }

  /** Starts, or picks up where it left off, for someone who has not finished it. */
  autoStart() {
    const saved = stored.get(KEY);
    if (saved === 'done') return;
    this.index = Math.max(
      0,
      STEPS.findIndex((s) => s.id === saved),
    );
    this.active = true;
  }

  restart() {
    closePanel();
    ui.selected = null;
    ui.globe++;
    this.visited.length = 0;
    this.index = 0;
    this.active = true;
  }

  next() {
    let index = this.index + 1;
    // Skip anything this player has already done.
    while (STEPS[index]?.done?.() && (!STEPS[index]?.needsPlayer || game.self)) index++;
    if (!STEPS[index]) return this.finish();
    this.visited.push(this.index);
    this.index = index;
    stored.set(KEY, STEPS[index]?.id ?? null);
  }

  back() {
    const previous = this.visited.pop();
    if (previous !== undefined) this.index = previous;
  }

  finish() {
    this.active = false;
    stored.set(KEY, 'done');
    if (token.get()) api.settings({ tourDone: true }).catch(() => {});
  }

  /** An account that already finished the tour elsewhere should not see it again. */
  async syncWithAccount() {
    try {
      if ((await api.me()).tourDone) {
        this.active = false;
        stored.set(KEY, 'done');
      }
    } catch {
      // Not knowing is harmless; the tour can be skipped.
    }
  }
}

export const tour = new Tour();
