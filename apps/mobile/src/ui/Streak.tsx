// The streak, front and centre: a flame that grows with it, and a greeting that changes with the
// streak, the time of day and every few hours.
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { rememberStreak, streakScene } from '../lib/streak';
import { radius, space } from '../theme';
import { Pip } from './Pip';
import { T } from './text';

export function StreakCard({ streak, doneToday }: { streak: number; doneToday: boolean }) {
  const scene = streakScene(streak, doneToday, new Date());
  useEffect(() => {
    rememberStreak(streak, doneToday);
  }, [streak, doneToday]);
  const reduced = useReducedMotion();
  const breathe = useSharedValue(1);
  useEffect(() => {
    if (!reduced) breathe.value = withRepeat(withTiming(1.12, { duration: 900 }), -1, true);
  }, [breathe, reduced]);
  const flame = useAnimatedStyle(() => ({ transform: [{ scale: breathe.value }] }));
  return (
    <View
      accessible
      accessibilityLabel={`${streak} day streak. ${scene.title}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.xl,
        backgroundColor: scene.background,
      }}
    >
      <View style={{ alignItems: 'center', width: 72 }}>
        <Animated.View style={flame}>
          <Ionicons name="flame" size={scene.flame} color={scene.ink} />
        </Animated.View>
        <T v="display" style={{ color: scene.ink }}>
          {streak}
        </T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="heading" style={{ color: scene.ink }}>
          {scene.title}
        </T>
        <T v="small" style={{ color: scene.ink }}>
          {scene.line}
        </T>
      </View>
      <Pip mood={scene.mood} size={64} />
    </View>
  );
}
