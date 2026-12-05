import { create } from 'zustand';

/** Where the map should fly to. Setting a new one, even the same place, moves it again. */
interface MapTarget {
  lat: number;
  lng: number;
  zoom: number;
  at: number;
  /** The hexagon to point out when the map arrives, such as a castle. */
  cell: string | null;
}

export const useMapTarget = create<{
  target: MapTarget | null;
  flyTo: (lat: number, lng: number, zoom?: number, cell?: string) => void;
}>((set) => ({
  target: null,
  flyTo: (lat, lng, zoom, cell) =>
    set({ target: { lat, lng, zoom: zoom ?? 11, at: Date.now(), cell: cell ?? null } }),
}));
