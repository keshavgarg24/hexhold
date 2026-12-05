import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type PressableProps,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useLayout } from '../lib/layout';
import { TOUCH, colors, fonts, radius, space } from '../theme';
import { type Mood, Pip } from './Pip';
import { T } from './text';

export { T } from './text';

type Icon = keyof typeof Ionicons.glyphMap;

/** A light tap, only where the phone can give one. */
export const tap = () => {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
};

/**
 * A screen draws edge to edge: its background runs under the status bar and the home bar,
 * and its content is kept clear of them. `tabs` leaves room for the floating tab bar.
 */
export function Screen({
  children,
  scroll = true,
  tabs = false,
  footer,
  padded = true,
  onRefresh,
  refreshing = false,
  header,
}: {
  children: ReactNode;
  scroll?: boolean;
  tabs?: boolean;
  footer?: ReactNode;
  padded?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  header?: ReactNode;
}) {
  const { insets, tabClearance, column, tablet, railInset } = useLayout();
  const bottom = footer ? space.lg : tabs ? tabClearance : Math.max(insets.bottom, space.lg);
  const frame: ViewStyle = {
    width: '100%',
    maxWidth: tablet ? column : undefined,
    alignSelf: 'center',
  };
  const inner: ViewStyle = padded
    ? { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: bottom, gap: space.lg }
    : { paddingBottom: bottom };
  return (
    // Content shrinks above the keyboard, so the field being typed in is never hidden behind it.
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.screen, { paddingTop: insets.top, paddingLeft: tabs ? railInset : 0 }]}
    >
      {header}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.grow, frame, inner]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.gold}
                colors={[colors.gold]}
                progressBackgroundColor={colors.panel}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.grow, frame, inner]}>{children}</View>
      )}
      {footer ? (
        <View style={[styles.footer, frame, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** The bar at the top of a pushed screen: a back button, a title, and room for one action. */
export function Header({
  title,
  action,
  back = true,
}: { title: string; action?: ReactNode; back?: boolean }) {
  return (
    <View style={styles.header}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.iconButton}
        >
          <Ionicons name="chevron-back" size={24} color={colors.bone} />
        </Pressable>
      ) : null}
      <T v="heading" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </T>
      {action}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tint = colors.bone,
}: { icon: Icon; label: string; onPress: () => void; tint?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.raised }]}
    >
      <Ionicons name={icon} size={22} color={tint} />
    </Pressable>
  );
}

/** Presses sink a little and spring back, which makes every control feel physical. */
export function Press({
  children,
  style,
  onPress,
  disabled,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & { children: ReactNode; style?: ViewStyle }) {
  const scale = useSharedValue(1);
  const look = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={look}>
      <Pressable
        disabled={disabled}
        onPressIn={() => {
          scale.value = withSpring(0.97, { damping: 20, stiffness: 400 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 20, stiffness: 400 });
        }}
        onPress={(event) => {
          tap();
          onPress?.(event);
        }}
        style={style}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** Two columns on a tablet, one stacked column on a phone. Each side scrolls with the page. */
export function Columns({ left, right }: { left: ReactNode; right: ReactNode }) {
  const { rail } = useLayout();
  if (!rail) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: space.lg }}>{left}</View>
      <View style={{ flex: 1, gap: space.lg }}>{right}</View>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  style,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  icon?: Icon;
  style?: ViewStyle;
}) {
  const off = disabled || loading;
  const look = BUTTON[variant];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={!!off}
      onPress={onPress}
      style={{ ...styles.button, ...look.box, ...(off ? { opacity: 0.5 } : null), ...style }}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={look.ink} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {icon ? <Ionicons name={icon} size={20} color={look.ink} /> : null}
          <Text style={[styles.buttonText, { color: look.ink }]}>{label}</Text>
        </View>
      )}
    </Press>
  );
}

const BUTTON = {
  primary: { box: { backgroundColor: colors.gold }, ink: colors.deep },
  secondary: { box: { backgroundColor: colors.raised }, ink: colors.bone },
  danger: { box: { backgroundColor: '#8f2f1e' }, ink: colors.bone },
  ghost: { box: { backgroundColor: 'transparent' }, ink: colors.gold },
} as const;

export function Card({
  children,
  style,
  onPress,
  label,
}: { children: ReactNode; style?: ViewStyle; onPress?: () => void; label?: string }) {
  if (onPress) {
    return (
      <Press
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={{ ...styles.card, ...style }}
      >
        {children}
      </Press>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Field({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  return (
    <View style={{ gap: space.xs }}>
      <T v="label">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.rim}
        selectionColor={colors.gold}
        style={[
          styles.input,
          error ? { borderColor: colors.danger } : null,
          input.multiline && styles.multiline,
        ]}
        {...input}
      />
      {error ? (
        <T v="small" style={{ color: colors.danger }}>
          {error}
        </T>
      ) : hint ? (
        <T v="small">{hint}</T>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={[styles.chip, selected && { backgroundColor: colors.gold }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.deep }]}>{label}</Text>
    </Pressable>
  );
}

/** Pick one of a few options, laid out as a single pill. */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
}: { options: { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.segmented}>
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tap();
              onChange(option.key);
            }}
            style={[styles.segment, on && { backgroundColor: colors.gold }]}
          >
            <Text style={[styles.chipText, on && { color: colors.deep }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A labelled on/off switch in a row, with the explanation underneath. */
export function Toggle({
  title,
  detail,
  value,
  onChange,
  disabled,
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontFamily: fonts.semibold }}>{title}</T>
        {detail ? <T v="small">{detail}</T> : null}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          tap();
          onChange(next);
        }}
        trackColor={{ false: colors.rim, true: colors.goldDeep }}
        thumbColor={value ? colors.gold : colors.mist}
        ios_backgroundColor={colors.rim}
      />
    </View>
  );
}

