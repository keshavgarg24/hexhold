import { Stack, router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Alert, Share } from 'react-native';
import { ApiError, api } from '../src/api/client';
import { API_URL, APP_VERSION } from '../src/config';
import { disablePush, enablePush, pushAvailable, pushEnabled } from '../src/lib/push';
import { useSession } from '../src/state/session';
import { colors } from '../src/theme';
import { Button, Card, Field, ListRow, Notice, Screen, T } from '../src/ui';

export default function Settings() {
  const me = useSession((s) => s.me);
  const [push, setPush] = useState(false);
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [erasing, setErasing] = useState(false);
  const [key, setKey] = useState('');

  useEffect(() => {
    void pushEnabled().then(setPush);
  }, []);

  async function togglePush() {
    try {
      if (push) {
        await disablePush();
        setPush(false);
      } else {
        const result = await enablePush();
        if (result === 'on') setPush(true);
        else
          setMessage({
            tone: 'bad',
            text:
              result === 'denied'
                ? 'Notifications are turned off for Hexhold in your phone’s settings.'
                : 'Notifications are not set up in this build of the app yet.',
          });
      }
    } catch (failure) {
      setMessage({
        tone: 'bad',
        text: failure instanceof ApiError ? failure.message : 'Could not change notifications.',
      });
    }
  }

  async function takeData() {
    try {
      await Share.share({
        title: 'My Hexhold data',
        message: JSON.stringify(await api.exportMyData(), null, 2),
      });
    } catch (failure) {
      setMessage({
        tone: 'bad',
        text: failure instanceof ApiError ? failure.message : 'Could not prepare your data.',
      });
    }
  }

  function confirmErase() {
    Alert.alert(
      'Delete your account?',
      'Your land, focus history, messages and every room you run are deleted for good. This cannot be undone.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.eraseMe(key.trim());
              await disablePush();
              await useSession.getState().signOut();
            } catch (failure) {
              setMessage({
                tone: 'bad',
                text: failure instanceof ApiError ? failure.message : 'Could not delete the account.',
              });
            }
          },
        },
      ],
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: 'Settings',
          headerStyle: { backgroundColor: colors.panel },
          headerTintColor: colors.bone,
          headerTitleStyle: { fontFamily: 'Figtree_700Bold' },
        }}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Card>
        <T v="title">Account</T>
        <T v="small">
          Signed in as {me?.name}, {me?.gameId}
        </T>
        <Button
          label="Sign out"
          variant="secondary"
          onPress={() =>
            Alert.alert('Sign out?', 'You need your game ID and recovery key to get back in.', [
              { text: 'Stay signed in', style: 'cancel' },
              {
                text: 'Sign out',
                onPress: async () => {
                  await disablePush();
                  await useSession.getState().signOut();
                  router.replace('/(auth)/welcome');
                },
              },
            ])
          }
        />
      </Card>
      <Card>
        <T v="title">Notifications</T>
        <T v="small">
          Presence checks reach you while the app is closed, and so do direct messages. The notification never
          shows what a message says.
        </T>
        <Button
          label={push ? 'Turn notifications off' : 'Turn notifications on'}
          variant={push ? 'secondary' : 'primary'}
          onPress={togglePush}
          disabled={!pushAvailable()}
        />
        {!pushAvailable() ? <T v="small">Not available in this build.</T> : null}
      </Card>
      <Card>
        <T v="title">Your data</T>
        <Button label="Download my data" variant="secondary" onPress={takeData} />
        <T v="label">Delete my account</T>
        <Field
          label="Type your recovery key to confirm"
          value={key}
          onChangeText={setKey}
          secureTextEntry
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {erasing || key ? (
          <Button label="Delete my account" variant="danger" onPress={confirmErase} disabled={!key.trim()} />
        ) : (
          <Button label="Delete my account" variant="ghost" onPress={() => setErasing(true)} />
        )}
      </Card>
      <Card style={{ padding: 4 }}>
        <ListRow title="Privacy notice" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/privacy`)} />
        <ListRow title="Terms of use" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/terms`)} />
        <ListRow title="Full guide" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/guide`)} />
        <ListRow title="Report a problem or abuse" onPress={() => router.push('/report')} />
      </Card>
      <T v="small" style={{ textAlign: 'center' }}>
        Hexhold {APP_VERSION}
      </T>
    </Screen>
  );
}
