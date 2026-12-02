// Presence checks: calling the player back, and optionally answering for someone who is demonstrably
// at their computer.
import { api } from './api';
import { focusState } from './focus.svelte';
import { game } from './game.svelte';
import { stored } from './session';

interface Detector extends EventTarget {
  userState: 'active' | 'idle' | null;
  screenState: 'locked' | 'unlocked' | null;
  start(options: { threshold: number; signal?: AbortSignal }): Promise<void>;
}
interface DetectorClass {
  new (): Detector;
  requestPermission(): Promise<'granted' | 'denied'>;
}

/** Only some browsers can say whether the computer is in use. It reports that, and nothing else. */
const IdleDetector = (globalThis as { IdleDetector?: DetectorClass }).IdleDetector;

class Presence {
  readonly canDetect = !!IdleDetector;
  auto = $state(stored.get('hexhold.presence') === 'auto');
  answering = $state(false);
  private detector: Detector | null = null;

  /** Must be called from a click, because the browser asks for permission. */
  async setAuto(on: boolean) {
    if (on && IdleDetector) {
      if ((await IdleDetector.requestPermission()) !== 'granted') {
        game.notify('The browser did not allow activity detection. You can answer checks yourself.', 'bad');
        return;
      }
    }
    this.auto = on;
    stored.set('hexhold.presence', on ? 'auto' : null);
    if (on) void this.watch();
    else this.detector = null;
  }

  /** Watches for the whole session once asked to. Failure just means checks are answered by hand. */
  async watch() {
    if (!this.auto || !IdleDetector || this.detector) return;
    try {
      const detector = new IdleDetector();
      await detector.start({ threshold: 60_000 });
      this.detector = detector;
    } catch {
      this.detector = null;
    }
  }

  private get atComputer() {
    return this.detector?.userState === 'active' && this.detector.screenState === 'unlocked';
  }

  /** Called when a check arrives. */
  async arrived() {
    if (this.auto && this.atComputer) {
      await this.answer(true);
      return;
    }
    focusState.alert('Are you still focusing?', 'Open holdyour.space and press “I’m here” within 3 minutes.');
  }

  async answer(quietly = false) {
    this.answering = true;
    try {
      const { accepted } = await api.checkIn();
      game.checkDue = null;
      if (!accepted) game.notify('That check had already closed.', 'bad');
      else if (!quietly) game.notify('Thanks. Presence confirmed.', 'good');
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      this.answering = false;
    }
  }
}

export const presence = new Presence();
