import { type ComponentType, type ReactNode, useCallback, useEffect } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { create } from 'zustand';
import { useLayout } from '../lib/layout';
import { colors, lift, motion, radius, space } from '../theme';
import { Button } from './base';
import { T } from './text';

/**
 * Everything that would be a pop-up elsewhere is a bottom sheet here: it rises from the thumb,
 * can be dragged away, and keeps the page behind it in view. One host at the root draws them.
 */
export interface SheetProps {
  close: () => void;
}
interface Entry {
  id: number;
  title: string;
  Body: ComponentType<SheetProps>;
}
interface Store {
  stack: Entry[];
  present: (title: string, Body: ComponentType<SheetProps>) => number;
  dismiss: (id: number) => void;
}

let counter = 0;
export const useSheets = create<Store>((set) => ({
  stack: [],
  present: (title, Body) => {
    const id = ++counter;
    set((state) => ({ stack: [...state.stack, { id, title, Body }] }));
    return id;
  },
  dismiss: (id) => set((state) => ({ stack: state.stack.filter((entry) => entry.id !== id) })),
}));

/** Open a sheet from anywhere, even outside a component. */
export const presentSheet = (title: string, Body: ComponentType<SheetProps>) =>
  useSheets.getState().present(title, Body);

export function SheetHost() {
  const top = useSheets((s) => s.stack[s.stack.length - 1]);
  useEffect(() => {
    // The hardware back button only exists on Android.
    if (!top || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      useSheets.getState().dismiss(top.id);
      return true;
    });
    return () => sub.remove();
  }, [top]);
  if (!top) return null;
  return <SheetView key={top.id} entry={top} />;
}

function SheetView({ entry }: { entry: Entry }) {
  const { height, insets, column, tablet } = useLayout();
  const reduced = useReducedMotion();
  const offset = useSharedValue(height);
  const fade = useSharedValue(0);
  const dismiss = useSheets((s) => s.dismiss);

  const finish = useCallback(() => dismiss(entry.id), [dismiss, entry.id]);
  const close = useCallback(() => {
    fade.value = withTiming(0, { duration: motion.quick });
    offset.value = withTiming(
      height,
      { duration: reduced ? 0 : motion.base, easing: Easing.in(Easing.cubic) },
      (done) => {
        if (done) scheduleOnRN(finish);
      },
    );
  }, [fade, finish, height, offset, reduced]);

  useEffect(() => {
    fade.value = withTiming(1, { duration: motion.base });
    offset.value = reduced ? 0 : withSpring(0, { damping: 26, stiffness: 260, mass: 0.9 });
  }, [fade, offset, reduced]);

  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((event) => {
      offset.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY > 110 || event.velocityY > 900) scheduleOnRN(close);
      else offset.value = withSpring(0, { damping: 26, stiffness: 260 });
    });

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityViewIsModal>
      <Animated.View style={[{ flex: 1, backgroundColor: colors.scrim }, scrim]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={close}
          style={{ flex: 1 }}
        />
      </Animated.View>
      <KeyboardAvoidingView
        pointerEvents="box-none"
        behavior="padding"
        style={{
          position: 'absolute',
          top: insets.top + space.lg,
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <Animated.View
          style={[
            {
              width: '100%',
              maxWidth: tablet ? column : undefined,
              maxHeight: height * 0.88,
              backgroundColor: colors.panel,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              borderWidth: 1,
              borderBottomWidth: 0,
              borderColor: colors.rim,
              paddingBottom: Math.max(insets.bottom, space.lg),
            },
            { flexShrink: 1 },
            lift,
            sheet,
          ]}
        >
          <GestureDetector gesture={drag}>
            <View accessibilityRole="header" style={{ paddingTop: space.sm, paddingHorizontal: space.lg }}>
              <View
                style={{
                  alignSelf: 'center',
                  width: 40,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: colors.rim,
                  marginBottom: space.md,
                }}
              />
              <T v="title" style={{ paddingBottom: space.md }}>
                {entry.title}
              </T>
            </View>
          </GestureDetector>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.md }}
          >
            <entry.Body close={close} />
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** A yes/no question as a sheet. Resolves true only when the person chooses the main action. */
export function ask(options: {
  title: string;
  body: ReactNode;
  action: string;
  danger?: boolean;
  cancel?: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value: boolean) => {
      if (answered) return;
      answered = true;
      resolve(value);
    };
    const id = presentSheet(options.title, function Ask({ close }) {
      return <AskBody {...options} answer={answer} close={close} />;
    });
    // Dismissing the sheet any other way counts as "no".
    const unsubscribe = useSheets.subscribe((state) => {
      if (!state.stack.some((entry) => entry.id === id)) {
        answer(false);
        unsubscribe();
      }
    });
  });
}

function AskBody({
  body,
  action,
  danger,
  cancel = 'Not now',
  answer,
  close,
}: {
  body: ReactNode;
  action: string;
  danger?: boolean;
  cancel?: string;
  answer: (value: boolean) => void;
  close: () => void;
}) {
  return (
    <>
      <T>{body}</T>
      <Button
        label={action}
        variant={danger ? 'danger' : 'primary'}
        onPress={() => {
          answer(true);
          close();
        }}
      />
      <Button label={cancel} variant="ghost" onPress={close} />
    </>
  );
}
