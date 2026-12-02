import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CONTENT_WIDTH, RAIL, TABBAR, WIDE_WIDTH } from '../theme';
import { sizeClassOf } from './size';

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = sizeClassOf(width);
  const rail = size === 'expanded';
  return {
    width,
    height,
    size,
    tablet: size !== 'compact',
    landscape: width > height,
    insets,
    /** Room a scrolling screen leaves at its end so nothing hides behind the floating tab bar. */
    tabClearance: rail ? insets.bottom + TABBAR.gap : insets.bottom + TABBAR.height + TABBAR.gap * 2,
    /** Wide screens swap the bottom bar for a rail on the left and use two columns. */
    rail,
    railInset: rail ? RAIL.width + RAIL.gap * 2 : 0,
    column: Math.min(width, rail ? WIDE_WIDTH : CONTENT_WIDTH),
  };
}
