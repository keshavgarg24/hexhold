import { View } from 'react-native';
import { colors, radius, space } from '../theme';
import { T } from './text';

/** A message shown the instant it is sent, before the server has answered. */
export function Sending({ body }: { body: string }) {
  return (
    <View style={{ alignItems: 'flex-end', paddingVertical: 4 }}>
      <View
        style={{
          maxWidth: '82%',
          backgroundColor: colors.raised,
          borderRadius: radius.lg,
          borderBottomRightRadius: 6,
          paddingVertical: space.sm,
          paddingHorizontal: space.md,
          opacity: 0.6,
        }}
      >
        <T>{body}</T>
        <T v="small" style={{ fontSize: 11 }}>
          Sending
        </T>
      </View>
    </View>
  );
}
