import {
  type Atlas,
  BLOCK_RESOLUTION,
  type HeatRow,
  type LandfallOption,
  type RoomInfo,
  cellAt,
  chunkOf,
  mapCentre,
  placeKind,
  startingLand,
} from '@hexhold/shared';
import { avatarSvg } from '@hexhold/shared';
import type { FeatureCollection } from 'geojson';
import { gridDisk, latLngToCell } from 'h3-js';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { act, flare } from '../state/actions';
import { api } from '../state/api';
import { type Effect, game } from '../state/game.svelte';
import { send, watch } from '../state/socket';
import { HOME_ZOOM, type MapView, openPanel, ui } from '../state/ui.svelte';
import { worldData } from '../state/world.svelte';
import {
  boundaryFeatures,
  cellShape,
  cellShapes,
  collection,
  focusHeat,
  heatResolution,
  lngLatOf,
  paintFeatures,
  territoryFeatures,
  territoryHeat,
  visibleChunks,
  wonderFeatures,
} from './features';
import { PainterPool } from './hex/pool';
import { ICON_PIXEL_RATIO, creature, mapIcons } from './icons';

/** From this zoom the map streams live territory. */
const WATCH_ZOOM = 11.4;
/** From this zoom individual cells can be picked. */
export const PLAY_ZOOM = 12.2;
const MAX_ZOOM = 16.4;
/** Painted hexagons appear from here; farther out the shaded relief stands in for them. */
const HEX_ZOOM = 6;
const HEAT_REFRESH_MS = 12_000;
const CITY_LABELS = 28;
const HOVER_SEND_MS = 160;
const NAME_TAG_LIMIT = 60;
const NAME_TAG_ZOOM = 12.8;
/** From here the labels come from the detailed place files rather than the list of large cities. */
const PLACE_LABEL_ZOOM = 10.2;
const PLACE_LABELS = 60;
const BUBBLE_MS = 8000;
const FLARE_MS = 6000;

const OWNER_LAYERS = ['realms', 'walls', 'cutOff', 'lanes', 'buildings', 'weak', 'frontier'] as const;

/** Symbol sizes double with each zoom step, as the hexagons do. */
const SYMBOL = (home: number) => byZoom(WATCH_ZOOM, home * 0.22, 13.8, home, MAX_ZOOM, home * 4);

const byZoom = (...stops: number[]): any => ['interpolate', ['exponential', 2], ['zoom'], ...stops];
const fade = (from: number, to: number, opacity = 1): any => [
  'interpolate',
  ['linear'],
  ['zoom'],
  from,
  0,
  to,
  opacity,
];

