import { Ionicons } from '@expo/vector-icons';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  UserLocation,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeSyntheticEvent } from 'react-native';
import { api } from '../../src/api/client';
import { PUBLIC_ROOM_ID } from '../../src/config';
import { findLandfall } from '../../src/game/actions';
import {
  HOME_ZOOM,
  WATCH_ZOOM,
  cellAtPoint,
  collection,
  grid,
  lngLatOf,
  outline,
  territory,
  visibleChunks,
} from '../../src/game/geo';
import { watch } from '../../src/game/socket';
import { useGame } from '../../src/game/store';
import { useEnergy } from '../../src/game/useEnergy';
import { useLayout } from '../../src/lib/layout';
import { raiseCache, worldStyle } from '../../src/lib/offlineMap';
import { useMapTarget } from '../../src/state/map';
import { TOUCH, colors, lift, radius, space } from '../../src/theme';
import { Button, ListRow, Meter, Row, T, presentSheet, toast } from '../../src/ui';
import type { SheetProps } from '../../src/ui';
import { CellCard } from '../../src/ui/CellCard';
import { useTourTarget } from '../../src/ui/useTourTarget';

const CASTLE_ZOOM = HOME_ZOOM + 1;
/** Free street map of the world from OpenStreetMap data, sharp at every zoom. */
const STREETS = 'https://tiles.openfreemap.org/styles/liberty';

function CastlesSheet({ close }: SheetProps) {
  const castles = useQuery({ queryKey: ['castles'], queryFn: api.castles });
  if (castles.isPending) return <T v="small">Looking for your castles…</T>;
  if (castles.isError) return <T v="small">Could not load your castles. Try again.</T>;
  if (!castles.data.length) return <T v="small">No castle yet. Zoom in and found one on any wild hexagon.</T>;
  return (
    <>
      {castles.data.map((castle) => (
        <ListRow
          key={castle.roomId}
          icon="flag"
          title={castle.roomId === PUBLIC_ROOM_ID ? 'Public world' : castle.roomName}
          detail={`${castle.lands} hexagons held`}
          onPress={() => {
            const [lng, lat] = lngLatOf(castle.cell);
            useMapTarget.getState().flyTo(lat, lng, CASTLE_ZOOM, castle.cell);
            close();
          }}
        />
      ))}
    </>
  );
}

