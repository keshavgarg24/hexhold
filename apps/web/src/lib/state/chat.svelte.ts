import {
  type ChatChannel,
  type ChatMessage,
  type ChatPage,
  type ChatReaction,
  MAX_OPEN_CHANNELS,
  type ServerMessage,
} from '@hexhold/shared';
import { alerts } from './alerts.svelte';
import { api } from './api';
import { game } from './game.svelte';
import { send } from './socket';

const TYPING_SHOWN_MS = 4000;
const TYPING_SENT_EVERY_MS = 2500;
const KEPT = 300;

class ChatState {
  open = $state(false);
  channels = $state.raw<ChatChannel[]>([]);
  /** The conversation on screen, or null while the list is showing. */
  active = $state<string | null>(null);
  page = $state.raw<ChatPage | null>(null);
  loading = $state(false);
  error = $state('');
  replyTo = $state.raw<ChatMessage | null>(null);
  /** Messages on their way to the server, shown at once. */
  pending = $state.raw<readonly { key: number; channel: string; body: string }[]>([]);
  private sent = 0;
  private typists = $state.raw<ReadonlyMap<string, { name: string; until: number }>>(new Map());
  private serial = 0;
  private typingSentAt = 0;

  unread = $derived(this.channels.reduce((sum, c) => sum + c.unread, 0));
  current = $derived(this.channels.find((c) => c.id === this.active) ?? null);
  typing = $derived([...this.typists.values()].filter((t) => t.until > game.now).map((t) => t.name));

  reset() {
    this.channels = [];
    this.active = null;
    this.page = null;
    this.replyTo = null;
    this.pending = [];
  }

  /** Fetches the list of conversations and asks to hear them. */
  async refresh() {
    if (!game.self) return this.reset();
    try {
      this.channels = await api.chatChannels();
      this.error = '';
      this.listen();
    } catch (failure) {
      this.error = (failure as Error).message;
    }
  }

  /** The open conversation first, then your own rooms, then as many lounges as fit. */
  listen() {
    if (!game.self) return;
    const mine = this.channels.filter((c) => !c.id.startsWith('lounge:')).map((c) => c.id);
    const lounges = this.channels.filter((c) => c.id.startsWith('lounge:')).map((c) => c.id);
    const wanted = [...new Set([...(this.active ? [this.active] : []), ...mine, ...lounges])];
    send({ type: 'chat.open', channels: wanted.slice(0, MAX_OPEN_CHANNELS) });
  }

  async show(channel: string) {
    this.active = channel;
    this.open = true;
    this.page = null;
    this.replyTo = null;
    this.typists = new Map();
    this.loading = true;
    this.listen();
    const serial = ++this.serial;
    try {
      const page = await api.chatPage(channel);
      if (serial !== this.serial) return;
      this.page = page;
      this.error = '';
      this.seen();
    } catch (failure) {
      if (serial === this.serial) this.error = (failure as Error).message;
    } finally {
      if (serial === this.serial) this.loading = false;
    }
  }

  back() {
    this.active = null;
    this.page = null;
    void this.refresh();
  }

  async older() {
    const page = this.page;
    const first = page?.messages[0];
    if (!page || !first || !page.more) return;
    const earlier = await api.chatPage(page.channel, first.id);
    if (this.page?.channel !== page.channel) return;
    this.page = { ...this.page, messages: [...earlier.messages, ...this.page.messages], more: earlier.more };
  }

  async post(body: string) {
    const channel = this.active;
    if (!channel) return;
    const replyTo = this.replyTo;
    const key = ++this.sent;
    this.replyTo = null;
    this.pending = [...this.pending, { key, channel, body }];
    try {
      this.put(await api.chatPost(channel, body, replyTo?.id ?? null));
    } catch (failure) {
      this.replyTo = replyTo;
      throw failure;
    } finally {
      this.settle((p) => p.key === key);
    }
  }

  private settle(done: (p: { key: number; channel: string; body: string }) => boolean) {
    const at = this.pending.findIndex(done);
    if (at >= 0) this.pending = this.pending.filter((_, i) => i !== at);
  }

  async edit(message: ChatMessage, body: string) {
    this.put(await api.chatEdit(message.id, body));
  }

  async remove(message: ChatMessage) {
    this.put(await api.chatRemove(message.id));
  }

  async react(message: ChatMessage, reaction: ChatReaction) {
    const mine = !!game.self && !!message.reactions[reaction]?.includes(game.self.gameId);
    this.put(await api.chatReact(message.id, reaction, !mine));
  }

  async pin(message: ChatMessage, on: boolean) {
    this.put(await api.chatPin(message.id, on));
  }

  sendTyping() {
    if (!this.active || performance.now() - this.typingSentAt < TYPING_SENT_EVERY_MS) return;
    this.typingSentAt = performance.now();
    send({ type: 'chat.typing', channel: this.active });
  }

  private seen() {
    const last = this.page?.messages.at(-1);
    const channel = this.active;
    if (!channel || !last || !this.open) return;
    void api.chatRead(channel, last.id).catch(() => {});
    this.channels = this.channels.map((c) => (c.id === channel ? { ...c, unread: 0 } : c));
  }

  /** Adds a message or replaces the copy already shown. */
  private put(message: ChatMessage) {
    const page = this.page;
    if (!page || page.channel !== message.channel) return;
    const index = page.messages.findIndex((m) => m.id === message.id);
    const messages =
      index >= 0
        ? page.messages.map((m, i) => (i === index ? message : m))
        : [...page.messages, message].sort((a, b) => a.id - b.id).slice(-KEPT);
    const others = page.pins.filter((p) => p.id !== message.id);
    const pins = message.pinned && !message.removed ? [message, ...others] : others;
    this.page = { ...page, messages, pins };
  }

  apply(message: ServerMessage) {
    if (message.type === 'chat.message') {
      const { channel, id, author, at } = message.message;
      const own = author.gameId === game.self?.gameId;
      const showing = this.open && this.active === channel;
      const known = this.page?.messages.some((m) => m.id === id);
      this.put(message.message);
      // The live copy can arrive before the reply to our own request.
      if (own) this.settle((p) => p.channel === channel && p.body === message.message.body);
      // Lounges are public chatter, so only your own rooms and banners call for attention.
      if (!own && !known && !channel.startsWith('lounge:') && !(showing && !document.hidden)) {
        const name = this.channels.find((c) => c.id === channel)?.name ?? 'Chat';
        alerts.message(name, `New message from ${author.name}`, channel);
      }
      this.typists = new Map([...this.typists].filter(([key]) => key !== author.gameId));
      if (showing) this.seen();
      this.channels = this.channels.map((c) =>
        c.id === channel
          ? { ...c, lastAt: at, unread: showing || own || known ? c.unread : Math.min(99, c.unread + 1) }
          : c,
      );
    } else if (message.type === 'chat.update') {
      // An update never adds a message that is not already on screen.
      if (this.page?.messages.some((m) => m.id === message.message.id)) this.put(message.message);
    } else if (message.type === 'chat.typing' && message.channel === this.active) {
      if (message.gameId === game.self?.gameId) return;
      this.typists = new Map(this.typists).set(message.gameId, {
        name: message.name,
        until: game.now + TYPING_SHOWN_MS,
      });
    } else if (message.type === 'chat.mention') {
      game.notify(`${message.from} mentioned you: ${message.excerpt}`, 'info');
      alerts.message(`${message.from} mentioned you`, message.excerpt, message.channel);
    }
  }
}

export const chatState = new ChatState();
game.onChat = (message) => chatState.apply(message);