function style(): StyleSpecification {
  const empty = () => ({ type: 'geojson' as const, data: collection([]) });
  const icon = (id: string, source: string, size: any, minzoom: number) => ({
    id,
    type: 'symbol' as const,
    source,
    minzoom,
    layout: {
      'icon-image': ['get', 'icon'] as any,
      'icon-size': size,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['get', 'order'] as any,
      'icon-offset': [0, -6] as [number, number],
    },
  });
  return {
    version: 8,
    projection: { type: 'globe' },
    sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 4, 0.6, 6, 0] },
    sources: {
      relief: {
        type: 'raster',
        tiles: [`${location.origin}/world/tiles/{z}/{x}/{y}.webp`],
        tileSize: 256,
        maxzoom: 6,
      },
      heights: {
        type: 'raster',
        tiles: [`${location.origin}/world/heights/{z}/{x}/{y}.webp`],
        tileSize: 256,
        maxzoom: 5,
      },
      heat: empty(),
      focus: empty(),
      boundary: empty(),
      paint: empty(),
      rivers: { type: 'geojson', data: `${location.origin}/world/rivers.geojson` },
      realms: empty(),
      walls: empty(),
      cutOff: empty(),
      lanes: empty(),
      frontier: empty(),
      buildings: empty(),
      weak: empty(),
      start: empty(),
      wonders: { type: 'geojson', data: wonderFeatures() },
      hover: empty(),
      selection: empty(),
    },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#175272' } },
      { id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-fade-duration': 150 } },
      {
        id: 'heights',
        type: 'raster',
        source: 'heights',
        layout: { visibility: 'none' },
        paint: { 'raster-fade-duration': 150 },
      },
      {
        id: 'rivers',
        type: 'line',
        source: 'rivers',
        minzoom: 3,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#58b4d4',
          'line-opacity': fade(3, 4, 0.9),
          'line-width': byZoom(3, 0.4, 6, 1.1, 9, 2.6, 11, 6, 13.6, 24),
        },
      },
      {
        id: 'paint',
        type: 'fill',
        source: 'paint',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.95, 'fill-outline-color': '#ffd45c' },
      },
      {
        id: 'heat-fill',
        type: 'fill',
        source: 'heat',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0, 'fill-antialias': true },
      },
      {
        id: 'heat-edge',
        type: 'line',
        source: 'heat',
        paint: { 'line-color': '#fff6d6', 'line-opacity': 0, 'line-width': 0.7 },
      },
      {
        id: 'focus-heat',
        type: 'heatmap',
        source: 'focus',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1.3, 6, 2.2, 10, 3],
          'heatmap-radius': ['interpolate', ['exponential', 1.6], ['zoom'], 0, 9, 4, 34, 8, 110, 11, 260],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(33,102,172,0)',
            0.15,
            'rgba(65,160,220,0.55)',
            0.35,
            'rgba(110,220,190,0.72)',
            0.55,
            'rgba(250,224,90,0.82)',
            0.75,
            'rgba(247,127,0,0.9)',
            1,
            'rgba(229,56,59,0.95)',
          ],
          'heatmap-opacity': 0.9,
        },
      },
      {
        id: 'boundary',
        type: 'line',
        source: 'boundary',
        paint: { 'line-color': '#ffd45c', 'line-width': 2.5, 'line-dasharray': [3, 2] },
      },
      {
        id: 'territory',
        type: 'fill',
        source: 'realms',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'mine'], 0.56, 0.46] },
      },
      { id: 'cut-off', type: 'fill', source: 'cutOff', paint: { 'fill-pattern': 'cutoff' } },
      {
        id: 'border-shadow',
        type: 'line',
        source: 'realms',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': '#1a120b', 'line-opacity': 0.55, 'line-width': byZoom(8.6, 2.4, 13.6, 12) },
      },
      {
        id: 'border',
        type: 'line',
        source: 'realms',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': byZoom(8.6, 1.4, 13.6, 8) },
      },
      {
        id: 'walls',
        type: 'line',
        source: 'walls',
        layout: { 'line-join': 'miter' },
        paint: { 'line-color': '#efe6cf', 'line-width': ['*', ['get', 'level'], 1.7] },
      },
      {
        id: 'lanes',
        type: 'line',
        source: 'lanes',
        paint: { 'line-color': '#fff1c2', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.9 },
      },
      {
        id: 'frontier',
        type: 'circle',
        source: 'frontier',
        minzoom: PLAY_ZOOM,
        paint: {
          'circle-radius': byZoom(PLAY_ZOOM, 1.8, 13.8, 3.8, MAX_ZOOM, 18),
          'circle-color': ['case', ['get', 'rival'], '#ff8a63', '#fff6d6'],
          'circle-stroke-color': '#231a12',
          'circle-stroke-width': 1.3,
        },
      },
      {
        id: 'start',
        type: 'fill',
        source: 'start',
        paint: { 'fill-color': '#ffd45c', 'fill-opacity': 0.34, 'fill-outline-color': '#fff6d6' },
      },
      {
        id: 'hover',
        type: 'line',
        source: 'hover',
        paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.8 },
      },
      {
        id: 'selection-shadow',
        type: 'line',
        source: 'selection',
        paint: { 'line-color': '#231a12', 'line-width': 7, 'line-opacity': 0.75 },
      },
      {
        id: 'selection',
        type: 'line',
        source: 'selection',
        paint: { 'line-color': '#ffd45c', 'line-width': 3.5 },
      },
      {
        id: 'wonders',
        type: 'symbol',
        source: 'wonders',
        minzoom: 2.2,
        layout: {
          'icon-image': 'wonder',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 2.2, 0.28, 5, 0.55, 9, 0.7, 11, 0.95, 13.6, 2.6],
          'icon-allow-overlap': true,
          'icon-offset': [0, -10],
        },
      },
      icon('buildings', 'buildings', SYMBOL(1.2), WATCH_ZOOM),
      {
        id: 'weak',
        type: 'symbol',
        source: 'weak',
        minzoom: PLAY_ZOOM,
        layout: {
          'icon-image': 'warning',
          'icon-size': SYMBOL(0.36),
          'icon-allow-overlap': true,
          'icon-offset': [26, 14],
        },
      },
    ],
  };
}

