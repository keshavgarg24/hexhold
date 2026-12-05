import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { rememberedStreak, streakScene } from '../lib/streak';
import { colors } from '../theme';
import { Loader } from './Loader';
import { Logo } from './Logo';
import { Pip } from './Pip';
import { T } from './text';

/**
 * Shown the moment the system splash lets go, while fonts and the saved sign-in load.
 * It starts exactly where the system splash ends (the crest, centred) so there is no jump.
 */
export function Splash() {
  const [scene, setScene] = useState<ReturnType<typeof streakScene> | null>(null);
  useEffect(() => {
    void rememberedStreak().then((s) => setScene(streakScene(s.streak, s.doneToday, new Date())));
  }, []);
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);
  const words = useSharedValue(0);
  useEffect(() => {
    if (reduced) {
      lift.value = 1;
      words.value = 1;
      return;
    }
    lift.value = withSequence(
      withTiming(1.06, { duration: 380, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 220 }),
    );
    words.value = withDelay(220, withTiming(1, { duration: 380 }));
  }, [lift, words, reduced]);
  const mark = useAnimatedStyle(() => ({ transform: [{ scale: lift.value || 1 }] }));
  const text = useAnimatedStyle(() => ({
    opacity: words.value,
    transform: [{ translateY: (1 - words.value) * 8 }],
  }));
  return (
    <Animated.View
      exiting={FadeOut.duration(260)}
      style={{
        flex: 1,
        backgroundColor: scene?.background ?? colors.deep,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 20,
      }}
    >
      <Animated.View style={mark}>
        {scene ? <Pip mood={scene.mood} size={128} /> : <Logo size={112} />}
      </Animated.View>
      <Animated.View style={[{ alignItems: 'center', gap: 4 }, text]}>
        <T v="display" style={{ color: scene?.ink ?? colors.bone }}>
          {scene?.title ?? 'holdyour.'}
        </T>
        <T v="small" style={{ color: scene?.ink ?? colors.mist, textAlign: 'center', paddingHorizontal: 32 }}>
          {scene?.line ?? 'Focus together. Hold the map.'}
        </T>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 72 }}>
        <Loader size={34} />
      </View>
    </Animated.View>
  );
}
