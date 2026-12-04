import { stored } from './session';

const KEY = 'hexhold.messageSound';
const QUIET_MS = 1500;

class Alerts {
  on = $state(stored.get(KEY) !== 'off');
  private audio: AudioContext | null = null;
  private soundedAt = -QUIET_MS;

  constructor() {
    // Browsers only let a page make sound after the person has touched it.
    const unlock = () => {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    };
    addEventListener('pointerdown', unlock, { once: true });
    addEventListener('keydown', unlock, { once: true });
  }

  /** Call from a click: browsers ignore a permission request made any other way. */
  set(on: boolean) {
    this.on = on;
    stored.set(KEY, on ? null : 'off');
    if (on) {
      this.ask();
      this.tone();
    }
  }

  ask() {
    if (this.on && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  }

  message(title: string, body: string, tag: string) {
    if (!this.on) return;
    this.tone();
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        const shown = new Notification(title, { body, tag, icon: '/icon-192.png', silent: true });
        shown.onclick = () => {
          window.focus();
          shown.close();
        };
      } catch {
        // Some phone browsers allow notifications only from a service worker; the tone still plays.
      }
    }
  }

  private tone() {
    const audio = this.audio;
    if (audio?.state !== 'running' || performance.now() - this.soundedAt < QUIET_MS) return;
    this.soundedAt = performance.now();
    const at = audio.currentTime;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.frequency.setValueAtTime(880, at);
    note.frequency.setValueAtTime(1318.5, at + 0.08);
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.3);
  }
}

export const alerts = new Alerts();
