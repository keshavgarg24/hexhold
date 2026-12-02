import { useEffect } from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

export type Mood = 'wave' | 'point' | 'think' | 'cheer' | 'focus' | 'hello';

/** Pip, the owl who keeps the hold. The same drawing as the website's guide, with the same moods. */
export function Pip({ mood = 'hello', size = 120 }: { mood?: Mood; size?: number }) {
  const reduced = useReducedMotion();
  const breathe = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    breathe.value = withRepeat(
      withSequence(withTiming(1, { duration: 1600 }), withTiming(0, { duration: 1600 })),
      -1,
    );
  }, [breathe, reduced]);
  const body = useAnimatedStyle(() => ({
    transform: [{ translateY: -3 * breathe.value }, { scale: 1 + 0.012 * breathe.value }],
  }));

  const eyeX = mood === 'think' ? [49, 77] : mood === 'point' ? [50, 78] : [47, 73];
  const eyeY = mood === 'think' ? 48 : 53;
  const glint = mood === 'think' ? [52, 80] : mood === 'point' ? [53, 81] : [50, 76];
  const glintY = mood === 'think' ? 45 : 50;

  return (
    <Animated.View
      style={[{ width: size, height: size * 1.03 }, body]}
      accessibilityRole="image"
      accessibilityLabel="Pip the owl"
    >
      <Svg width={size} height={size * 1.03} viewBox="0 0 120 124">
        <Ellipse cx="60" cy="116" rx="34" ry="5" fill="#000" opacity="0.22" />
        <Path
          d="M45 108q-2 7-7 8m7-8q1 6 0 9m0-9q4 5 7 7M75 108q2 7 7 8m-7-8q-1 6 0 9m0-9q-4 5-7 7"
          stroke="#f5a623"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
        {mood === 'cheer' ? (
          <Path d="M31 62Q6 50 9 24q9 12 18 11 0 8 10 13z" fill="#7a5233" />
        ) : (
          <Path d="M31 56Q12 68 17 96q10-8 18-8z" fill="#7a5233" />
        )}
        {mood === 'wave' || mood === 'cheer' || mood === 'hello' ? (
          <Path d="M89 62q25-12 22-38-9 12-18 11 0 8-10 13z" fill="#7a5233" />
        ) : mood === 'point' ? (
          <Path d="M87 58q22 2 31 14-13-1-16 3-6-4-13-1z" fill="#7a5233" />
        ) : mood === 'think' ? (
          <Path d="M89 62q12 22-14 28 6-12-1-22z" fill="#7a5233" />
        ) : (
          <Path d="M89 56q19 12 14 40-10-8-18-8z" fill="#7a5233" />
        )}
        <Path d="M60 24c26 0 34 22 34 46 0 26-14 40-34 40S26 96 26 70c0-24 8-46 34-46z" fill="#96673f" />
        <Path d="M60 62c16 0 22 11 22 24 0 14-9 22-22 22s-22-8-22-22c0-13 6-24 22-24z" fill="#f3e3bf" />
        <Path
          d="m49 76 5 5 6-5 6 5 5-5M45 89l5 5 5-5 5 5 5-5 5 5 5-5"
          fill="none"
          stroke="#c9a56b"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path d="M34 42 28 17l22 14zM86 42l6-25-22 14z" fill="#96673f" />
        <Circle cx="46" cy="52" r="16" fill="#f8f1dc" />
        <Circle cx="74" cy="52" r="16" fill="#f8f1dc" />
        {mood === 'cheer' ? (
          <Path
            d="M38 54q8-11 16 0M66 54q8-11 16 0"
            fill="none"
            stroke="#231a12"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
        ) : mood === 'focus' ? (
          <Path d="M38 54h16M66 54h16" stroke="#231a12" strokeWidth="3.6" strokeLinecap="round" />
        ) : (
          <G>
            <Circle cx={eyeX[0]} cy={eyeY} r="8" fill="#231a12" />
            <Circle cx={eyeX[1]} cy={eyeY} r="8" fill="#231a12" />
            <Circle cx={glint[0]} cy={glintY} r="2.6" fill="#fff" />
            <Circle cx={glint[1]} cy={glintY} r="2.6" fill="#fff" />
          </G>
        )}
        <Path d="m60 60-6 5 6 9 6-9z" fill="#f5a623" />
        <Path
          d="M60 6 76 15v12H44V15z"
          fill="#1d6280"
          stroke="#f5b841"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <Path d="m60 12 5 3v6l-5 3-5-3v-6z" fill="#f5b841" />
        <Path d="M36 74q24 14 48 0l2 7q-26 16-52 0z" fill="#e5383b" />
        <Path d="m74 82 9 20-9-2-5-15z" fill="#b9262a" />
        {mood === 'focus' ? (
          <G>
            <Path d="M44 96q16-9 32 0v14q-16-9-32 0z" fill="#fbf5e3" stroke="#1d6280" strokeWidth="2" />
            <Path d="M60 91v14" stroke="#1d6280" strokeWidth="1.6" />
          </G>
        ) : null}
      </Svg>
    </Animated.View>
  );
}
