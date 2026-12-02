export type PanelKind =
  | 'profile'
  | 'edit-profile'
  | 'people'
  | 'messages'
  | 'thread'
  | 'banner'
  | 'standings'
  | 'lifeline'
  | 'focus'
  | 'rooms'
  /** Running a room you own or moderate; `gameId` carries the room's ID. */
  | 'manage'
  | 'places'
  | 'figure'
  | 'help';

export interface Panel {
  kind: PanelKind;
  /** Whose profile or conversation is open; absent for your own. */
  gameId?: string;
}

/** The zoom at which a single place is comfortable to play. */
export const HOME_ZOOM = 13.6;

export type MapView = 'atlas' | 'elevation' | 'control' | 'density' | 'battles' | 'focus';
const VIEWS: readonly MapView[] = ['atlas', 'elevation', 'control', 'density', 'battles', 'focus'];

const savedView = (): { view: MapView; flat: boolean } => {
  try {
    const saved = JSON.parse(localStorage.getItem('hexhold.view') ?? '{}');
    return { view: VIEWS.includes(saved.view) ? saved.view : 'atlas', flat: !!saved.flat };
  } catch {
    return { view: 'atlas', flat: false };
  }
};
const initial = savedView();

export const ui = $state({
  /** True while the "find me" card is open. */
  locating: false,
  /** The hexagon whose starting territory is being previewed. */
  settle: null as string | null,
  panel: null as Panel | null,
  view: initial.view,
  flat: initial.flat,
  /** The player's own position, kept in this tab only. */
  here: null as { lat: number; lng: number; cell: string } | null,
  /** While set, tapping the map paints this terrain onto a room's map. */
  brush: null as { terrain: string; size: number; edits: Map<string, string> } | null,
  selected: null as string | null,
  flaring: false,
  zoom: 1.4,
  /** Set to ask the map to fly somewhere. The counter makes repeats count. */
  flight: null as { cell: string; zoom?: number; at: number } | null,
  globe: 0,
});

export const openPanel = (kind: PanelKind, gameId?: string) => {
  ui.panel = { kind, gameId };
  ui.selected = null;
};

export const closePanel = () => {
  ui.panel = null;
};

export const flyTo = (cell: string, zoom?: number) => {
  ui.flight = { cell, zoom, at: performance.now() };
};

export function rememberView() {
  try {
    localStorage.setItem('hexhold.view', JSON.stringify({ view: ui.view, flat: ui.flat }));
  } catch {
    // The choice then lasts only for this visit.
  }
}
