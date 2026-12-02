import type { FocusOverview, FocusSession } from '@hexhold/shared';
import { api } from './api';
import { game } from './game.svelte';
import { stored } from './session';
import { currentRoom } from './socket';

class FocusState {
  data = $state.raw<FocusOverview | null>(null);
  /** The result of the session just finished, shown once. */
  result = $state.raw<FocusSession | null>(null);
  error = $state('');
  sound = $state(stored.get('hexhold.chime') !== 'off');
  private announced: string | null = null;

  current = $derived(this.data?.current ?? null);
  remaining = $derived(this.current ? Math.max(0, this.current.endsAt - game.now) : 0);

  async load() {
    try {
      this.data = await api.focus();
      // A check that opened while this tab was away is picked up here.
      game.checkDue = this.data.current?.checkDue?.expiresAt ?? null;
      this.error = '';
    } catch (failure) {
      this.error = (failure as Error).message;
    }
  }

  reset() {
    this.data = null;
    this.result = null;
    document.title = 'holdyour.space';
  }

  async start(input: { minutes: number; goal: string; taskId: string | null; shareGoal: boolean }) {
    await api.startFocus({ ...input, roomId: currentRoom() });
    if (this.sound && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    await this.load();
  }

  async finish(result: {
    reached: 'yes' | 'partly' | 'no';
    note?: string;
    link?: string;
    rating?: number | null;
  }) {
    this.result = await api.finishFocus(result);
    game.checkDue = null;
    document.title = 'holdyour.space';
    await this.load();
  }

  /** A chime, and a desktop notification when the tab is out of sight. */
  alert(title: string, body: string) {
    if (!this.sound) return;
    chime();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, tag: 'hexhold-focus', requireInteraction: true });
    }
  }

  setSound(on: boolean) {
    this.sound = on;
    stored.set('hexhold.chime', on ? null : 'off');
  }

  /** Keeps the tab title counting down and calls the player back when time is up. */
  tick() {
    const session = this.current;
    if (!session) return;
    const left = this.remaining;
    const minutes = Math.floor(left / 60_000);
    const seconds = String(Math.floor(left / 1000) % 60).padStart(2, '0');
    document.title = left ? `${minutes}:${seconds} focusing` : 'Time is up. Check in.';
    if (left || this.announced === session.id) return;
    this.announced = session.id;
    this.alert('Your focus session is complete', session.goal);
  }
}

/** Two soft notes, made in the browser so there is no sound file to load. */
function chime() {
  try {
    const audio = new AudioContext();
    [523.25, 783.99].forEach((pitch, i) => {
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      const at = audio.currentTime + i * 0.28;
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.001, at);
      volume.gain.exponentialRampToValueAtTime(0.18, at + 0.04);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 1);
    });
    setTimeout(() => void audio.close(), 2000);
  } catch {
    // Sound is a courtesy; some browsers block it.
  }
}

export const focusState = new FocusState();
