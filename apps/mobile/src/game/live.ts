import {
  type ChatChannel,
  type ChatMessage,
  type ChatPage,
  type ClientMessage,
  MAX_OPEN_CHANNELS,
  type ServerMessage,
} from '@hexhold/shared';
import { queries } from '../state/cache';

/** Keeps saved chat data current from the live connection, so screens need not keep asking. */
let viewing: string | null = null;
let heard = '';
let transmit: (message: ClientMessage) => boolean = () => false;

function listen() {
  const list = queries.getQueryData<ChatChannel[]>(['channels']) ?? [];
  const mine = list.filter((c) => !c.id.startsWith('lounge:')).map((c) => c.id);
  const lounges = list.filter((c) => c.id.startsWith('lounge:')).map((c) => c.id);
  const channels = [...new Set([...(viewing ? [viewing] : []), ...mine, ...lounges])].slice(
    0,
    MAX_OPEN_CHANNELS,
  );
  const key = channels.join();
  if (key !== heard && channels.length && transmit({ type: 'chat.open', channels })) heard = key;
}

export function connected(send: (message: ClientMessage) => boolean) {
  transmit = send;
  heard = '';
  listen();
  // Whatever arrived while we were away.
  for (const queryKey of [['channels'], ['chat'], ['conversations'], ['thread']]) {
    void queries.invalidateQueries({ queryKey });
  }
}

export function view(channel: string | null) {
  viewing = channel;
  listen();
}

queries.getQueryCache().subscribe((event) => {
  if (event.type === 'updated' && event.query.queryKey[0] === 'channels') listen();
});

export function putMessage(message: ChatMessage, onlyIfShown = false) {
  queries.setQueryData<ChatPage>(['chat', message.channel], (page) => {
    if (!page) return page;
    const shown = page.messages.some((m) => m.id === message.id);
    if (!shown && onlyIfShown) return page;
    const messages = shown
      ? page.messages.map((m) => (m.id === message.id ? message : m))
      : [...page.messages, message].sort((a, b) => a.id - b.id).slice(-200);
    return { ...page, messages };
  });
}

export function applyLive(message: ServerMessage, myGameId: string | undefined) {
  if (message.type === 'chat.message') {
    const { channel, author, at } = message.message;
    putMessage(message.message);
    const quiet = channel === viewing || author.gameId === myGameId;
    queries.setQueryData<ChatChannel[]>(['channels'], (list) =>
      list?.map((c) =>
        c.id === channel ? { ...c, lastAt: at, unread: quiet ? c.unread : Math.min(99, c.unread + 1) } : c,
      ),
    );
  } else if (message.type === 'chat.update') {
    putMessage(message.message, true);
  } else if (message.type === 'direct') {
    void queries.invalidateQueries({ queryKey: ['thread', message.from.gameId] });
    void queries.invalidateQueries({ queryKey: ['conversations'] });
  }
}
