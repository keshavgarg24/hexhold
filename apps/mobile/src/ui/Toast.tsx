import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeOutUp,
  SlideInUp,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';
import { useLayout } from '../lib/layout';
import { colors, fonts, lift, radius, space } from '../theme';

type Tone = 'info' | 'good' | 'bad';
interface Toast {
  id: number;
  tone: Tone;
  text: string;
  title?: string;
  onPress?: () => void;
}
interface Store {
  current: Toast | null;
  show: (toast: Omit<Toast, 'id'>) => void;
  hide: (id: number) => void;
}

let counter = 0;
export const useToast = create<Store>((set) => ({
  current: null,
  show: (toast) => set({ current: { id: ++counter, ...toast } }),
  hide: (id) => set((state) => (state.current?.id === id ? { current: null } : state)),
}));

/** A short banner that drops from the top, can be swiped away, and may take you somewhere when tapped. */
export const toast = (
  text: string,
  tone: Tone = 'info',
  extra: { title?: string; onPress?: () => void } = {},
) => useToast.getState().show({ text, tone, ...extra });

const LOOK: Record<Tone, { icon: keyof typeof Ionicons.glyphMap; tint: string; wash: string }> = {
  info: { icon: 'information-circle', tint: colors.gold, wash: '#3a3220' },
  good: { icon: 'checkmark-circle', tint: colors.good, wash: '#1d3a2a' },
  bad: { icon: 'alert-circle', tint: colors.danger, wash: '#3d2220' },
};

export function ToastHost() {
  const current = useToast((s) => s.current);
  const hide = useToast((s) => s.hide);
  const { insets } = useLayout();
  const drag = useSharedValue(0);

  useEffect(() => {
    if (!current) return;
    drag.value = 0;
    const timer = setTimeout(() => hide(current.id), current.tone === 'bad' ? 5200 : 3600);
    return () => clearTimeout(timer);
  }, [current, hide, drag]);

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      drag.value = Math.min(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY < -24 && current) {
        drag.value = withTiming(-160, { duration: 140 });
        scheduleOnRN(hide, current.id);
      } else drag.value = withTiming(0);
    });
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));

  if (!current) return null;
  const look = LOOK[current.tone];
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: insets.top + space.sm,
        left: space.lg,
        right: space.lg,
        alignItems: 'center',
      }}
    >
      <GestureDetector gesture={pan}>
        <Animated.View
          key={current.id}
          entering={SlideInUp.duration(220)}
          exiting={FadeOutUp.duration(160)}
          style={[{ width: '100%', maxWidth: 520 }, move]}
        >
          <Pressable
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            onPress={() => {
              current.onPress?.();
              hide(current.id);
            }}
            style={[
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                backgroundColor: colors.panel,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.rim,
                paddingVertical: space.md,
                paddingHorizontal: space.md,
              },
              lift,
            ]}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: look.wash,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={look.icon} size={22} color={look.tint} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              {current.title ? (
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.bone }}>
                  {current.title}
                </Text>
              ) : null}
              <Text
                style={{
                  fontFamily: current.title ? fonts.body : fonts.semibold,
                  fontSize: 14,
                  lineHeight: 19,
                  color: current.title ? colors.mist : colors.bone,
                }}
              >
                {current.text}
              </Text>
            </View>
            {current.onPress ? <Ionicons name="chevron-forward" size={16} color={colors.rim} /> : null}
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
