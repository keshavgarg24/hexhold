import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { useLayout } from '../lib/layout';
import { colors, lift, space } from '../theme';
import { Pip } from './Pip';
import { tap } from './base';

/** Pip waits above the right end of the tab bar, one tap from any main screen. */
export function PipButton() {
  const { tabClearance } = useLayout();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ask Pip"
      onPress={() => {
        tap();
        router.push('/ask' as never);
      }}
      style={[
        {
          position: 'absolute',
          right: space.lg,
          bottom: tabClearance + space.xs,
          width: 62,
          height: 62,
          borderRadius: 31,
          backgroundColor: colors.panel,
          borderWidth: 2,
          borderColor: colors.gold,
          alignItems: 'center',
          justifyContent: 'center',
        },
        lift,
      ]}
    >
      <Pip mood="hello" size={46} />
    </Pressable>
  );
}