/** A tick box with its sentence. The whole line is the touch target. */
export function CheckRow({
  checked,
  onChange,
  children,
}: { checked: boolean; onChange: (next: boolean) => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => {
        tap();
        onChange(!checked);
      }}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: TOUCH }}
    >
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 8,
          borderWidth: 2,
          borderColor: colors.gold,
          backgroundColor: checked ? colors.gold : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Ionicons name="checkmark" size={18} color={colors.deep} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, style]}>{children}</View>
  );
}

/** A small heading that groups the cards under it. */
export function Section({
  title,
  action,
  children,
}: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="heading" accessibilityRole="header">
          {title}
        </T>
        {action}
      </Row>
      {children}
    </View>
  );
}

/** One figure with its caption, for the numbers people check at a glance. */
export function Stat({
  value,
  label,
  tint = colors.bone,
}: { value: string | number; label: string; tint?: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${value} ${label}`}>
      <T v="title" style={{ color: tint }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
      <T v="small">{label}</T>
    </View>
  );
}

/** A tappable line in a list: title, optional detail, and an optional badge. */
export function ListRow({
  title,
  detail,
  badge,
  icon,
  lead,
  onPress,
  onLongPress,
  danger,
}: {
  onLongPress?: () => void;
  title: string;
  detail?: string;
  badge?: string | number;
  icon?: Icon;
  lead?: ReactNode;
  onPress?: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      onLongPress={onLongPress}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.raised }]}
    >
      {lead ??
        (icon ? <Ionicons name={icon} size={22} color={danger ? colors.danger : colors.gold} /> : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <T
          style={{ fontFamily: fonts.semibold, color: danger ? colors.danger : colors.bone }}
          numberOfLines={1}
        >
          {title}
        </T>
        {detail ? (
          <T v="small" numberOfLines={2}>
            {detail}
          </T>
        ) : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={18} color={colors.rim} />
      ) : null}
    </Pressable>
  );
}

export function Empty({
  title,
  children,
  icon = 'cube-outline' as Icon,
  action,
  pip,
}: { title: string; children?: ReactNode; icon?: Icon; action?: ReactNode; pip?: Mood }) {
  return (
    <View style={styles.state}>
      {pip ? (
        <Pip mood={pip} size={96} />
      ) : (
        <View style={styles.stateIcon}>
          <Ionicons name={icon} size={30} color={colors.gold} />
        </View>
      )}
      <T v="title" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {children ? (
        <T v="small" style={{ textAlign: 'center', maxWidth: 320 }}>
          {children}
        </T>
      ) : null}
      {action}
    </View>
  );
}

/** What a screen shows when its data could not be loaded: what happened, and a way to try again. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state} accessibilityRole="alert">
      <Pip mood="think" size={88} />
      <T v="title" style={{ textAlign: 'center' }}>
        Could not load this
      </T>
      <T v="small" style={{ textAlign: 'center', maxWidth: 320 }}>
        {message}
      </T>
      {onRetry ? <Button label="Try again" variant="secondary" icon="refresh" onPress={onRetry} /> : null}
    </View>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'bad' | 'good'; children: ReactNode }) {
  const tint = tone === 'bad' ? colors.danger : tone === 'good' ? colors.good : colors.gold;
  return (
    <View accessibilityRole="alert" style={[styles.notice, { borderLeftColor: tint }]}>
      <T v="small" style={{ color: colors.bone }}>
        {children}
      </T>
    </View>
  );
}

export function Meter({ value, max, tint = colors.gold }: { value: number; max: number; tint?: string }) {
  const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <View
      style={styles.meter}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max, now: value }}
    >
      <View style={{ width: `${share * 100}%`, height: '100%', backgroundColor: tint }} />
    </View>
  );
}

export function Initial({ name, color, size = 40 }: { name: string; color: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontFamily: fonts.display, fontSize: size * 0.45, color: colors.deep }}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.deep },
  grow: { flexGrow: 1 },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.sm,
    backgroundColor: colors.deep,
  },
  header: {
    minHeight: TOUCH + space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  iconButton: {
    width: TOUCH - 4,
    height: TOUCH - 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  buttonText: { fontFamily: fonts.bold, fontSize: 16 },
  card: { backgroundColor: colors.panel, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  input: {
    minHeight: TOUCH,
    backgroundColor: colors.field,
    borderColor: colors.rim,
    borderWidth: 2,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    color: colors.bone,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  multiline: { minHeight: 96, paddingTop: space.md, textAlignVertical: 'top' },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.bone },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.field,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH },
  listRow: {
    minHeight: TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
  },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 12, color: '#26070a' },
  state: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl, paddingHorizontal: space.lg },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: { backgroundColor: colors.panel, borderLeftWidth: 4, borderRadius: radius.sm, padding: space.md },
  meter: { height: 10, borderRadius: 5, backgroundColor: colors.field, overflow: 'hidden' },
});
