import { type ClientMessage, PUBLIC_ROOM_ID, type ServerMessage } from '@hexhold/shared';
import { game } from './game.svelte';
import { stored, token } from './session';
import { checkCapacity, connected, support } from './support.svelte';

const ROOM_KEY = 'hexhold.room';
let room = stored.get(ROOM_KEY) ?? PUBLIC_ROOM_ID;

export const currentRoom = () => room;

export function enterRoom(next: string) {
  if (next === room) return;
  room = next;
  stored.set(ROOM_KEY, next === PUBLIC_ROOM_ID ? null : next);
  game.leaveRoom();
  watched = [];
  reconnect();
}

const PING_MS = 20_000;
const SILENCE_LIMIT_MS = 45_000;
const MAX_BACKOFF_MS = 15_000;

let socket: WebSocket | null = null;
let attempts = 0;
let heardAt = 0;
let watched: string[] = [];

export function send(message: ClientMessage): boolean {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

/** Remembered so the same view is restored after a reconnect. */
export function watch(chunks: string[]) {
  watched = chunks;
  send({ type: 'watch', chunks });
}

function open() {
  game.status = 'connecting';
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(room)}`;
  const ws = new WebSocket(url);
  socket = ws;

  let opened = false;
  ws.onopen = () => {
    opened = true;
    connected();
    attempts = 0;
    heardAt = Date.now();
    game.status = 'online';
    send({ type: 'hello', token: token.get() ?? undefined });
    send({ type: 'watch', chunks: watched });
  };

  ws.onmessage = ({ data }) => {
    heardAt = Date.now();
    const message = JSON.parse(String(data)) as ServerMessage;
    const expired = message.type === 'error' && message.code === 'session_expired';
    if (expired) {
      token.set(null);
      game.signOut();
    }
    game.apply(message);
    // A fresh, signed-out connection is what brings the sign-in card back.
    if (expired) reconnect();
    // A room that is gone or closed to us sends us home to the public world.
    if (message.type === 'error' && message.code === 'no_room') enterRoom(PUBLIC_ROOM_ID);
  };

  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    game.status = 'offline';
    // The browser does not say why a connection was refused, so the server is asked.
    if (!opened && attempts >= 1) void checkCapacity();
    // A room that refuses the connection outright no longer exists.
    if (room !== PUBLIC_ROOM_ID && attempts >= 3 && !support.full) {
      enterRoom(PUBLIC_ROOM_ID);
      return;
    }
    const delay = Math.min(MAX_BACKOFF_MS, 600 * 2 ** attempts++);
    setTimeout(open, delay * (0.7 + Math.random() * 0.6));
  };
}

/** Starts a fresh connection after signing in or out. */
export function reconnect() {
  const previous = socket;
  socket = null;
  previous?.close();
  attempts = 0;
  open();
}

export function startConnection() {
  open();
  setInterval(() => {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (Date.now() - heardAt > SILENCE_LIMIT_MS) socket.close();
    else send({ type: 'ping' });
  }, PING_MS);
}
