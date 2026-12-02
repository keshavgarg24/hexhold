import { fileURLToPath } from 'node:url';
import type { ClientMessage, ServerMessage } from '@hexhold/shared';
import { cellAt, distance, neighbors } from '@hexhold/shared';
import WebSocket from 'ws';
import { DiskEarth } from '../src/earth/earth';

export const worldDir = fileURLToPath(new URL('../../web/public/world', import.meta.url));
export const atlas = new DiskEarth(worldDir);

export const PLAINS = cellAt(41.5, -93);

/** A straight run of adjacent land cells heading away from a start. */
export function corridor(start: string, length: number): string[] {
  const path = [start];
  while (path.length < length) {
    const last = path.at(-1) as string;
    const next = neighbors(last)
      .filter((c) => atlas.get(c) && !path.includes(c))
      .sort((a, b) => distance(b, start) - distance(a, start))[0];
    if (!next) throw new Error('Corridor ran out of land');
    path.push(next);
  }
  return path;
}

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

export class Peer {
  readonly inbox: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  private read = 0;

  private constructor(readonly socket: WebSocket) {
    socket.on('message', (data) => {
      this.inbox.push(JSON.parse(String(data)));
      for (const wake of this.waiters.splice(0)) wake();
    });
  }

  static async open(port: number, token?: string, room = 'world'): Promise<Peer> {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${room}`);
    const peer = new Peer(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });
    if (token) peer.send({ type: 'hello', token });
    return peer;
  }

  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message));
  }

  /** The next unread message of this type, waiting for it if needed. */
  async next<T extends ServerMessage['type']>(
    type: T,
    where: (m: Of<T>) => boolean = () => true,
  ): Promise<Of<T>> {
    const deadline = Date.now() + 5000;
    for (;;) {
      for (let i = this.read; i < this.inbox.length; i++) {
        const message = this.inbox[i] as Of<T>;
        if (message.type === type && where(message)) {
          this.read = i + 1;
          return message;
        }
      }
      if (Date.now() > deadline) {
        throw new Error(
          `No ${type} message. Saw: ${this.inbox.slice(this.read).map((m) => m.type + (m.type === 'error' ? `(${m.message})` : ''))}`,
        );
      }
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 100);
      });
    }
  }

  forget() {
    this.read = this.inbox.length;
  }

  close() {
    this.socket.close();
  }
}
