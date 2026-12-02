import type { ServerMessage } from '@hexhold/shared';

/** Delivery of chat to whoever has a conversation open, whichever room they are playing in. */
export interface ChatBus {
  publish(channel: string, message: ServerMessage, authorId: string | null): void;
  toPlayer(playerId: string, message: ServerMessage): void;
}
