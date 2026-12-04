import type { ServerMessage } from '@hexhold/shared';

/** Delivery of chat to whoever has a conversation open, whichever room they are playing in. */
export interface ChatBus {
  publish(channel: string, message: ServerMessage, authorId: string | null): void;
  notify?(playerId: string, note: import('../push/push').Notification): void;
  toPlayer(playerId: string, message: ServerMessage): void;
}
