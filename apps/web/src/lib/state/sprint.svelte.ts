import { PUBLIC_ROOM_ID, type SprintBoard } from '@hexhold/shared';
import { api } from './api';
import { focusState } from './focus.svelte';
import { game } from './game.svelte';

class SprintState {
  board = $state.raw<SprintBoard | null>(null);
  error = $state('');
  private serial = 0;

  /** The sprint running now, as far as this browser's clock can tell. */
  current = $derived(this.board?.current && this.board.current.endsAt > game.now ? this.board.current : null);
  joined = $derived(
    !!this.current?.members.some((m) => m.gameId === game.self?.gameId && m.status === 'running'),
  );

  async load() {
    const room = game.room?.id;
    const serial = ++this.serial;
    if (!room || room === PUBLIC_ROOM_ID || !game.self) {
      this.board = null;
      return;
    }
    try {
      const board = await api.sprint(room);
      if (serial === this.serial) this.board = board;
      this.error = '';
    } catch (failure) {
      if (serial === this.serial) this.error = (failure as Error).message;
    }
  }

  async start(title: string, minutes: number) {
    if (game.room) this.board = await api.startSprint(game.room.id, title, minutes);
  }

  async join(goal: string) {
    if (!game.room) return;
    await api.joinSprint(game.room.id, goal);
    await Promise.all([focusState.load(), this.load()]);
  }

  async end() {
    if (game.room) this.board = await api.endSprint(game.room.id);
  }
}

export const sprintState = new SprintState();
