import { create } from 'zustand';

/** Where the map should fly to. Setting a new one, even the same place, moves it again. */
interface MapTarget {
  lat: number;
  lng: number;
  zoom: number;
  at: number;
}

export const useMapTarget = create<{
  target: MapTarget | null;
  flyTo: (lat: number, lng: number, zoom?: number) => void;
}>((set) => ({
  target: null,
  flyTo: (lat, lng, zoom = 11) => set({ target: { lat, lng, zoom, at: Date.now() } }),
}));
