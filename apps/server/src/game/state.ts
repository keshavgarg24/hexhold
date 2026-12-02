import type {
  Avatar,
  Emote,
  Energy,
  PlayerStats,
  SeasonResult,
  SeasonView,
  SupplyLevel,
} from '@hexhold/shared';

export interface Identity {
  id: string;
  gameId: string;
  name: string;
  color: string;
  avatar: Avatar;
}

export interface PlayerState extends Identity {
  bannerId: string | null;
  capital: string | null;
  energy: Energy;
  xp: number;
  shieldUntil: number;
  /** Banked from focus sessions. */
  supplies: number;
  bannerChangedAt: number;
  /** When the capital was last moved, which limits how often it can be. */
  resettledAt: number;
  lastSeen: number;
  stats: PlayerStats;
  /** Discovery ID to the time it was found. */
  discoveries: Record<string, number>;
  /** Cells lost while away, by attacker name. */
  losses: Record<string, number>;
  withered: number;
}

export interface BannerState {
  id: string;
  name: string;
  code: string;
}

export interface CellData {
  owner: string;
  wall: number;
  depot: boolean;
  supply: SupplyLevel;
  /** When supply stopped reaching this cell. */
  cutAt: number | null;
}

export interface ShoutState {
  id: string;
  playerId: string;
  channel: 'local' | 'banner';
  bannerId: string | null;
  cell: string | null;
  text: string;
  emote: Emote | null;
  at: number;
}

export interface WorldSnapshot {
  season: SeasonView | null;
  players: PlayerState[];
  banners: BannerState[];
  cells: [string, CellData][];
  shouts: ShoutState[];
  history: SeasonResult[];
}

export interface ChangeBatch {
  season: SeasonView | null;
  clearCells: boolean;
  players: PlayerState[];
  banners: BannerState[];
  removedBanners: string[];
  cells: [string, CellData][];
  removedCells: string[];
  shouts: ShoutState[];
  results: SeasonResult[];
}

export const SHOUT_HISTORY = 200;
export const RESULT_HISTORY = 12;

export const emptyStats = (): PlayerStats => ({
  cells: 0,
  points: 0,
  wonders: 0,
  claimed: 0,
  captured: 0,
  lost: 0,
  voyages: 0,
  seasonWins: 0,
});
