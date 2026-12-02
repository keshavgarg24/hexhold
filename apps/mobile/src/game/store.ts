import {
  type AwayReport,
  type BannerView,
  type CellRecord,
  DEFAULT_RULES,
  type FocusPeer,
  type LandfallOption,
  type LeaderEntry,
  type NetworkSummary,
  type PlayerView,
  type RoomInfo,
  type Self,
  type ServerMessage,
  chunkOf,
} from '@hexhold/shared';
import { create } from 'zustand';

/** Where in-game messages go. The app points this at its toast; tests leave it alone. */
export const notifier: {
  toast: (text: string, tone?: 'info' | 'good' | 'bad', extra?: { title?: string }) => void;
} = { toast: () => {} };
const toast = (text: string, tone?: 'info' | 'good' | 'bad', extra?: { title?: string }) =>
  notifier.toast(text, tone, extra);

const EMPTY_NETWORK: NetworkSummary = {
  supply: [0, 0, 0, 0],
  chokepoints: [],
  seaLanes: [],
  nextWither: null,
};

/**
 * The part of the shared world the phone is looking at. Cells live in plain maps, because there can
 * be thousands and React should not diff them; `revision` says when they changed.
 */
export interface GameState {
  status: 'connecting' | 'online' | 'offline';
  room: RoomInfo | null;
  self: Self | null;
  me: PlayerView | null;
  banner: BannerView | null;
  network: NetworkSummary;
  leaderboard: LeaderEntry[];
  focusing: FocusPeer[];
  online: number;
  away: AwayReport | null;
  landfall: LandfallOption[] | null;
  checkDue: number | null;
  revision: number;
  /** Server time minus phone time, so countdowns agree with the server. */
  skew: number;
  apply: (message: ServerMessage) => void;
  keepChunks: (chunks: ReadonlySet<string>) => void;
  reset: () => void;
}

export const cells = new Map<string, CellRecord>();
export const players = new Map<string, PlayerView>();
const chunkCells = new Map<string, Set<string>>();

const put = (record: CellRecord) => {
  cells.set(record.cell, record);
  const chunk = chunkOf(record.cell);
  let set = chunkCells.get(chunk);
  if (!set) chunkCells.set(chunk, (set = new Set()));
  set.add(record.cell);
};
const drop = (cell: string) => {
  cells.delete(cell);
  chunkCells.get(chunkOf(cell))?.delete(cell);
};
const clearChunk = (chunk: string) => {
  for (const cell of chunkCells.get(chunk) ?? []) cells.delete(cell);
  chunkCells.set(chunk, new Set());
};

export const useGame = create<GameState>((set, get) => {
  const remember = (player: PlayerView) => {
    players.set(player.id, player);
    if (player.id === get().self?.id) set({ me: player });
  };
  const bump = () => set((s) => ({ revision: s.revision + 1 }));

  return {
    status: 'connecting',
    room: null,
    self: null,
    me: null,
    banner: null,
    network: EMPTY_NETWORK,
    leaderboard: [],
    focusing: [],
    online: 0,
    away: null,
    landfall: null,
    checkDue: null,
    revision: 0,
    skew: 0,

    apply(message) {
      switch (message.type) {
        case 'hello':
          set({ room: message.room, leaderboard: message.leaderboard, skew: message.now - Date.now() });
          break;
        case 'welcome':
          set({ self: message.self, me: message.player, away: message.away, skew: message.now - Date.now() });
          players.set(message.player.id, message.player);
          bump();
          break;
        case 'self':
          set({ self: message.self, skew: message.now - Date.now() });
          break;
        case 'chunk':
          clearChunk(message.chunk);
          for (const player of message.players) remember(player);
          for (const record of message.cells) put(record);
          bump();
          break;
        case 'empty':
          for (const chunk of message.chunks) clearChunk(chunk);
          bump();
          break;
        case 'cells':
          for (const player of message.players) remember(player);
          for (const cell of message.removed) drop(cell);
          for (const record of message.changes) put(record);
          bump();
          break;
        case 'player':
          remember(message.player);
          bump();
          break;
        case 'network':
          set({ network: message.network });
          break;
        case 'leaderboard':
          set({ leaderboard: message.entries });
          break;
        case 'presence':
          set({ online: message.online });
          break;
        case 'focus':
          set({ focusing: message.peers });
          break;
        case 'banner':
          set({ banner: message.banner });
          break;
        case 'landfall':
          set({ landfall: message.options });
          break;
        case 'checkin':
          set({ checkDue: message.expiresAt });
          break;
        case 'notice':
          toast(message.text, message.tone);
          break;
        case 'error':
          toast(message.message, 'bad');
          break;
        case 'discovery':
          toast(message.discovery.text, 'good', { title: message.discovery.title });
          break;
        case 'direct':
          toast(`New message from ${message.from.name}`, 'info');
          break;
        case 'season':
          toast(`Season ${message.season.number} has begun. The map is wild again.`, 'good');
          break;
        case 'reload':
          toast(message.reason, 'info');
          break;
        default:
          break;
      }
    },

    keepChunks(chunks) {
      let dropped = false;
      for (const [chunk, held] of chunkCells) {
        if (chunks.has(chunk)) continue;
        for (const cell of held) cells.delete(cell);
        chunkCells.delete(chunk);
        dropped = true;
      }
      if (dropped) bump();
    },

    reset() {
      cells.clear();
      players.clear();
      chunkCells.clear();
      set({
        self: null,
        me: null,
        banner: null,
        network: EMPTY_NETWORK,
        away: null,
        landfall: null,
        checkDue: null,
      });
      bump();
    },
  };
});

export const rulesOf = (room: RoomInfo | null) => room?.rules ?? DEFAULT_RULES;