// The map library runs a worker of its own, which the bundler has to build and point it at.
maplibregl.setWorkerUrl(mapWorkerUrl);

export class MapController {
  private readonly map: maplibregl.Map;
  private chunks = new Set<string>();
  private readonly painters = new PainterPool();
  private heatRows: HeatRow[] = [];
  private heatGrain = 0;
  private ready = false;
  private frame = 0;
  private lastViewAt = 0;
  private lastHoverSent = 0;
  private hovered: string | null = null;
  private viewSerial = 0;
  private roomKey = '';
  private hexKey = '';
  private readonly nameTags = new Map<string, maplibregl.Marker>();
  private readonly cityTags = new Map<string, maplibregl.Marker>();
  private hereMarker: maplibregl.Marker | null = null;
  private readonly cursors = new Map<string, maplibregl.Marker>();
  private readonly bubbles = new Map<string, maplibregl.Marker>();
  private pins: maplibregl.Marker[] = [];
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly unsubscribe: () => void;

  private get atlas(): Atlas {
    return game.atlas;
  }

  constructor(container: HTMLElement) {
    const narrow = container.clientWidth < 700;
    const scale = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)));
    maplibregl.addProtocol('hexes', async ({ url }, abort) => {
      const [key, view, z, x, y] = url.slice('hexes://'.length).split('/') as [
        string,
        string,
        string,
        string,
        string,
      ];
      const data = await this.painters.draw(
        {
          key,
          view: view === 'elevation' ? 'elevation' : 'atlas',
          z: Number(z),
          x: Number(x),
          y: Number(y),
          scale,
        },
        abort.signal,
      );
      return { data };
    });
    // Painting times, readable from the console while developing.
    if (import.meta.env.DEV) Object.assign(window, { hexholdPainting: this.painters.stats });
    this.map = new maplibregl.Map({
      container,
      style: style(),
      center: [18, 22],
      zoom: narrow ? 0.9 : 1.9,
      minZoom: 0.6,
      maxZoom: MAX_ZOOM,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.map.on('load', () => {
      for (const [name, image] of mapIcons())
        this.map.addImage(name, image, { pixelRatio: ICON_PIXEL_RATIO });
      this.ready = true;
      this.setProjection(ui.flat);
      this.applyRoom(game.room);
      this.setView(ui.view);
      this.updateView();
      this.refresh();
    });
    this.map.on('moveend', () => {
      this.syncCityTags();
      this.drawHeat();
    });
    this.map.on('move', () => {
      if (performance.now() - this.lastViewAt > 250) this.updateView();
    });
    this.map.on('moveend', () => this.updateView());
    this.map.on('click', (event) => this.click(event));
    this.map.on('contextmenu', (event) => {
      const cell = cellAt(event.lngLat.lat, event.lngLat.wrap().lng);
      if (this.map.getZoom() >= PLAY_ZOOM && game.self) flare(cell);
    });
    this.map.on('mousemove', (event) => this.hover(cellAt(event.lngLat.lat, event.lngLat.wrap().lng)));
    this.map.on('mouseout', () => this.hover(null));
    container.addEventListener('keydown', this.keydown);

    this.unsubscribe = game.subscribe((effect) => this.animate(effect));
    this.timers.push(setInterval(() => this.syncCursors(), 200));
    this.timers.push(setInterval(() => void this.loadHeat(), HEAT_REFRESH_MS));
    // Shields and affordability change with time alone, so redraw now and then.
    this.timers.push(setInterval(() => this.refresh(), 5000));
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.timers.forEach(clearInterval);
    this.unsubscribe();
    this.map.getContainer().removeEventListener('keydown', this.keydown);
    this.painters.close();
    maplibregl.removeProtocol('hexes');
    this.map.remove();
  }

  zoomBy(step: number) {
    this.map.easeTo({ zoom: this.map.getZoom() + step, duration: 250 });
  }

  globe() {
    this.map.flyTo({ zoom: this.map.getContainer().clientWidth < 700 ? 0.9 : 1.9, speed: 1.4 });
  }

  fly(cell: string, zoom = Math.max(this.map.getZoom(), HOME_ZOOM)) {
    this.map.flyTo({ center: lngLatOf(cell), zoom, speed: 1.5, essential: false });
  }

  setProjection(flat: boolean) {
    if (this.ready) this.map.setProjection({ type: flat ? 'mercator' : 'globe' });
  }

  setView(view: MapView) {
    if (!this.ready) return;
    const earth = game.room?.map.base.kind !== 'generated';
    const show = (layer: string, visible: boolean) =>
      this.map.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none');
    show('relief', earth && view !== 'elevation');
    show('heights', earth && view === 'elevation');
    show('focus-heat', view === 'focus');
    this.addHexLayer(view === 'elevation' ? 'elevation' : 'atlas');
    // Heat is easier to read over a quieter map.
    const quiet = view !== 'atlas' && view !== 'elevation';
    for (const layer of ['relief', 'hexes']) {
      if (!this.map.getLayer(layer)) continue;
      this.map.setPaintProperty(layer, 'raster-brightness-max', quiet ? 0.55 : 1);
      this.map.setPaintProperty(layer, 'raster-saturation', quiet ? -0.55 : 0);
    }
    this.styleHeat(view);
    void this.loadHeat();
  }

  /** The painted hexagons: pictures drawn by background threads, so the page stays free to move them. */
  private addHexLayer(style: 'atlas' | 'elevation') {
    const room = game.room;
    const key = room ? `${room.id}.${this.hashOf(JSON.stringify(room.map))}` : 'earth';
    const invented = room?.map.base.kind === 'generated';
    const tiles = [`hexes://${key}/${style}/{z}/{x}/{y}`];
    if (this.hexKey === `${key}/${invented}`) {
      const source = this.map.getSource('hexes') as maplibregl.RasterTileSource;
      if (source.tiles?.[0] !== tiles[0]) source.setTiles(tiles);
      return;
    }
    this.hexKey = `${key}/${invented}`;
    this.painters.setMap(key, room?.map ?? { base: { kind: 'earth' }, edits: [] });
    if (this.map.getLayer('hexes')) this.map.removeLayer('hexes');
    if (this.map.getSource('hexes')) this.map.removeSource('hexes');
    // An invented land has no relief behind it, so its hexagons are wanted from much farther out.
    const from = invented ? 4 : HEX_ZOOM;
    this.map.addSource('hexes', { type: 'raster', tiles, tileSize: 512, minzoom: from, maxzoom: 15 });
    this.map.addLayer(
      {
        id: 'hexes',
        type: 'raster',
        source: 'hexes',
        paint: {
          'raster-opacity': invented ? 1 : fade(HEX_ZOOM, HEX_ZOOM + 0.5),
          'raster-fade-duration': 120,
        },
      },
      'rivers',
    );
  }

  private hashOf(text: string) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
  }

  private styleHeat(view: MapView) {
    const set = (
      layer: string,
      property: Parameters<maplibregl.Map['setPaintProperty']>[1],
      value: unknown,
    ) => this.map.setPaintProperty(layer, property, value as never);
    const ramp = (key: string, ...stops: (number | string)[]): any => [
      'interpolate',
      ['linear'],
      ['get', key],
      ...stops,
    ];
    // In the everyday views, land held by players still shows when too far out to see single realms.
    const farOnly = (value: unknown): any => [
      'interpolate',
      ['linear'],
      ['zoom'],
      10.4,
      value,
      WATCH_ZOOM,
      0,
    ];
    if (view === 'control') {
      set('heat-fill', 'fill-color', ['get', 'color']);
      set('heat-fill', 'fill-opacity', ['*', 0.9, ['+', 0.25, ['*', 0.75, ['get', 'density']]]]);
      set('heat-edge', 'line-opacity', 0.5);
    } else if (view === 'density' || view === 'battles') {
      const key = view === 'density' ? 'density' : 'battle';
      set(
        'heat-fill',
        'fill-color',
        ramp(key, 0, '#2166ac', 0.3, '#41b6c4', 0.55, '#fae05a', 0.78, '#f77f00', 1, '#e5383b'),
      );
      set('heat-fill', 'fill-opacity', ['case', ['>', ['get', key], 0], 0.82, 0]);
      set('heat-edge', 'line-opacity', 0.35);
    } else {
      set('heat-fill', 'fill-color', ['get', 'color']);
      set('heat-fill', 'fill-opacity', view === 'focus' ? 0 : farOnly(0.72));
      set('heat-edge', 'line-opacity', view === 'focus' ? 0 : farOnly(0.45));
    }
  }

  private async loadHeat() {
    if (!this.ready || document.hidden) return;
    const view = ui.view;
    try {
      if (view === 'focus') {
        const points = await api.focusHeat();
        if (ui.view === 'focus') this.set('focus', focusHeat(points));
        return;
      }
      const heatView = view === 'control' || view === 'density' || view === 'battles';
      if (!heatView && this.map.getZoom() >= WATCH_ZOOM) return;
      const room = game.room?.id;
      if (!room) return;
      this.heatRows = await api.heat(room);
      this.heatGrain = 0;
      this.drawHeat();
      if (heatView && !this.heatRows.length)
        game.notify('Nobody holds land yet. The first capital lights up here.', 'info');
    } catch (error) {
      console.warn('Heat did not load', error);
    }
  }

  private drawHeat() {
    const grain = heatResolution(this.map.getZoom());
    if (grain === this.heatGrain) return;
    this.heatGrain = grain;
    this.set('heat', territoryHeat(this.heatRows, grain));
  }

  /** Moves the map to a room's ground, if it differs from what is shown. */
  applyRoom(room: RoomInfo | null) {
    if (!this.ready) return;
    const key = room ? `${room.id}:${JSON.stringify(room.map)}` : '';
    if (key === this.roomKey) return;
    const first = this.roomKey === '';
    this.roomKey = key;
    const base = room?.map.base ?? { kind: 'earth' as const };
    const centre = room ? mapCentre(base) : null;
    const earth = base.kind !== 'generated';
    this.set('boundary', boundaryFeatures(base, centre));
    for (const layer of ['rivers', 'wonders']) {
      this.map.setLayoutProperty(layer, 'visibility', earth ? 'visible' : 'none');
    }
    this.heatRows = [];
    this.heatGrain = 0;
    this.set('heat', collection([]));
    this.chunks = new Set();
    this.setView(ui.view);
    if (centre && base.kind !== 'earth') {
      const fit = 16.4 - Math.log2(base.radiusKm * 2);
      this.map.flyTo({
        center: [centre.lng, centre.lat],
        zoom: Math.max(5, Math.min(10.5, fit)),
        speed: 1.8,
      });
    } else if (!first && room) this.globe();
    this.syncCityTags();
    this.updateView(true);
  }

  showHere(here: { lat: number; lng: number } | null) {
    this.hereMarker?.remove();
    this.hereMarker = null;
    if (!here) return;
    const element = document.createElement('div');
    element.className = 'here-mark';
    element.title = 'You are here';
    this.hereMarker = new maplibregl.Marker({ element }).setLngLat([here.lng, here.lat]).addTo(this.map);
  }

  flyToPoint(lat: number, lng: number, zoom = HOME_ZOOM) {
    this.map.flyTo({ center: [lng, lat], zoom, speed: 1.6 });
  }

  centre() {
    const { lat, lng } = this.map.getCenter().wrap();
    return { lat, lng };
  }

  showPaint(edits: ReadonlyMap<string, string> | null) {
    this.set('paint', paintFeatures(edits ?? new Map()));
  }

  /** Close in, every kind of named place appears, the most notable first where space is short. */
  private nearbyPlaces(): { name: string; lat: number; lng: number; kind: number; population: number }[] {
    const bounds = this.map.getBounds();
    const blocks = new Set<string>();
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        const lat = bounds.getSouth() + ((bounds.getNorth() - bounds.getSouth()) * i) / 4;
        const lng = bounds.getWest() + ((bounds.getEast() - bounds.getWest()) * j) / 4;
        blocks.add(
          latLngToCell(
            Math.max(-85, Math.min(85, lat)),
            ((((lng + 180) % 360) + 360) % 360) - 180,
            BLOCK_RESOLUTION,
          ),
        );
      }
    }
    const found = [...blocks].flatMap((block) => {
      // Names appear as they arrive; the arrival redraws the labels.
      void worldData.placesIn(block);
      return worldData.knownPlaces(block);
    });
    const rank = (p: { kind: number; population: number }) => placeKind(p.kind).weight * 1e8 + p.population;
    return found.filter((p) => bounds.contains([p.lng, p.lat])).sort((a, b) => rank(b) - rank(a));
  }

  /** Names of the places in view. */
  private syncCityTags() {
    const wanted = new Set<string>();
    const zoom = this.map.getZoom();
    if (zoom >= 3.4 && game.room?.map.base.kind !== 'generated') {
      const bounds = this.map.getBounds();
      const floor = zoom >= 9 ? 0 : zoom >= 7.5 ? 80_000 : zoom >= 6 ? 700_000 : 4_000_000;
      const placed: { x: number; y: number }[] = [];
      const close = zoom >= PLACE_LABEL_ZOOM;
      const candidates = close ? this.nearbyPlaces() : worldData.cities.map((c) => ({ ...c, kind: 1 }));
      for (const city of candidates) {
        if (wanted.size >= (close ? PLACE_LABELS : CITY_LABELS)) break;
        if ((!close && city.population < floor) || !bounds.contains([city.lng, city.lat])) continue;
        const spot = this.map.project([city.lng, city.lat]);
        // Larger cities come first, so a crowded label gives way to its bigger neighbour.
        if (placed.some((p) => Math.abs(p.x - spot.x) < 96 && Math.abs(p.y - spot.y) < 22)) continue;
        placed.push(spot);
        const key = `${city.name}:${city.lat}:${city.lng}`;
        wanted.add(key);
        if (this.cityTags.has(key)) continue;
        const element = document.createElement('div');
        element.className = `city-tag ${placeKind(city.kind).group}`;
        element.title = placeKind(city.kind).name;
        element.textContent = city.name;
        this.cityTags.set(
          key,
          new maplibregl.Marker({ element, anchor: 'top', offset: [0, 5] })
            .setLngLat([city.lng, city.lat])
            .addTo(this.map),
        );
      }
    }
    for (const [key, marker] of this.cityTags) {
      if (wanted.has(key)) continue;
      marker.remove();
      this.cityTags.delete(key);
    }
  }

  showCities() {
    this.syncCityTags();
  }

  select(cell: string | null) {
    this.set('selection', cellShape(cell));
    this.showStart(cell);
  }

  /** Outlines the land a capital would claim at the place being considered. */
  previewSettle() {
    this.set('selection', cellShape(ui.settle ?? ui.selected));
    this.showStart(ui.selected);
  }

  /** Before founding, shows the whole starting territory a capital here would claim. */
  private showStart(selected: string | null) {
    const founding = !!selected && !!game.me && !game.me.capital && game.preview(selected)?.ok === true;
    const cell = ui.settle ?? (founding ? selected : null);
    const land = cell
      ? startingLand(this.atlas, cell, game.rules, (c) => game.cells.has(c) && !game.isMine(c))
      : [];
    this.set('start', cellShapes(land));
  }

  /** Redraws territory on the next frame, however many changes arrived. */
  refresh() {
    if (!this.ready || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const data = territoryFeatures(this.atlas);
      for (const layer of OWNER_LAYERS) this.set(layer, data[layer]);
      this.showStart(ui.selected);
      this.syncNameTags();
    });
  }

  showPins(options: LandfallOption[] | null) {
    for (const pin of this.pins) pin.remove();
    this.pins = (options ?? []).map((option, i) => {
      const element = document.createElement('button');
      element.className = 'landfall-pin';
      element.textContent = String(i + 1);
      element.setAttribute('aria-label', `Show suggested starting place ${i + 1}`);
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        this.fly(option.cell, HOME_ZOOM);
        ui.selected = option.cell;
      });
      return new maplibregl.Marker({ element, anchor: 'bottom' })
        .setLngLat([option.lng, option.lat])
        .addTo(this.map);
    });
  }

  private set(source: string, data: FeatureCollection) {
    if (this.ready) (this.map.getSource(source) as GeoJSONSource).setData(data);
  }

  private updateView(force = false) {
    if (!this.ready) return;
    this.lastViewAt = performance.now();
    const zoom = this.map.getZoom();
    ui.zoom = zoom;
    let next: string[] = [];
    if (zoom >= WATCH_ZOOM) {
      const bounds = this.map.getBounds();
      next = visibleChunks(
        {
          west: bounds.getWest(),
          east: bounds.getEast(),
          south: bounds.getSouth(),
          north: bounds.getNorth(),
        },
        this.map.getCenter(),
      );
    }
    if (!force && next.length === this.chunks.size && next.every((c) => this.chunks.has(c))) return;
    this.chunks = new Set(next);
    watch(next);
    game.keepChunks(this.chunks);
    void this.loadGround(next, ++this.viewSerial);
  }

  /** Loads the terrain under the view, which the rules and the place card read. */
  private async loadGround(chunks: string[], serial: number) {
    try {
      const centre = this.map.getCenter().wrap();
      // The overview under the view and the game hexagons themselves.
      const arrived = await worldData.need(chunks, [...chunks, cellAt(centre.lat, centre.lng)]);
      if (arrived && serial === this.viewSerial) this.refresh();
    } catch (error) {
      console.warn('Terrain did not load', error);
      if (serial === this.viewSerial) {
        game.notify('Part of the map did not load. Move the map to try again.', 'bad');
        this.chunks = new Set();
      }
    }
  }

  private click(event: maplibregl.MapMouseEvent) {
    const zoom = this.map.getZoom();
    const { lat, lng } = event.lngLat.wrap();
    const cell = cellAt(lat, lng);
    if (ui.brush) {
      if (zoom < PLAY_ZOOM) this.map.flyTo({ center: event.lngLat, zoom: HOME_ZOOM - 0.6 });
      else {
        // A brush stroke covers a cell and its neighbours.
        for (const target of gridDisk(cell, ui.brush.size)) ui.brush.edits.set(target, ui.brush.terrain);
        ui.brush = { ...ui.brush };
      }
      return;
    }
    if (zoom < PLAY_ZOOM) {
      this.map.flyTo({
        center: event.lngLat,
        zoom: zoom < 3 ? 5 : zoom < 6 ? 8.5 : zoom < 10 ? 11.6 : HOME_ZOOM,
        speed: 1.6,
      });
      return;
    }
    if (game.self && game.isPublic) {
      game.probed(cell);
      send({ type: 'probe', cell });
    }
    if (!this.atlas.get(cell)) {
      ui.selected = null;
    } else if (ui.flaring) {
      flare(cell);
    } else if (ui.selected === cell) {
      // A second tap on the same cell carries out the move.
      act(cell);
    } else {
      ui.selected = cell;
      ui.panel = null;
    }
  }

  private hover(cell: string | null) {
    const shown = cell && this.map.getZoom() >= PLAY_ZOOM && this.atlas.get(cell) ? cell : null;
    if (shown === this.hovered) return;
    this.hovered = shown;
    this.set('hover', cellShape(shown));
    const now = performance.now();
    if (game.self && (!shown || now - this.lastHoverSent > HOVER_SEND_MS)) {
      this.lastHoverSent = now;
      send({ type: 'hover', cell: shown });
    }
  }

  private keydown = (event: KeyboardEvent) => {
    const centre = () => {
      const { lat, lng } = this.map.getCenter().wrap();
      return cellAt(lat, lng);
    };
    if (event.key === 'Enter') {
      const cell = centre();
      if (this.map.getZoom() < PLAY_ZOOM) this.fly(cell, HOME_ZOOM);
      else if (ui.selected === cell) act(cell);
      else ui.selected = this.atlas.get(cell) ? cell : null;
    } else if (event.key === 'f' && ui.selected && game.self) flare(ui.selected);
    else if (event.key === 'h' && game.me?.capital) this.fly(game.me.capital, HOME_ZOOM);
    else if (event.key === 'Escape') {
      ui.selected = null;
      ui.flaring = false;
    } else return;
    event.preventDefault();
  };

  private label(className: string, color: string, text: string): HTMLElement {
    const element = document.createElement('div');
    element.className = className;
    element.style.setProperty('--cloth', color);
    element.textContent = text;
    return element;
  }

  private syncNameTags() {
    const shown = new Set<string>();
    if (this.map.getZoom() >= NAME_TAG_ZOOM) {
      for (const player of game.players.values()) {
        if (!player.capital || !this.chunks.has(chunkOf(player.capital)) || shown.size >= NAME_TAG_LIMIT)
          continue;
        shown.add(player.id);
        const mine = player.id === game.self?.id;
        const shielded = player.shieldUntil > game.now;
        const text = `${player.name}${mine ? ' (you)' : ''}, level ${player.level}${shielded ? ', shielded' : ''}`;
        let marker = this.nameTags.get(player.id);
        if (!marker) {
          const element = document.createElement('button');
          element.className = 'name-tag';
          element.addEventListener('click', (event) => {
            event.stopPropagation();
            openPanel('profile', player.gameId);
          });
          marker = new maplibregl.Marker({ element, anchor: 'top', offset: [0, 24] }).setLngLat(
            lngLatOf(player.capital),
          );
          marker.addTo(this.map);
          this.nameTags.set(player.id, marker);
        }
        marker.setLngLat(lngLatOf(player.capital));
        const element = marker.getElement();
        if (element.textContent !== text) element.textContent = text;
        element.style.setProperty('--cloth', player.color);
      }
    }
    for (const [id, marker] of this.nameTags) {
      if (shown.has(id)) continue;
      marker.remove();
      this.nameTags.delete(id);
    }
  }

  private syncCursors() {
    const shown = new Set<string>();
    if (this.map.getZoom() >= PLAY_ZOOM) {
      for (const list of game.hovers.values()) {
        for (const other of list) {
          if (other.playerId === game.self?.id) continue;
          shown.add(other.playerId);
          let marker = this.cursors.get(other.playerId);
          if (!marker) {
            marker = new maplibregl.Marker({
              element: this.label('cursor-tag', other.color, other.name),
              anchor: 'top-left',
            });
            marker.setLngLat(lngLatOf(other.cell)).addTo(this.map);
            this.cursors.set(other.playerId, marker);
          } else marker.setLngLat(lngLatOf(other.cell));
        }
      }
    }
    for (const [id, marker] of this.cursors) {
      if (shown.has(id)) continue;
      marker.remove();
      this.cursors.delete(id);
    }
  }

  private temporary(
    element: HTMLElement,
    cell: string,
    lifetime: number,
    anchor: maplibregl.PositionAnchor = 'bottom',
  ) {
    const marker = new maplibregl.Marker({ element, anchor }).setLngLat(lngLatOf(cell)).addTo(this.map);
    setTimeout(() => marker.remove(), lifetime);
    return marker;
  }

  private animate(effect: Effect) {
    if (effect.type === 'cell') {
      if (!this.chunks.has(chunkOf(effect.cell))) return;
      this.temporary(this.label('pop-ring', effect.color, ''), effect.cell, 900, 'center');
    } else if (effect.type === 'flare') {
      this.temporary(
        this.label('flare-mark', effect.color, `${effect.name} signals here`),
        effect.cell,
        FLARE_MS,
        'center',
      );
    } else if (effect.type === 'shout') {
      const { shout } = effect;
      if (!shout.cell) return;
      this.bubbles.get(shout.playerId)?.remove();
      const element = this.label(
        'speech',
        shout.color,
        shout.emote ? `${shout.name}: ${shout.text}` : `${shout.name}: ${shout.text}`,
      );
      if (shout.emote) {
        const figure = document.createElement('div');
        figure.className = `emote-art motion-${shout.emote.motion}`;
        // Built only from fixed lists of shapes, never from player text.
        figure.innerHTML = avatarSvg(shout.avatar, { emote: shout.emote, size: 76 });
        element.prepend(figure);
      }
      this.bubbles.set(shout.playerId, this.temporary(element, shout.cell, BUBBLE_MS));
    } else {
      const picture = creature(effect.id);
      if (!picture) return;
      const image = document.createElement('img');
      image.className = 'creature';
      image.src = picture;
      image.alt = '';
      this.temporary(image, effect.cell, 30_000, 'center');
    }
  }
}
