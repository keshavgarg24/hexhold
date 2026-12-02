import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { useSession } from '../src/state/session';
import { TOUCH, colors } from '../src/theme';
import { Button, Card, Screen, T } from '../src/ui';

/** Shown once. The key is stored only as a one-way hash on the server, so it cannot be shown again. */
export default function Recovery() {
  const account = useSession((s) => s.pending);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!account) return <Redirect href="/(tabs)/focus" />;
  const text = `Hexhold\nGame ID: ${account.gameId}\nRecovery key: ${account.recoveryKey}`;

  return (
    <Screen
      footer={
        <Button
          label="Continue"
          disabled={!saved}
          // With the key cleared, this screen sends the player on to the app by itself.
          onPress={() => useSession.getState().confirmSaved()}
        />
      }
    >
      <T v="display">Save your recovery key</T>
      <T>
        This is the only way back into your explorer on another phone, or after reinstalling. It is shown
        once.
      </T>
      <Card>
        <T v="label">Game ID</T>
        <T v="title" selectable>
          {account.gameId}
        </T>
        <T v="label">Recovery key</T>
        <T v="title" selectable>
          {account.recoveryKey}
        </T>
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label={copied ? 'Copied' : 'Copy both'}
          variant="secondary"
          style={{ flex: 1 }}
          onPress={async () => {
            await Clipboard.setStringAsync(text);
            setCopied(true);
          }}
        />
        <Button
          label="Share or save"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={() => Share.share({ message: text })}
        />
      </View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: saved }}
        onPress={() => setSaved(!saved)}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: TOUCH }}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            borderWidth: 2,
            borderColor: colors.gold,
            backgroundColor: saved ? colors.gold : 'transparent',
          }}
        />
        <T style={{ flex: 1 }}>I have saved my recovery key</T>
      </Pressable>
    </Screen>
  );
}
