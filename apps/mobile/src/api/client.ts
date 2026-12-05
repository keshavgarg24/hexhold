import type {
  Account,
  Buddy,
  Castle,
  ChatChannel,
  ChatMessage,
  ChatPage,
  ChatReaction,
  Conversation,
  DirectMessage,
  FocusInsights,
  FocusOverview,
  FocusSession,
  HeatRow,
  MapSpec,
  Me,
  PlayerSummary,
  Post,
  Profile,
  PublicProfile,
  PurposeId,
  RoomMusicState,
  RoomPage,
  RoomRules,
  RoomSummary,
  SprintBoard,
  SupportReason,
  Task,
  Verification,
  Visibility,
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

export const currentToken = () => token;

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
  settings: (change: { color?: string; tourDone?: boolean }) => request<Me>('PATCH', '/me', change),
  saveProfile: (profile: Profile) => request<Me>('PUT', '/me/profile', profile),
  newRecoveryKey: () => request<Account>('POST', '/me/recovery-key'),

  players: (query: string) => request<PlayerSummary[]>('GET', `/players?q=${id(query)}`),
  player: (gameId: string) => request<PublicProfile>('GET', `/players/${id(gameId)}`),
  connections: () =>
    request<{ following: PlayerSummary[]; followers: PlayerSummary[]; blocked: PlayerSummary[] }>(
      'GET',
      '/follows',
    ),
  follow: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/follows/${id(gameId)}`),
  block: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/blocks/${id(gameId)}`),
  reportPlayer: (gameId: string, reason: string, detail: string) =>
    request<void>('POST', `/reports/${id(gameId)}`, { reason, detail }),
  feed: () => request<Post[]>('GET', '/feed'),
  createPost: (body: string) => request<Post>('POST', '/me/posts', { body }),
  deletePost: (postId: string) => request<void>('DELETE', `/me/posts/${id(postId)}`),
  conversations: () => request<Conversation[]>('GET', '/conversations'),
  thread: (gameId: string) =>
    request<{ with: PlayerSummary; messages: DirectMessage[]; refusal: string | null }>(
      'GET',
      `/messages/${id(gameId)}`,
    ),
  send: (gameId: string, body: string) => request<DirectMessage>('POST', `/messages/${id(gameId)}`, { body }),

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
  insights: () => request<FocusInsights>('GET', '/focus/insights'),
  buddies: () => request<Buddy[]>('GET', '/buddies'),
  buddy: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/buddies/${id(gameId)}`),
  goals: (goals: { dailyMinutes?: number; weeklyMinutes?: number }) =>
    request<void>('PUT', '/focus/goal', goals),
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
  createRoom: (room: {
    purpose: PurposeId;
    name: string;
    description: string;
    visibility: Visibility;
    verification: Verification;
    map: MapSpec;
    rules: RoomRules;
  }) => request<RoomSummary>('POST', '/rooms', room),
  room: (roomId: string) => request<RoomSummary>('GET', `/rooms/${id(roomId)}`),
  leaveRoom: (roomId: string) => request<void>('DELETE', `/rooms/${id(roomId)}/membership`),
  sprint: (roomId: string) => request<SprintBoard>('GET', `/rooms/${id(roomId)}/sprint`),
  startSprint: (roomId: string, title: string, minutes: number) =>
    request<SprintBoard>('POST', `/rooms/${id(roomId)}/sprint`, { title, minutes }),
  joinSprint: (roomId: string, goal: string) =>
    request<FocusSession>('POST', `/rooms/${id(roomId)}/sprint/join`, { goal, taskId: null }),
  endSprint: (roomId: string) => request<SprintBoard>('POST', `/rooms/${id(roomId)}/sprint/end`),
  heat: (roomId: string) => request<HeatRow[]>('GET', `/rooms/${id(roomId)}/heat`),
  joinListed: (roomId: string, note = '') =>
    request<RoomSummary>('POST', `/rooms/${id(roomId)}/join`, { note }),

  chatChannels: () => request<ChatChannel[]>('GET', '/chat/channels'),
  chatPage: (channel: string, before?: number) =>
    request<ChatPage>('GET', `/chat/messages?channel=${id(channel)}${before ? `&before=${before}` : ''}`),
  chatPost: (channel: string, body: string, replyTo: number | null) =>
    request<ChatMessage>('POST', `/chat/messages?channel=${id(channel)}`, { body, replyTo }),
  chatEdit: (message: number, body: string) =>
    request<ChatMessage>('PATCH', `/chat/messages/${message}`, { body }),
  chatRemove: (message: number) => request<ChatMessage>('DELETE', `/chat/messages/${message}`),
  chatReact: (message: number, reaction: ChatReaction, on: boolean) =>
    request<ChatMessage>('PUT', `/chat/messages/${message}/reaction`, { reaction, on }),
  chatReport: (message: number, reason: string) =>
    request<void>('POST', `/chat/messages/${message}/report`, { reason }),
  chatRead: (channel: string, lastId: number) =>
    request<void>('PUT', `/chat/read?channel=${id(channel)}`, { lastId }),

  support: (report: {
    reason: SupportReason;
    email: string;
    message: string;
    context?: { cause?: string; page?: string };
    turnstile?: string;
  }) => request<{ received: true }>('POST', '/support', { ...report, consent: true }),
  castles: () => request<Castle[]>('GET', '/me/castles'),
  roomMusic: (roomId: string) => request<RoomMusicState>('GET', `/rooms/${id(roomId)}/music`),
  setRoomMusic: (roomId: string, url: string) =>
    request<RoomMusicState>('PUT', `/rooms/${id(roomId)}/music`, { url }),
  setMusicAccess: (roomId: string, everyone: boolean) =>
    request<RoomMusicState>('PUT', `/rooms/${id(roomId)}/music/access`, { everyone }),
  nudges: () => request<{ on: boolean }>('GET', '/me/nudges'),
  setNudges: (on: boolean) => request<{ on: boolean }>('PUT', '/me/nudges', { on }),
  ask: (question: string, history: { mine: boolean; text: string }[] = []) =>
    request<{ answer: string; sources: { id: string; title: string }[] }>('POST', '/guide/ask', {
      question,
      history,
    }),
  exportMyData: () => request<unknown>('GET', '/me/export'),
  eraseMe: (recoveryKey: string) => request<void>('DELETE', '/me', { recoveryKey }),
  registerDevice: (pushToken: string, platform: 'ios' | 'android') =>
    request<void>('PUT', '/devices', { token: pushToken, platform }),
  unregisterDevice: (pushToken: string) => request<void>('DELETE', '/devices', { token: pushToken }),
};
