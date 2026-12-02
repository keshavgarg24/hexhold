import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { create } from 'zustand';
import { useLayout } from '../lib/layout';
import { colors, fonts, lift, radius, space } from '../theme';

interface Toast {
  id: number;
  tone: 'info' | 'good' | 'bad';
  text: string;
}
interface Store {
  current: Toast | null;
  show: (text: string, tone?: Toast['tone']) => void;
  hide: (id: number) => void;
}

let counter = 0;
export const useToast = create<Store>((set) => ({
  current: null,
  show: (text, tone = 'info') => set({ current: { id: ++counter, tone, text } }),
  hide: (id) => set((state) => (state.current?.id === id ? { current: null } : state)),
}));

/** A short message that appears above the tab bar and leaves by itself. Replaces pop-up alerts. */
export const toast = (text: string, tone: Toast['tone'] = 'info') => useToast.getState().show(text, tone);

export function ToastHost() {
  const current = useToast((s) => s.current);
  const hide = useToast((s) => s.hide);
  const { tabClearance } = useLayout();
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => hide(current.id), 3600);
    return () => clearTimeout(timer);
  }, [current, hide]);
  if (!current) return null;
  const tint = current.tone === 'bad' ? colors.danger : current.tone === 'good' ? colors.good : colors.gold;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: tabClearance }}
    >
      <Animated.View
        key={current.id}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(140)}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          {
            backgroundColor: colors.raised,
            borderRadius: radius.md,
            borderLeftWidth: 4,
            borderLeftColor: tint,
            paddingVertical: space.md,
            paddingHorizontal: space.lg,
            alignSelf: 'center',
            maxWidth: 560,
          },
          lift,
        ]}
      >
        <Text style={{ fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.bone }}>
          {current.text}
        </Text>
      </Animated.View>
    </View>
  );
}
