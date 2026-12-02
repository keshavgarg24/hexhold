import { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useLayout } from '../lib/layout';
import { useSession } from '../state/session';
import { type Box, STEPS, useTour } from '../state/tour';
import { colors, lift, radius, space } from '../theme';
import { Pip } from './Pip';
import { Button } from './base';
import { T } from './text';

const PAD = 8;

/** Starts the tour by itself the first time someone gets into the app, until they finish or skip it. */
function useAutoStart() {
  const me = useSession((s) => s.me);
  const pending = useSession((s) => s.pending);
  const started = useRef(false);
  useEffect(() => {
    if (me && !me.tourDone && !pending && !started.current) {
      started.current = true;
      // The tabs need a moment to appear before anything can be lit up.
      setTimeout(() => useTour.getState().start(), 700);
    }
  }, [me, pending]);
}

/**
 * Pip walks the new explorer through the app: dims everything but the control being explained,
 * moves to the right screen for each step, and never traps anyone: Skip is always there.
 */
export function TourHost() {
  useAutoStart();
  const { active, index, targets, next, back, finish } = useTour();
  const { width, height, insets } = useLayout();
  const step = STEPS[index];
  const [box, setBox] = useState<Box | null>(null);
  const [cardHeight, setCardHeight] = useState(220);

  const targetRef = step?.target ? targets[step.target] : undefined;
  // Measured after the screen has had time to settle, and again if the window changes shape.
  useEffect(() => {
    setBox(null);
    void `${width}x${height}`;
    if (!active || !targetRef?.current) return;
    const timer = setTimeout(() => {
      targetRef.current?.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) setBox({ x: x - PAD, y: y - PAD, w: w + PAD * 2, h: h + PAD * 2 });
      });
    }, 420);
    return () => clearTimeout(timer);
  }, [active, targetRef, width, height]);

  if (!active || !step) return null;
  const last = index === STEPS.length - 1;
  const above = box ? box.y - cardHeight - 14 >= insets.top + 8 : false;
  const top = box
    ? above
      ? box.y - cardHeight - 14
      : Math.min(box.y + box.h + 14, height - cardHeight - insets.bottom - 8)
    : Math.max(insets.top + 24, (height - cardHeight) / 2.4);
  const measure = (event: LayoutChangeEvent) => setCardHeight(event.nativeEvent.layout.height);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityViewIsModal>
      {box ? (
        <>
          <Pressable
            accessibilityLabel="Tour backdrop"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: Math.max(0, box.y),
              backgroundColor: colors.scrim,
            }}
          />
          <Pressable
            accessibilityLabel="Tour backdrop"
            style={{
              position: 'absolute',
              top: box.y + box.h,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: colors.scrim,
            }}
          />
          <Pressable
            accessibilityLabel="Tour backdrop"
            style={{
              position: 'absolute',
              top: box.y,
              left: 0,
              width: Math.max(0, box.x),
              height: box.h,
              backgroundColor: colors.scrim,
            }}
          />
          <Pressable
            accessibilityLabel="Tour backdrop"
            style={{
              position: 'absolute',
              top: box.y,
              left: box.x + box.w,
              right: 0,
              height: box.h,
              backgroundColor: colors.scrim,
            }}
          />
          <Animated.View
            entering={FadeIn.duration(200)}
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: box.y,
              left: box.x,
              width: box.w,
              height: box.h,
              borderRadius: radius.lg,
              borderWidth: 2,
              borderColor: colors.gold,
            }}
          />
        </>
      ) : (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: colors.scrim,
          }}
        />
      )}
      <Animated.View
        key={step.id}
        entering={FadeInDown.duration(240)}
        onLayout={measure}
        style={[
          {
            position: 'absolute',
            top,
            left: space.lg,
            right: space.lg,
            alignSelf: 'center',
            maxWidth: 440,
            backgroundColor: colors.panel,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: colors.rim,
            padding: space.lg,
            gap: space.md,
          },
          lift,
        ]}
      >
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <Pip mood={step.mood} size={72} />
          <View style={{ flex: 1, gap: 4 }}>
            <T v="title">{step.title}</T>
            <T v="small" style={{ color: colors.bone }}>
              {step.body}
            </T>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 5 }}>
            {STEPS.map((s, i) => (
              <View
                key={s.id}
                style={{
                  width: i === index ? 18 : 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: i === index ? colors.gold : colors.rim,
                }}
              />
            ))}
          </View>
          {!last ? <Button label="Skip" variant="ghost" onPress={finish} style={{ minHeight: 40 }} /> : null}
          {index > 0 ? (
            <Button label="Back" variant="secondary" onPress={back} style={{ minHeight: 40 }} />
          ) : null}
          <Button
            label={last ? 'Start exploring' : index === 0 ? 'Lead the way' : 'Next'}
            onPress={next}
            style={{ minHeight: 40 }}
          />
        </View>
      </Animated.View>
    </View>
  );
}
