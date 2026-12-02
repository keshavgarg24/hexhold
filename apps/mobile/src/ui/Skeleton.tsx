import { useEffect } from 'react';
import { type DimensionValue, type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { colors, radius, space } from '../theme';

/** A grey block that gently breathes while real content is on its way. Still when motion is reduced. */
export function Bone({
  width = '100%',
  height = 16,
  round = radius.sm,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  round?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const pulse = useSharedValue(0.55);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    pulse.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, reduced]);
  const look = useAnimatedStyle(() => ({ opacity: pulse.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: round, backgroundColor: colors.raised }, look, style]}
    />
  );
}

/** Stand-ins shaped like the rows and cards they will become, so nothing jumps when data arrives. */
export function ListSkeleton({ rows = 5, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={{ gap: space.lg }}>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders never reorder
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {avatar ? <Bone width={44} height={44} round={22} /> : null}
          <View style={{ flex: 1, gap: space.sm }}>
            <Bone width="55%" height={14} />
            <Bone width="85%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <View
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      style={{ backgroundColor: colors.panel, borderRadius: radius.lg, padding: space.lg, gap: space.md }}
    >
      <Bone width="40%" height={20} />
      {Array.from({ length: lines }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders never reorder
        <Bone key={i} width={i === lines - 1 ? '70%' : '100%'} height={12} />
      ))}
    </View>
  );
}
