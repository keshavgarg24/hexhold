import Svg, { Path } from 'react-native-svg';

/** The keep inside a hexagon: the same mark as the website, drawn in vectors so it is sharp at any size. */
export function Logo({ size = 64, flag = '#f5b841' }: { size?: number; flag?: string }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      accessibilityRole="image"
      accessibilityLabel="holdyour.space"
    >
      <Path
        d="M32 2 58 17v30L32 62 6 47V17z"
        fill="#10283b"
        stroke="#f5b841"
        strokeWidth={3.5}
        strokeLinejoin="round"
      />
      <Path d="M18 49V27h5v5h5v-5h8v5h5v-5h5v22L32 55z" fill="#f8f1dc" />
      <Path d="M32 55V32h4v-5h5v5v-5h5v22z" fill="#d9cdae" />
      <Path d="m32 35.5 5.2 3v6l-5.2 3-5.2-3v-6z" fill="#10283b" />
      <Path d="M32 27V10" stroke="#f8f1dc" strokeWidth={2.4} strokeLinecap="round" />
      <Path d="m33 10 13 5-13 5z" fill={flag} />
    </Svg>
  );
}
