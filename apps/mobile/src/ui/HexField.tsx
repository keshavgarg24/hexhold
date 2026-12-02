import { useMemo } from 'react';
import { type DimensionValue, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';

/**
 * A honeycomb of faint outlines for the back of hero cards. The mark of the game, used as texture
 * instead of a gradient or a stock picture. `fade` thins it out toward one corner.
 */
export function HexField({
  width,
  height,
  size = 26,
  tint = colors.rim,
  opacity = 0.5,
}: { width: DimensionValue; height: number; size?: number; tint?: string; opacity?: number }) {
  const w = typeof width === 'number' ? width : 420;
  const paths = useMemo(() => {
    const h = size * 2;
    const horiz = Math.sqrt(3) * size;
    const vert = h * 0.75;
    const out: string[] = [];
    for (let row = 0; row * vert < height + h; row++) {
      for (let col = 0; col * horiz < w + horiz; col++) {
        const cx = col * horiz + (row % 2 ? horiz / 2 : 0);
        const cy = row * vert;
        const pts = Array.from({ length: 6 }, (_, i) => {
          const a = (Math.PI / 180) * (60 * i - 30);
          return `${(cx + size * 0.92 * Math.cos(a)).toFixed(1)} ${(cy + size * 0.92 * Math.sin(a)).toFixed(1)}`;
        });
        out.push(`M${pts.join('L')}Z`);
      }
    }
    return out.join('');
  }, [w, height, size]);
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height, overflow: 'hidden' }}
    >
      <Svg width="100%" height={height}>
        <Path d={paths} fill="none" stroke={tint} strokeWidth={1.2} opacity={opacity} />
      </Svg>
    </View>
  );
}
