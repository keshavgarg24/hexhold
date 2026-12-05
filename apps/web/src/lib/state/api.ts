import type {
  Account,
  Avatar,
  Buddy,
  Castle,
  ChatChannel,
  ChatMessage,
  ChatPage,
  ChatReaction,
  Conversation,
  DirectMessage,
  DirectorySort,
  Emote,
  FocusInsights,
  FocusOverview,
  FocusSession,
  HeatRow,
  MapSpec,
  Me,
  MemberAction,
  PlayerSummary,
  Post,
  Profile,
  PublicProfile,
  PurposeId,
  ReviewVerdict,
  RoomAdmin,
  RoomMusicState,
  RoomPage,
  RoomRules,
  RoomSettings,
  RoomSummary,
  ScheduleInput,
  SprintBoard,
  SupportReason,
  Task,
  Verification,
  Visibility,
} from '@hexhold/shared';
import { solve } from './proof';
import { token } from './session';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const auth = token.get();
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
        'X-UTC-Offset': String(-new Date().getTimezoneOffset()),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'You seem to be offline. Check your connection and try again.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.error ?? 'Something went wrong. Try again.');
  return data as T;
}

const id = encodeURIComponent;

/** Fetches a file with the session attached, then hands it to the browser to save. */
async function download(path: string): Promise<void> {
  const auth = token.get();
  const response = await fetch(`/api${path}`, {
    headers: auth ? { Authorization: `Bearer ${auth}` } : {},
  }).catch(() => null);
  if (!response?.ok) throw new ApiError(response?.status ?? 0, 'The file could not be prepared. Try again.');
  const name =
    /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv';
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const api = {
  nameStatus: (name: string) =>
    request<{ available: boolean; problem: string | null }>('GET', `/names/${id(name)}`),
  config: () => request<{ turnstileSiteKey: string | null }>('GET', '/config'),
  /** Whether the server is turning newcomers away. */
  status: () => request<{ full: boolean }>('GET', '/status'),
  support: (report: {
    reason: SupportReason;
    email: string;
    message: string;
    consent: true;
    turnstile?: string;
    context?: { cause?: string; page?: string };
  }) => request<{ received: true }>('POST', '/support', report),
  exportMyData: () => download('/me/export'),
  eraseMe: (recoveryKey: string) => request<void>('DELETE', '/me', { recoveryKey }),
  async register(name: string, color: string, turnstile?: string) {
    const { challenge, bits } = await request<{ challenge: string; bits: number }>('GET', '/challenge');
    const proof = { challenge, solution: await solve(challenge, bits) };
    // The form cannot be sent until the age and terms box is ticked.
    return request<Account>('POST', '/accounts', { name, color, proof, turnstile, agreed: true });
  },
  signIn: (gameId: string, recoveryKey: string, turnstile?: string) =>
    request<{ token: string }>('POST', '/sessions', { gameId, recoveryKey, turnstile }),
  me: () => request<Me>('GET', '/me'),
  settings: (settings: { color?: string; tourDone?: boolean }) => request<Me>('PATCH', '/me', settings),
  saveProfile: (profile: Profile) => request<Me>('PUT', '/me/profile', profile),
  newRecoveryKey: () => request<Account>('POST', '/me/recovery-key'),
  search: (query: string) => request<PlayerSummary[]>('GET', `/players?q=${id(query)}`),
  player: (gameId: string) => request<PublicProfile>('GET', `/players/${id(gameId)}`),
  connections: () =>
    request<{ following: PlayerSummary[]; followers: PlayerSummary[]; blocked: PlayerSummary[] }>(
      'GET',
      '/follows',
    ),
  follow: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/follows/${id(gameId)}`),
  block: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/blocks/${id(gameId)}`),
  report: (gameId: string, reason: string, detail: string) =>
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
  saveAvatar: (avatar: Avatar) => request<Me>('PUT', '/me/avatar', avatar),
  saveEmotes: (emotes: Emote[]) => request<Me>('PUT', '/me/emotes', { emotes }),
  rooms: () => request<{ mine: RoomSummary[]; listed: RoomSummary[] }>('GET', '/rooms'),
  room: (roomId: string) => request<RoomSummary>('GET', `/rooms/${id(roomId)}`),
  createRoom: (room: {
    purpose: PurposeId;
    name: string;
    description: string;
    visibility: Visibility;
    verification: Verification;
    map: MapSpec;
    rules: RoomRules;
  }) => request<RoomSummary>('POST', '/rooms', room),
  joinRoom: (code: string) => request<RoomSummary>('POST', '/rooms/join', { code }),
  joinListed: (roomId: string, note = '') =>
    request<RoomSummary>('POST', `/rooms/${id(roomId)}/join`, { note }),
  directory: (query: { q: string; purpose: string; sort: DirectorySort; page: number }) =>
    request<RoomPage>(
      'GET',
      `/rooms/directory?q=${id(query.q)}&purpose=${id(query.purpose)}&sort=${query.sort}&page=${query.page}`,
    ),
  roomAdmin: (roomId: string) => request<RoomAdmin>('GET', `/rooms/${id(roomId)}/admin`),
  updateRoom: (roomId: string, settings: RoomSettings) =>
    request<RoomAdmin>('PATCH', `/rooms/${id(roomId)}/admin`, settings),
  roomMember: (
    roomId: string,
    action: MemberAction,
    gameId: string,
    extra: { minutes?: number; reason?: string } = {},
  ) => request<RoomAdmin>('POST', `/rooms/${id(roomId)}/admin/members`, { action, gameId, ...extra }),
  newRoomCode: (roomId: string) => request<RoomAdmin>('POST', `/rooms/${id(roomId)}/admin/code`),
  newRoomSeason: (roomId: string) => request<RoomAdmin>('POST', `/rooms/${id(roomId)}/admin/season`),
  archiveRoom: (roomId: string, on: boolean) =>
    request<RoomAdmin>('PUT', `/rooms/${id(roomId)}/admin/archive`, { on }),
  addSchedule: (roomId: string, schedule: ScheduleInput) =>
    request<RoomAdmin>('POST', `/rooms/${id(roomId)}/admin/schedules`, schedule),
  removeSchedule: (roomId: string, scheduleId: string) =>
    request<RoomAdmin>('DELETE', `/rooms/${id(roomId)}/admin/schedules/${id(scheduleId)}`),
  roomExport: (roomId: string) => download(`/rooms/${id(roomId)}/admin/export.csv`),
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
  chatPin: (message: number, on: boolean) =>
    request<ChatMessage>('PUT', `/chat/messages/${message}/pin`, { on }),
  chatReport: (message: number, reason: string) =>
    request<void>('POST', `/chat/messages/${message}/report`, { reason }),
  chatRead: (channel: string, lastId: number) =>
    request<void>('PUT', `/chat/read?channel=${id(channel)}`, { lastId }),
  leaveRoom: (roomId: string) => request<void>('DELETE', `/rooms/${id(roomId)}/membership`),
  deleteRoom: (roomId: string) => request<void>('DELETE', `/rooms/${id(roomId)}`),
  paintRoom: (roomId: string, edits: MapSpec['edits']) =>
    request<RoomSummary>('PUT', `/rooms/${id(roomId)}/map`, { edits }),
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
  review: (sessionId: string, verdict: ReviewVerdict) =>
    request<void>('POST', `/focus/sessions/${id(sessionId)}/review`, { verdict }),
  insights: () => request<FocusInsights>('GET', '/focus/insights'),
  focusExport: () => download('/focus/export.csv'),
  buddies: () => request<Buddy[]>('GET', '/buddies'),
  buddy: (gameId: string, on: boolean) => request<void>(on ? 'PUT' : 'DELETE', `/buddies/${id(gameId)}`),
  goals: (goals: { dailyMinutes?: number; weeklyMinutes?: number }) =>
    request<void>('PUT', '/focus/goal', goals),
  dailyGoal: (dailyMinutes: number) => request<void>('PUT', '/focus/goal', { dailyMinutes }),
  addTask: (task: { title: string; estimate?: number; plannedDay?: string }) =>
    request<Task>('POST', '/tasks', task),
  updateTask: (
    taskId: string,
    change: { title?: string; done?: boolean; estimate?: number; plannedDay?: string },
  ) => request<Task>('PATCH', `/tasks/${id(taskId)}`, change),
  deleteTask: (taskId: string) => request<void>('DELETE', `/tasks/${id(taskId)}`),
  sprint: (roomId: string) => request<SprintBoard>('GET', `/rooms/${id(roomId)}/sprint`),
  startSprint: (roomId: string, title: string, minutes: number) =>
    request<SprintBoard>('POST', `/rooms/${id(roomId)}/sprint`, { title, minutes }),
  joinSprint: (roomId: string, goal: string) =>
    request<FocusSession>('POST', `/rooms/${id(roomId)}/sprint/join`, { goal, taskId: null }),
  endSprint: (roomId: string) => request<SprintBoard>('POST', `/rooms/${id(roomId)}/sprint/end`),
  heat: (roomId: string) => request<HeatRow[]>('GET', `/rooms/${id(roomId)}/heat`),
  roomPreview: (roomId: string) => request<RoomSummary>('GET', `/rooms/${id(roomId)}/preview`),
  roomMusic: (roomId: string) => request<RoomMusicState>('GET', `/rooms/${id(roomId)}/music`),
  setRoomMusic: (roomId: string, url: string) =>
    request<RoomMusicState>('PUT', `/rooms/${id(roomId)}/music`, { url }),
  setMusicAccess: (roomId: string, everyone: boolean) =>
    request<RoomMusicState>('PUT', `/rooms/${id(roomId)}/music/access`, { everyone }),
  castles: () => request<Castle[]>('GET', '/me/castles'),
  ask: (question: string, history: { mine: boolean; text: string }[] = []) =>
    request<{ answer: string; sources: { id: string; title: string }[] }>('POST', '/guide/ask', {
      question,
      history,
    }),
  focusHeat: () => request<[number, number, number][]>('GET', '/heat/focus'),
};
