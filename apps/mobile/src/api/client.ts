import type {
  Account,
  ChatChannel,
  ChatMessage,
  ChatPage,
  FocusOverview,
  FocusSession,
  Me,
  RoomPage,
  RoomSummary,
  SupportReason,
  Task,
} from '@hexhold/shared';
import { API_URL } from '../config';
import { solve } from '../lib/proof';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let token: string | null = null;
let onExpired: () => void = () => {};

/** The session store tells the client which token to send, and what to do when the server refuses it. */
export function useToken(next: string | null, expired: () => void) {
  token = next;
  onExpired = expired;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'X-UTC-Offset': String(-new Date().getTimezoneOffset()),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token) onExpired();
    throw new ApiError(response.status, data?.error ?? 'Something went wrong. Try again.');
  }
  return data as T;
}

const id = encodeURIComponent;

export const api = {
  meta: () => request<{ api: number; minAppVersion: string; full: boolean }>('GET', '/meta'),
  config: () => request<{ turnstileSiteKey: string | null }>('GET', '/config'),
  nameStatus: (name: string) =>
    request<{ available: boolean; problem: string | null }>('GET', `/names/${id(name)}`),
  async register(name: string, color: string, turnstile?: string) {
    const { challenge, bits } = await request<{ challenge: string; bits: number }>('GET', '/challenge');
    const proof = { challenge, solution: await solve(challenge, bits) };
    return request<Account>('POST', '/accounts', { name, color, proof, turnstile, agreed: true });
  },
  signIn: (gameId: string, recoveryKey: string, turnstile?: string) =>
    request<{ token: string }>('POST', '/sessions', { gameId, recoveryKey, turnstile }),
  me: () => request<Me>('GET', '/me'),

  focus: () => request<FocusOverview>('GET', '/focus'),
  startFocus: (session: {
    minutes: number;
    goal: string;
    taskId: string | null;
    shareGoal: boolean;
    roomId: string;
  }) => request<FocusSession>('POST', '/focus', session),
  finishFocus: (result: {
    reached: 'yes' | 'partly' | 'no';
    note?: string;
    link?: string;
    rating?: number | null;
  }) => request<FocusSession>('POST', '/focus/finish', result),
  checkIn: () => request<{ accepted: boolean }>('POST', '/focus/checkin'),
  distraction: () => request<{ distractions: number }>('POST', '/focus/distraction'),
  addTask: (task: { title: string; estimate?: number }) => request<Task>('POST', '/tasks', task),
  updateTask: (taskId: string, change: { done?: boolean; title?: string }) =>
    request<Task>('PATCH', `/tasks/${id(taskId)}`, change),
  deleteTask: (taskId: string) => request<void>('DELETE', `/tasks/${id(taskId)}`),

  rooms: () => request<{ mine: RoomSummary[]; listed: RoomSummary[] }>('GET', '/rooms'),
  directory: (q: { q: string; purpose: string; sort: string; page: number }) =>
    request<RoomPage>(
      'GET',
      `/rooms/directory?q=${id(q.q)}&purpose=${id(q.purpose)}&sort=${q.sort}&page=${q.page}`,
    ),
  joinRoom: (code: string) => request<RoomSummary>('POST', '/rooms/join', { code }),
  joinListed: (roomId: string, note = '') =>
    request<RoomSummary>('POST', `/rooms/${id(roomId)}/join`, { note }),

  chatChannels: () => request<ChatChannel[]>('GET', '/chat/channels'),
  chatPage: (channel: string, before?: number) =>
    request<ChatPage>('GET', `/chat/messages?channel=${id(channel)}${before ? `&before=${before}` : ''}`),
  chatPost: (channel: string, body: string, replyTo: number | null) =>
    request<ChatMessage>('POST', `/chat/messages?channel=${id(channel)}`, { body, replyTo }),
  chatRead: (channel: string, lastId: number) =>
    request<void>('PUT', `/chat/read?channel=${id(channel)}`, { lastId }),

  support: (report: {
    reason: SupportReason;
    email: string;
    message: string;
    context?: { cause?: string; page?: string };
  }) => request<{ received: true }>('POST', '/support', { ...report, consent: true }),
  exportMyData: () => request<unknown>('GET', '/me/export'),
  eraseMe: (recoveryKey: string) => request<void>('DELETE', '/me', { recoveryKey }),
  registerDevice: (pushToken: string, platform: 'ios' | 'android') =>
    request<void>('PUT', '/devices', { token: pushToken, platform }),
  unregisterDevice: (pushToken: string) => request<void>('DELETE', '/devices', { token: pushToken }),
};