export default function MapTab() {
  const camera = useRef<CameraRef>(null);
  const { insets, tabClearance, tablet } = useLayout();
  const target = useMapTarget((s) => s.target);
  const me = useGame((s) => s.me);
  const landfall = useGame((s) => s.landfall);
  const status = useGame((s) => s.status);
  const online = useGame((s) => s.online);
  const revision = useGame((s) => s.revision);
  const energy = useEnergy();
  const energyMark = useTourTarget('energy');
  const [zoom, setZoom] = useState(1.6);
  const [selected, setSelected] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  // Without a signal the saved relief map is used instead.
  const [offline, setOffline] = useState(false);
  const mapStyle = (offline ? worldStyle : STREETS) as never;
  const lastChunks = useRef('');
  // A flight asked for before the map has loaded is repeated once it has.
  const [ready, setReady] = useState(false);
  const [area, setArea] = useState<{
    bounds: [number, number, number, number];
    lat: number;
    lng: number;
  } | null>(null);
  const board = useMemo(
    () => grid(area?.bounds ?? null, { lat: area?.lat ?? 0, lng: area?.lng ?? 0 }),
    [area],
  );
  // The first time the map knows where home is, it opens there, hexagons and all.
  const wentHome = useRef(false);
  const capital = me?.capital;
  useEffect(() => {
    if (!capital || wentHome.current || target) return;
    wentHome.current = true;
    const [lng, lat] = lngLatOf(capital);
    useMapTarget.getState().flyTo(lat, lng, CASTLE_ZOOM, capital);
  }, [capital, target]);

  useEffect(() => {
    void raiseCache();
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: repeated when the map becomes ready
  useEffect(() => {
    if (target) camera.current?.flyTo({ center: [target.lng, target.lat], zoom: target.zoom, duration: 900 });
  }, [target, ready]);
  const marked = useMemo(() => outline(target?.cell ?? null), [target?.cell]);

  // `revision` changes whenever the world does, which is what redraws the territory.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the maps are read, and revision says when
  const shapes = useMemo(() => territory(me?.id), [revision, me?.id]);
  const selection = useMemo(() => outline(selected), [selected]);
  const suggestions = useMemo(
    () =>
      collection(
        (landfall ?? []).map((option, i) => ({
          type: 'Feature' as const,
          properties: { n: String(i + 1) },
          geometry: { type: 'Point' as const, coordinates: lngLatOf(option.cell) },
        })),
      ),
    [landfall],
  );

  function moved(event: NativeSyntheticEvent<ViewStateChangeEvent>) {
    const view = event.nativeEvent;
    setZoom(view.zoom);
    setArea(
      view.zoom >= WATCH_ZOOM
        ? {
            bounds: view.bounds as [number, number, number, number],
            lat: view.center[1],
            lng: view.center[0],
          }
        : null,
    );
    if (view.zoom < WATCH_ZOOM) {
      if (lastChunks.current) {
        lastChunks.current = '';
        watch([]);
        useGame.getState().keepChunks(new Set());
      }
      return;
    }
    const [west, south, east, north] = view.bounds;
    const chunks = visibleChunks([west, south, east, north], { lat: view.center[1], lng: view.center[0] });
    const key = [...chunks].sort().join(',');
    if (key === lastChunks.current) return;
    lastChunks.current = key;
    watch(chunks);
    useGame.getState().keepChunks(new Set(chunks));
  }

  function pressed(event: NativeSyntheticEvent<{ lngLat: [number, number] }>) {
    const [lng, lat] = event.nativeEvent.lngLat;
    if (zoom < WATCH_ZOOM - 0.4) {
      camera.current?.flyTo({ center: [lng, lat], zoom: Math.min(zoom + 3, HOME_ZOOM), duration: 900 });
      return;
    }
    setSelected(cellAtPoint(lng, lat));
  }

  async function findMe() {
    setLocating(true);
    try {
      const { status: permission } = await Location.requestForegroundPermissionsAsync();
      if (permission !== 'granted') {
        toast(
          'Allow location in your phone’s settings to find yourself. Your position is not sent to our server.',
          'bad',
        );
        return;
      }
      const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      useMapTarget.getState().flyTo(here.coords.latitude, here.coords.longitude, HOME_ZOOM);
    } catch {
      toast('Could not find your position. Try again outside, or search for a place.', 'bad');
    } finally {
      setLocating(false);
    }
  }

  const needsCapital = !!me && !me.capital;
  const playing = zoom >= WATCH_ZOOM;

  return (
    <View style={{ flex: 1, backgroundColor: colors.deep }}>
      <MapLibreMap
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        attribution={false}
        onDidFinishLoadingMap={() => setReady(true)}
        onDidFailLoadingMap={() => setOffline(true)}
        onRegionDidChange={moved}
        onPress={pressed as never}
      >
        <Camera ref={camera} initialViewState={{ center: [18, 22], zoom: 1.6 }} minZoom={0.6} maxZoom={16} />
        <UserLocation />
        <GeoJSONSource id="board" data={board as never}>
          <Layer
            id="board-lines"
            type="line"
            paint={{ 'line-color': '#12324a', 'line-width': 1.4, 'line-opacity': 0.55 }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="realms" data={shapes.realms as never}>
          <Layer
            id="realm-fill"
            type="fill"
            paint={{
              'fill-color': ['get', 'color'],
              'fill-opacity': ['case', ['==', ['get', 'mine'], 1], 0.55, 0.4],
            }}
          />
          <Layer
            id="realm-line"
            type="line"
            paint={{
              'line-color': ['get', 'color'],
              'line-width': ['case', ['==', ['get', 'mine'], 1], 3, 2],
              'line-opacity': 0.95,
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="cutoff" data={shapes.cutOff as never}>
          <Layer
            id="cutoff-dots"
            type="circle"
            paint={{ 'circle-radius': 3, 'circle-color': colors.danger, 'circle-opacity': 0.9 }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="buildings" data={shapes.buildings as never}>
          <Layer
            id="building-dots"
            type="circle"
            paint={{
              'circle-radius': ['case', ['==', ['get', 'kind'], 'capital'], 9, 5],
              'circle-color': ['get', 'color'],
              'circle-stroke-color': '#10283b',
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="selection" data={selection as never}>
          <Layer id="selection-line" type="line" paint={{ 'line-color': '#10283b', 'line-width': 4 }} />
        </GeoJSONSource>
        <GeoJSONSource id="marked" data={marked as never}>
          <Layer id="marked-fill" type="fill" paint={{ 'fill-color': colors.gold, 'fill-opacity': 0.5 }} />
          <Layer id="marked-line" type="line" paint={{ 'line-color': '#7a4a00', 'line-width': 4 }} />
        </GeoJSONSource>
        <GeoJSONSource id="suggestions" data={suggestions as never}>
          <Layer
            id="suggestion-dots"
            type="circle"
            paint={{
              'circle-radius': 13,
              'circle-color': colors.gold,
              'circle-stroke-color': '#10283b',
              'circle-stroke-width': 3,
            }}
          />
          <Layer
            id="suggestion-numbers"
            type="symbol"
            layout={{ 'text-field': ['get', 'n'], 'text-size': 14, 'text-font': ['Noto Sans Bold'] }}
            paint={{ 'text-color': '#10283b' }}
          />
        </GeoJSONSource>
      </MapLibreMap>

      <View pointerEvents="box-none" style={[styles.top, { paddingTop: insets.top + space.sm }]}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search any place"
          onPress={() => router.push('/search')}
          style={[styles.search, tablet && { maxWidth: 480 }, lift]}
        >
          <Ionicons name="search" size={20} color={colors.mist} />
          <T v="small" style={{ flex: 1, fontSize: 15 }}>
            Search any place
          </T>
          <View
            style={[
              styles.dot,
              {
                backgroundColor:
                  status === 'online' ? colors.good : status === 'connecting' ? colors.gold : colors.danger,
              },
            ]}
          />
          {online ? <T v="small">{online} online</T> : null}
        </Pressable>
        {energy ? (
          <View
            ref={energyMark}
            collapsable={false}
            style={[styles.energy, tablet && { maxWidth: 480 }, lift]}
          >
            <Row style={{ justifyContent: 'space-between' }}>
              <Row style={{ gap: 6 }}>
                <Ionicons name="flash" size={16} color={colors.gold} />
                <T v="heading">
                  {energy.value} / {energy.max}
                </T>
              </Row>
              <T v="small">{energy.supplies} supplies</T>
            </Row>
            <Meter value={energy.value + energy.progress} max={energy.max} />
          </View>
        ) : null}
      </View>

      {needsCapital && !selected ? (
        <View style={[styles.landfall, { bottom: tabClearance + space.sm }, lift]}>
          <T v="heading">Choose where to start</T>
          <T v="small">
            Search a town, press the target to start where you are, or let Landfall suggest places.
          </T>
          <Row>
            <Button
              label={landfall ? 'Suggest others' : 'Find me a place'}
              icon="compass"
              onPress={findLandfall}
              style={{ flex: 1 }}
            />
          </Row>
          {landfall ? (
            <View style={{ gap: 6 }}>
              {landfall.length === 0 ? (
                <T v="small">No suggestion this time. Pick any wild hexagon.</T>
              ) : null}
              {landfall.map((option, i) => (
                <Pressable
                  key={option.cell}
                  accessibilityRole="button"
                  onPress={() => {
                    useMapTarget.getState().flyTo(option.lat, option.lng, HOME_ZOOM);
                    setSelected(option.cell);
                  }}
                  style={styles.option}
                >
                  <View style={styles.number}>
                    <T v="label" style={{ color: colors.deep }}>
                      {i + 1}
                    </T>
                  </View>
                  <T v="small" style={{ flex: 1, color: colors.bone }} numberOfLines={2}>
                    {option.reasons.join('. ') || 'A fair place to begin'}
                  </T>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {selected ? (
        <CellCard cell={selected} bottom={tabClearance + space.sm} onClose={() => setSelected(null)} />
      ) : null}

      <View
        style={[styles.tools, { bottom: (selected || needsCapital ? 260 : 0) + tabClearance + space.sm }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find me on the map"
          accessibilityState={{ busy: locating }}
          onPress={() => void findMe()}
          style={[styles.tool, lift]}
        >
          <Ionicons name={locating ? 'hourglass' : 'locate'} size={24} color={colors.bone} />
        </Pressable>
        {me ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="My castles"
            onPress={() => presentSheet('My castles', CastlesSheet)}
            style={[styles.tool, lift]}
          >
            <Ionicons name="flag" size={22} color={colors.gold} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out to the whole world"
          onPress={() => useMapTarget.getState().flyTo(22, 18, 1.6)}
          style={[styles.tool, lift]}
        >
          <Ionicons name="earth" size={24} color={colors.bone} />
        </Pressable>
      </View>

      {!playing && me ? (
        <View pointerEvents="none" style={[styles.hint, { bottom: tabClearance + space.sm }]}>
          <T v="small" style={{ color: colors.bone }}>
            Tap the map to zoom in until the hexagons appear
          </T>
        </View>
      ) : null}
      <T v="small" style={[styles.credit, { bottom: tabClearance - space.lg }]}>
        © OpenStreetMap contributors, OpenFreeMap
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    gap: space.sm,
  },
  search: {
    width: '100%',
    minHeight: TOUCH + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    backgroundColor: colors.panel,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.rim,
  },
  energy: {
    width: '100%',
    backgroundColor: colors.panel,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.rim,
    padding: space.md,
    gap: space.sm,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  tools: { position: 'absolute', right: space.lg, gap: space.sm },
  tool: {
    width: TOUCH + 4,
    height: TOUCH + 4,
    borderRadius: radius.pill,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.rim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  landfall: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignSelf: 'center',
    maxWidth: 520,
    backgroundColor: colors.panel,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.rim,
    padding: space.lg,
    gap: space.md,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.raised,
    borderRadius: radius.md,
    padding: space.md,
  },
  number: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    position: 'absolute',
    left: space.lg,
    right: 80,
    backgroundColor: colors.scrim,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: space.md,
  },
  credit: { position: 'absolute', left: space.lg, right: 80, fontSize: 10, color: colors.mist },
});
