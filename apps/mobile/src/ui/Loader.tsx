import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { colors, space } from '../theme';
import { T } from './text';

const HEX = 'M32 4 56 18v28L32 60 8 46V18z';

/**
 * The app's one loader: a hexagon whose gold edge travels round it. Still, with a faint ring, when
 * motion is reduced.
 */
export function Loader({ size = 44, label }: { size?: number; label?: string }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    turn.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.linear }), -1);
  }, [turn, reduced]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
      style={{ alignItems: 'center', gap: space.md }}
    >
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox="0 0 64 64" style={{ position: 'absolute' }}>
          <Path d={HEX} fill="none" stroke={colors.raised} strokeWidth={5} strokeLinejoin="round" />
        </Svg>
        <Animated.View style={[{ width: size, height: size, position: 'absolute' }, spin]}>
          <Svg width={size} height={size} viewBox="0 0 64 64">
            <Path
              d={HEX}
              fill="none"
              stroke={colors.gold}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="38 170"
            />
          </Svg>
        </Animated.View>
      </View>
      {label ? <T v="small">{label}</T> : null}
    </View>
  );
}

/** A page-sized loader, for the moments when a whole screen has nothing yet. */
export function PageLoader({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 240 }}>
      <Loader size={52} label={label} />
    </View>
  );
}
