import type { ClientMessage, ServerMessage } from '@hexhold/shared';
import { API_URL } from '../config';
import { useSession } from '../state/session';
import { applyLive, connected } from './live';
import { useGame } from './store';

const PING_MS = 20_000;
const SILENCE_LIMIT_MS = 45_000;
const MAX_BACKOFF_MS = 15_000;

let socket: WebSocket | null = null;
let attempts = 0;
let heardAt = 0;
let watched: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let beat: ReturnType<typeof setInterval> | null = null;
let wanted = false;

const url = () => `${API_URL.replace(/^http/, 'ws')}/ws?room=world`;

export function send(message: ClientMessage): boolean {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

/** Remembered, so the same view is restored after the connection drops and comes back. */
export function watch(chunks: string[]) {
  watched = chunks;
  send({ type: 'watch', chunks });
}

function open(token: string | null) {
  useGame.setState({ status: 'connecting' });
  const ws = new WebSocket(url());
  socket = ws;
  ws.onopen = () => {
    attempts = 0;
    heardAt = Date.now();
    useGame.setState({ status: 'online' });
    send({ type: 'hello', token: token ?? undefined });
    send({ type: 'watch', chunks: watched });
    connected(send);
  };
  ws.onmessage = ({ data }) => {
    heardAt = Date.now();
    let message: ServerMessage;
    try {
      message = JSON.parse(String(data)) as ServerMessage;
    } catch {
      return;
    }
    if (message.type === 'error' && message.code === 'session_expired') void useSession.getState().signOut();
    useGame.getState().apply(message);
    applyLive(message, useSession.getState().me?.gameId);
    // The server accepts a request to listen only once it knows who is asking.
    if (message.type === 'welcome') connected(send);
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    useGame.setState({ status: 'offline' });
    if (!wanted) return;
    const delay = Math.min(MAX_BACKOFF_MS, 600 * 2 ** attempts++);
    timer = setTimeout(() => open(token), delay * (0.7 + Math.random() * 0.6));
  };
}

/** Opens the live connection for a signed-in player and keeps it alive until `disconnect`. */
export function connect(token: string) {
  disconnect();
  wanted = true;
  open(token);
  beat = setInterval(() => {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (Date.now() - heardAt > SILENCE_LIMIT_MS) socket.close();
    else send({ type: 'ping' });
  }, PING_MS);
}

export function disconnect() {
  wanted = false;
  if (timer) clearTimeout(timer);
  if (beat) clearInterval(beat);
  timer = beat = null;
  const previous = socket;
  socket = null;
  previous?.close();
  watched = [];
  useGame.getState().reset();
  useGame.setState({ status: 'offline' });
}
