import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, Easing, withTiming } from 'react-native-reanimated';
import { useLayout } from '../lib/layout';
import { RAIL, TABBAR, colors, fonts, lift, radius } from '../theme';
import { tap } from './base';
import { useTourTarget } from './useTourTarget';

function Mark({ id, style, children }: { id: string; style: object; children: React.ReactNode }) {
  const ref = useTourTarget(id);
  return (
    <View ref={ref} collapsable={false} style={style}>
      {children}
    </View>
  );
}

type Icon = keyof typeof Ionicons.glyphMap;
const ICONS: Record<string, { off: Icon; on: Icon; label: string }> = {
  focus: { off: 'timer-outline', on: 'timer', label: 'Focus' },
  map: { off: 'earth-outline', on: 'earth', label: 'Map' },
  rooms: { off: 'people-outline', on: 'people', label: 'Rooms' },
  chat: { off: 'chatbubbles-outline', on: 'chatbubbles', label: 'Chat' },
  me: { off: 'person-circle-outline', on: 'person-circle', label: 'Me' },
};

/**
 * A rounded bar that floats above the bottom edge instead of sitting on it, so content and
 * the map show around it. A gold pill slides to the tab in use.
 */
export function TabBar({
  state,
  emitter,
  navigateToTab,
  badges,
}: BottomTabBarProps & { badges?: Record<string, number> }) {
  const { insets, width, tablet, rail } = useLayout();
  const barWidth = Math.min(width - TABBAR.side * 2, tablet ? 520 : 600);
  const length = rail ? RAIL.width - 14 : (barWidth - 14) / state.routes.length;
  const slot = rail ? RAIL.width - 14 : length;
  const x = useSharedValue(state.index * (rail ? 72 : slot));
  useEffect(() => {
    x.value = withTiming(state.index * (rail ? 72 : slot), {
      duration: 240,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
    });
  }, [state.index, slot, x, rail]);
  const pill = useAnimatedStyle(() => ({
    transform: rail ? [{ translateY: x.value }] : [{ translateX: x.value }],
  }));

  return (
    <View
      pointerEvents="box-none"
      style={
        rail
          ? { position: 'absolute', left: RAIL.gap, top: 0, bottom: 0, justifyContent: 'center' }
          : {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: Math.max(insets.bottom, TABBAR.gap),
              alignItems: 'center',
            }
      }
    >
      <View
        accessibilityRole="tablist"
        style={[
          {
            width: rail ? RAIL.width : barWidth,
            height: rail ? state.routes.length * 72 + 12 : TABBAR.height,
            borderRadius: rail ? radius.xl : radius.pill,
            backgroundColor: colors.panel,
            borderWidth: 1,
            borderColor: colors.rim,
            padding: 6,
            flexDirection: rail ? 'column' : 'row',
          },
          lift,
        ]}
      >
        <Animated.View
          style={[
            rail
              ? {
                  position: 'absolute',
                  left: 6,
                  top: 6,
                  width: RAIL.width - 14,
                  height: 72,
                  borderRadius: radius.lg,
                  backgroundColor: colors.gold,
                }
              : {
                  position: 'absolute',
                  left: 6,
                  top: 6,
                  bottom: 6,
                  width: slot,
                  borderRadius: radius.pill,
                  backgroundColor: colors.gold,
                },
            pill,
          ]}
        />
        {state.routes.map((route, index) => {
          const on = state.index === index;
          const meta = ICONS[route.name] ?? ICONS.focus;
          const count = badges?.[route.name] ?? 0;
          const ink = on ? colors.deep : colors.mist;
          return (
            <Mark
              key={route.key}
              id={`nav-${route.name}`}
              style={{ flex: rail ? undefined : 1, height: rail ? 72 : undefined }}
            >
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel={count ? `${meta?.label}, ${count} unread` : meta?.label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tap();
                  const event = emitter.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!on && !event.defaultPrevented) navigateToTab(route.key);
                }}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1,
                }}
              >
                <View>
                  <Ionicons name={on ? meta?.on : meta?.off} size={23} color={ink} />
                  {count ? (
                    <View
                      style={{
                        position: 'absolute',
                        top: -4,
                        right: -10,
                        minWidth: 18,
                        height: 18,
                        borderRadius: 9,
                        paddingHorizontal: 4,
                        backgroundColor: colors.danger,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: '#26070a' }}>
                        {count > 99 ? '99+' : count}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: ink }}>{meta?.label}</Text>
              </Pressable>
            </Mark>
          );
        })}
      </View>
    </View>
  );
}
