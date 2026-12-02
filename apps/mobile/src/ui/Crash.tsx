import type { ErrorBoundaryProps } from 'expo-router';
import { View } from 'react-native';
import { colors, space } from '../theme';
import { Logo } from './Logo';
import { Button } from './base';
import { T } from './text';

/** What shows if a screen throws: a calm page with a way back, instead of a blank or red screen. */
export function Crash({ retry }: ErrorBoundaryProps) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.deep,
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.lg,
        padding: space.xl,
      }}
    >
      <Logo size={64} />
      <T v="title" style={{ textAlign: 'center' }}>
        Something went wrong
      </T>
      <T v="small" style={{ textAlign: 'center', maxWidth: 320 }}>
        Your progress is saved on the server. Try again, and if it keeps happening, restart the app.
      </T>
      <Button label="Try again" icon="refresh" onPress={() => void retry()} />
    </View>
  );
}
