import { Text, type TextProps } from 'react-native';
import { colors, fonts } from '../theme';

export type Variant = 'display' | 'title' | 'heading' | 'body' | 'small' | 'label';

/** The type scale. Every piece of text in the app is one of these, so screens never drift apart. */
export const TEXT: Record<Variant, object> = {
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, color: colors.bone },
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.bone },
  heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, color: colors.bone },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.bone },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.mist },
  label: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.mist },
};

export function T({ v = 'body', style, ...rest }: TextProps & { v?: Variant }) {
  return <Text maxFontSizeMultiplier={1.4} {...rest} style={[TEXT[v], style]} />;
}
