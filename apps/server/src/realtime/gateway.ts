import { type DirectMessage, type PlayerSummary, type ServerMessage, parseChannel } from '@hexhold/shared';
import type { ChatBus } from '../chat/bus';
import type { Load } from '../ops/guard';
import type { Notification } from '../push/push';
import type { Rooms } from '../rooms/rooms';
import type { SocialEvents } from '../social/social';
import type { Client, Shared } from './hub';

/** What spans every room: who is online, chat, and messages that follow a player wherever they are. */
export class Gateway implements SocialEvents, ChatBus {
  private rooms!: Rooms;
  /** The services every room's hub uses. */
  shared: Shared | null = null;
  isFocusing: (playerId: string) => boolean = () => false;
  load: () => Load = () => 'normal';
  count: (name: string, by?: number) => void = () => {};
  /** Called when a direct message arrives for someone who is not connected. */
  unseenMessage: (recipientId: string, fromName: string) => void = () => {};
  /** Something worth a phone notification, for someone who is not connected. */
  away: (recipientId: string, note: Notification) => void = () => {};

  /** Who has each conversation open. One set across all rooms. */
  private readonly listeners = new Map<string, Set<Client>>();

  attach(rooms: Rooms) {
    this.rooms = rooms;
  }

  isOnline(playerId: string) {
    return this.rooms.loaded().some((e) => e.hub.isOnline(playerId));
  }

  /** Replaces the conversations a connection hears. Each must already have been checked. */
  listen(client: Client, channels: readonly string[]) {
    const next = new Set(channels);
    for (const channel of client.channels) {
      if (!next.has(channel)) this.drop(client, channel);
    }
    for (const channel of next) {
      let set = this.listeners.get(channel);
      if (!set) this.listeners.set(channel, (set = new Set()));
      set.add(client);
    }
    client.channels = next;
  }

  private drop(client: Client, channel: string) {
    const set = this.listeners.get(channel);
    set?.delete(client);
    if (!set?.size) this.listeners.delete(channel);
    client.channels.delete(channel);
  }

  /** Stops someone who has left or been removed from hearing anything more from a room. */
  revoke(playerId: string, roomId: string) {
    for (const [channel, set] of this.listeners) {
      const ref = parseChannel(channel);
      if (!ref || ref.kind === 'lounge' || ref.roomId !== roomId) continue;
      for (const client of [...set]) if (client.playerId === playerId) this.drop(client, channel);
    }
  }

  /** After leaving or switching banners, only the current banner's chat may still be heard. */
  revokeTeams(playerId: string, roomId: string, keep: string | null) {
    for (const [channel, set] of this.listeners) {
      const ref = parseChannel(channel);
      if (ref?.kind !== 'team' || ref.roomId !== roomId || ref.bannerId === keep) continue;
      for (const client of [...set]) if (client.playerId === playerId) this.drop(client, channel);
    }
  }

  publish(channel: string, message: ServerMessage, authorId: string | null) {
    const set = this.listeners.get(channel);
    if (!set?.size) return;
    // Written out once, however many people are listening.
    const data = JSON.stringify(message);
    const social = this.shared?.social;
    for (const client of set) {
      if (authorId && client.playerId && social?.separated(authorId, client.playerId)) continue;
      client.transport.send(data);
    }
  }

  /** Sends a phone notification only when the player is not already looking. */
  notify(playerId: string, note: Notification) {
    if (!this.isOnline(playerId)) this.away(playerId, note);
  }

  toPlayer(playerId: string, message: ServerMessage) {
    for (const engine of this.rooms.loaded()) engine.hub.toPlayer(playerId, message);
  }

  followed(followeeId: string, follower: PlayerSummary) {
    this.toPlayer(followeeId, {
      type: 'notice',
      text: `${follower.name} started following you.`,
      tone: 'good',
      gameId: follower.gameId,
    });
    this.notify(followeeId, {
      title: 'A new follower',
      body: `${follower.name} is following your journey.`,
      channel: 'rooms',
      data: { kind: 'follow', player: follower.gameId },
    });
  }

  message(recipientId: string, message: DirectMessage, from: PlayerSummary) {
    this.toPlayer(recipientId, { type: 'direct', message, from });
    if (!this.isOnline(recipientId)) this.unseenMessage(recipientId, from.name);
  }
}
