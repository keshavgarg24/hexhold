import { Ionicons } from '@expo/vector-icons';
import { Camera, type CameraRef, Map as MapLibreMap } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WORLD_URL } from '../../src/config';
import { useMapTarget } from '../../src/state/map';
import { TOUCH, colors, radius, space } from '../../src/theme';
import { Notice, T } from '../../src/ui';

/** The painted relief, then rivers. The same pre-built tiles the website uses, so nothing new is made or hosted. */
const style = {
  version: 8 as const,
  sources: {
    relief: {
      type: 'raster' as const,
      tiles: [`${WORLD_URL}/tiles/{z}/{x}/{y}.webp`],
      tileSize: 256,
      maxzoom: 6,
    },
    rivers: { type: 'geojson' as const, data: `${WORLD_URL}/rivers.geojson` },
  },
  layers: [
    { id: 'sea', type: 'background' as const, paint: { 'background-color': '#0b2234' } },
    { id: 'relief', type: 'raster' as const, source: 'relief' },
    {
      id: 'rivers',
      type: 'line' as const,
      source: 'rivers',
      minzoom: 5,
      paint: { 'line-color': '#41a0dc', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 10, 2] },
    },
  ],
};

export default function MapTab() {
  const camera = useRef<CameraRef>(null);
  const target = useMapTarget((s) => s.target);
  const [problem, setProblem] = useState('');
  const mapStyle = useMemo(() => style as never, []);

  useEffect(() => {
    if (target)
      camera.current?.flyTo({ center: [target.lng, target.lat], zoom: target.zoom, duration: 1800 });
  }, [target]);

  async function findMe() {
    setProblem('');
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted')
      return setProblem('Allow location in Settings to find yourself. It never leaves your phone.');
    const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    useMapTarget.getState().flyTo(here.coords.latitude, here.coords.longitude, 11);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.deep }}>
      <MapLibreMap style={StyleSheet.absoluteFill} mapStyle={mapStyle} attribution={false}>
        <Camera ref={camera} initialViewState={{ center: [18, 22], zoom: 1.6 }} minZoom={0.6} maxZoom={14} />
      </MapLibreMap>
      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.overlay}>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search any place"
          onPress={() => router.push('/search')}
          style={styles.search}
        >
          <Ionicons name="search" size={20} color={colors.mist} />
          <T v="small" style={{ flex: 1 }}>
            Search any place
          </T>
        </Pressable>
        {problem ? <Notice tone="bad">{problem}</Notice> : null}
      </SafeAreaView>
      <View style={styles.tools}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find me on the map"
          onPress={findMe}
          style={styles.tool}
        >
          <Ionicons name="locate" size={24} color={colors.bone} />
        </Pressable>
      </View>
      <T v="small" style={styles.credit}>
        Land cover Copernicus, names GeoNames (CC BY 4.0), Natural Earth, Mapzen
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, padding: space.lg, gap: space.sm },
  search: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    backgroundColor: colors.panel,
    borderRadius: radius.md,
  },
  tools: { position: 'absolute', right: space.lg, bottom: space.xl },
  tool: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: radius.md,
    backgroundColor: colors.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  credit: {
    position: 'absolute',
    left: space.lg,
    bottom: space.sm,
    right: 80,
    fontSize: 10,
    color: colors.mist,
  },
});
