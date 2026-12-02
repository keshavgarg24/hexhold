import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TOUCH, colors, fonts, radius, space } from '../theme';

type Variant = 'display' | 'title' | 'body' | 'small' | 'label';
const TEXT: Record<Variant, object> = {
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, color: colors.bone },
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.bone },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.bone },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mist },
  label: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.mist },
};

export function T({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  return <Text {...rest} style={[TEXT[v], style]} />;
}

/** A screen with the status bar and home indicator kept clear, scrolling when its content is long. */
export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  footer,
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
  footer?: ReactNode;
  padded?: boolean;
}) {
  const body = padded ? styles.padded : undefined;
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[body, styles.grow]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.grow, body]}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  style,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  style?: ViewStyle;
}) {
  const off = disabled || loading;
  const look = BUTTON[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        look.box,
        pressed && { opacity: 0.85, transform: [{ translateY: 2 }] },
        off && { opacity: 0.5 },
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={look.ink} />
      ) : (
        <Text style={[styles.buttonText, { color: look.ink }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const BUTTON = {
  primary: { box: { backgroundColor: colors.gold }, ink: colors.deep },
  secondary: { box: { backgroundColor: colors.raised }, ink: colors.bone },
  danger: { box: { backgroundColor: '#8f2f1e' }, ink: colors.bone },
  ghost: { box: { backgroundColor: 'transparent' }, ink: colors.gold },
} as const;

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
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
        style={[styles.input, error ? { borderColor: colors.danger } : null]}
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
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.gold }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.deep }]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, style]}>{children}</View>
  );
}

/** A tappable line in a list: title, optional detail, and an optional badge. */
export function ListRow({
  title,
  detail,
  badge,
  onPress,
}: { title: string; detail?: string; badge?: string | number; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.raised }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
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
      ) : null}
    </Pressable>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xxl }}>
      <T v="title" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {children ? (
        <T v="small" style={{ textAlign: 'center' }}>
          {children}
        </T>
      ) : null}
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
  padded: { padding: space.lg, gap: space.lg },
  footer: { padding: space.lg, paddingTop: space.sm, gap: space.sm, backgroundColor: colors.deep },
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
  chip: {
    minHeight: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.bone },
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
  notice: { backgroundColor: colors.panel, borderLeftWidth: 4, borderRadius: radius.sm, padding: space.md },
  meter: { height: 10, borderRadius: 5, backgroundColor: colors.field, overflow: 'hidden' },
});
