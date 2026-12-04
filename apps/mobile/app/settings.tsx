import { BANNER_COLORS } from '@hexhold/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { ApiError, api } from '../src/api/client';
import { APP_VERSION } from '../src/config';
import { downloadWorld, offlineState, removeWorld } from '../src/lib/offlineMap';
import { disablePush, enablePush, pushAvailable, pushEnabled } from '../src/lib/push';
import { useSession } from '../src/state/session';
import { colors } from '../src/theme';
import {
  Button,
  Card,
  Field,
  Header,
  ListRow,
  Notice,
  Row,
  Screen,
  Section,
  T,
  Toggle,
  ask,
  presentSheet,
  toast,
} from '../src/ui';
import type { SheetProps } from '../src/ui';

function EraseSheet({ close }: SheetProps) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function erase() {
    setBusy(true);
    setError('');
    try {
      await api.eraseMe(key.trim());
      close();
      await useSession.getState().signOut();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not delete the account.');
      setBusy(false);
    }
  }
  return (
    <>
      <T>
        Your land, focus history, messages and every room you run are deleted for good. This cannot be undone.
      </T>
      <Field
        label="Type your recovery key to confirm"
        value={key}
        onChangeText={setKey}
        secureTextEntry
        autoCapitalize="characters"
        autoCorrect={false}
        error={error}
      />
      <Button
        label="Delete my account"
        variant="danger"
        icon="trash"
        loading={busy}
        disabled={!key.trim()}
        onPress={() => void erase()}
      />
      <Button label="Keep my account" variant="ghost" onPress={close} />
    </>
  );
}

export default function Settings() {
  const me = useSession((s) => s.me);
  const nudges = useQuery({ queryKey: ['nudges'], queryFn: api.nudges });
  const [push, setPush] = useState(false);
  const [offline, setOffline] = useState<'none' | 'ready' | number>('none');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void pushEnabled().then(setPush);
    void offlineState().then(setOffline);
  }, []);

  async function togglePush(next: boolean) {
    setBusy(true);
    try {
      if (!next) {
        await disablePush();
        setPush(false);
        return;
      }
      const result = await enablePush();
      if (result === 'on') setPush(true);
      else
        toast(
          result === 'denied'
            ? 'Notifications are off for holdyour.space in your phone’s settings.'
            : 'Notifications are not set up in this build yet.',
          'bad',
        );
    } catch (failure) {
      toast(failure instanceof ApiError ? failure.message : 'Could not change notifications.', 'bad');
    } finally {
      setBusy(false);
    }
  }

  async function toggleOffline() {
    if (offline === 'ready') {
      await removeWorld();
      setOffline('none');
      return;
    }
    if (typeof offline === 'number') return;
    try {
      setOffline(0);
      await downloadWorld(setOffline);
      setOffline('ready');
      toast('World map saved on this phone', 'good');
    } catch {
      setOffline('none');
      toast('The download did not finish. Check your connection and try again.', 'bad');
    }
  }

  async function takeData() {
    try {
      await Share.share({
        title: 'My holdyour.space data',
        message: JSON.stringify(await api.exportMyData(), null, 2),
      });
    } catch (failure) {
      toast(failure instanceof ApiError ? failure.message : 'Could not prepare your data.', 'bad');
    }
  }

  async function newKey() {
    const yes = await ask({
      title: 'Get a new recovery key?',
      body: 'The old key stops working and every other phone is signed out. You will see the new key once.',
      action: 'Get a new key',
    });
    if (!yes) return;
    try {
      const account = await api.newRecoveryKey();
      await useSession.getState().signedUp(account);
      router.push('/recovery');
    } catch (failure) {
      toast(failure instanceof ApiError ? failure.message : 'Could not make a new key.', 'bad');
    }
  }

  async function chooseColor(color: string) {
    try {
      await api.settings({ color });
      await useSession.getState().refresh();
      toast('Colour changed', 'good');
    } catch (failure) {
      toast(failure instanceof ApiError ? failure.message : 'Could not change your colour.', 'bad');
    }
  }

  return (
    <Screen header={<Header title="Settings" />}>
      <Card>
        <T v="label">Signed in as</T>
        <T v="title">{me?.name}</T>
        <T v="small" selectable>
          {me?.gameId}
        </T>
      </Card>

      <Section title="Your colour">
        <Card>
          <Row style={{ flexWrap: 'wrap', gap: 12 }}>
            {BANNER_COLORS.map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${color}`}
                accessibilityState={{ selected: me?.color === color }}
                onPress={() => void chooseColor(color)}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: color,
                  borderWidth: me?.color === color ? 4 : 0,
                  borderColor: colors.bone,
                }}
              />
            ))}
          </Row>
        </Card>
      </Section>

      <Section title="Notifications">
        <Card>
          <Toggle
            title="Reminders"
            detail="At most one a day, around the time you usually focus. Never at night."
            value={nudges.data?.on ?? true}
            onChange={(on) =>
              void api
                .setNudges(on)
                .then(() => nudges.refetch())
                .catch(() => toast('Could not change reminders.', 'bad'))
            }
          />
          <Toggle
            title="Notifications on this phone"
            detail="They reach you while the app is closed. A notification never shows what a message says."
            value={push}
            disabled={!pushAvailable() || busy}
            onChange={(next) => void togglePush(next)}
          />
          {!pushAvailable() ? <T v="small">Not available in this build.</T> : null}
        </Card>
      </Section>

      <Section title="Map">
        <Card style={{ padding: 4 }}>
          <ListRow
            icon={offline === 'ready' ? 'checkmark-circle' : 'cloud-download'}
            title={offline === 'ready' ? 'World map is saved' : 'Save the world map for offline use'}
            detail={
              typeof offline === 'number'
                ? `Downloading, ${offline}%`
                : offline === 'ready'
                  ? 'Touch to remove it from this phone'
                  : 'A few megabytes. Detail you view is cached as you go.'
            }
            onPress={() => void toggleOffline()}
          />
        </Card>
      </Section>

      <Section title="Your data">
        <Card style={{ padding: 4 }}>
          <ListRow
            icon="download"
            title="Download my data"
            detail="Everything we hold about you"
            onPress={() => void takeData()}
          />
          <ListRow
            icon="key"
            title="Get a new recovery key"
            detail="Signs you out everywhere else"
            onPress={() => void newKey()}
          />
          <ListRow
            icon="trash"
            title="Delete my account"
            danger
            onPress={() => presentSheet('Delete your account?', EraseSheet)}
          />
        </Card>
      </Section>

      <Button
        label="Sign out"
        variant="secondary"
        icon="log-out"
        onPress={async () => {
          if (
            await ask({
              title: 'Sign out?',
              body: 'You need your game ID and recovery key to get back in.',
              action: 'Sign out',
            })
          ) {
            await useSession.getState().signOut();
          }
        }}
      />
      <View style={{ alignItems: 'center' }}>
        <T v="small">holdyour.space {APP_VERSION}</T>
      </View>
    </Screen>
  );
}
