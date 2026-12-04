import Svg, { Circle, Path, Text } from 'react-native-svg';
import { fonts } from '../theme';

/** "holdyour." inside a hexagon: the same mark as the website and the app icon. */
export function Logo({ size = 64, flag = '#f5b841' }: { size?: number; flag?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      accessibilityRole="image"
      accessibilityLabel="holdyour."
    >
      <Path
        d="M32 3 57 17.5v29L32 61 7 46.5v-29z"
        fill="#10283b"
        stroke="#f5b841"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Text x={32} y={30} textAnchor="middle" fontFamily={fonts.display} fontSize={16} fill="#f8f1dc">
        hold
      </Text>
      <Text x={30.5} y={44} textAnchor="middle" fontFamily={fonts.display} fontSize={16} fill="#f8f1dc">
        your
      </Text>
      {/* Drawn rather than typed: a coloured character inside the text is dropped on Android. */}
      <Circle cx={50.8} cy={41.8} r={2.1} fill={flag} />
    </Svg>
  );
}
