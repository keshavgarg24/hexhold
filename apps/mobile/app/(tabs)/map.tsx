import { Ionicons } from '@expo/vector-icons';
import { Camera, type CameraRef, Map as MapLibreMap } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLayout } from '../../src/lib/layout';
import { raiseCache, worldStyle } from '../../src/lib/offlineMap';
import { useMapTarget } from '../../src/state/map';
import { TOUCH, colors, lift, radius, space } from '../../src/theme';
import { T, toast } from '../../src/ui';

export default function MapTab() {
  const camera = useRef<CameraRef>(null);
  const { insets, tabClearance, tablet } = useLayout();
  const target = useMapTarget((s) => s.target);
  const [locating, setLocating] = useState(false);
  const mapStyle = useMemo(() => worldStyle as never, []);

  useEffect(() => {
    void raiseCache();
  }, []);
  useEffect(() => {
    if (target)
      camera.current?.flyTo({ center: [target.lng, target.lat], zoom: target.zoom, duration: 1400 });
  }, [target]);

  async function findMe() {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        toast('Allow location in your phone’s settings to find yourself. It never leaves your phone.', 'bad');
        return;
      }
      const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      useMapTarget.getState().flyTo(here.coords.latitude, here.coords.longitude, 11);
    } catch {
      toast('Could not find your position. Try again outside, or search for a place.', 'bad');
    } finally {
      setLocating(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.deep }}>
      <MapLibreMap style={StyleSheet.absoluteFill} mapStyle={mapStyle} attribution={false}>
        <Camera ref={camera} initialViewState={{ center: [18, 22], zoom: 1.6 }} minZoom={0.6} maxZoom={14} />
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
        </Pressable>
      </View>

      <View style={[styles.tools, { bottom: tabClearance + space.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find me on the map"
          accessibilityState={{ busy: locating }}
          onPress={() => void findMe()}
          style={[styles.tool, lift]}
        >
          <Ionicons name={locating ? 'hourglass' : 'locate'} size={24} color={colors.bone} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out to the whole world"
          onPress={() => useMapTarget.getState().flyTo(22, 18, 1.6)}
          style={[styles.tool, lift]}
        >
          <Ionicons name="earth" size={24} color={colors.bone} />
        </Pressable>
      </View>

      <T v="small" style={[styles.credit, { bottom: tabClearance - space.lg }]}>
        Land cover Copernicus, names GeoNames (CC BY 4.0), Natural Earth, Mapzen
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.lg, alignItems: 'center' },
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
  credit: { position: 'absolute', left: space.lg, right: 80, fontSize: 10, color: colors.mist },
});
