import { BANNER_COLORS, MIN_AGE, NAME_MAX, nameProblem } from '@hexhold/shared';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { API_URL } from '../../src/config';
import { useSession } from '../../src/state/session';
import { TOUCH, colors, radius } from '../../src/theme';
import { Button, Field, Notice, Screen, T } from '../../src/ui';

export default function SignUp() {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(
    BANNER_COLORS[Math.floor(Math.random() * BANNER_COLORS.length)] as string,
  );
  const [agreed, setAgreed] = useState(false);
  const [available, setAvailable] = useState<{ name: string; ok: boolean; why: string | null } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const wanted = name.trim();
  const local = wanted ? nameProblem(wanted) : null;

  useEffect(() => {
    if (!wanted || nameProblem(wanted)) return;
    const timer = setTimeout(() => {
      api
        .nameStatus(wanted)
        .then((r) => setAvailable({ name: wanted, ok: r.available, why: r.problem }))
        .catch(() => setAvailable(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [wanted]);

  const hint = !wanted
    ? undefined
    : (local ??
      (available?.name === wanted
        ? available.ok
          ? `${wanted} is yours if you want it.`
          : (available.why ?? undefined)
        : undefined));
  const blocked = !wanted || !!local || (available?.name === wanted && !available.ok) || !agreed;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await useSession.getState().signedUp(await api.register(wanted, color));
      // The router sends a signed-in player on from here by itself.
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button label="Create my explorer" onPress={submit} loading={busy} disabled={blocked} />}>
      <T v="display">Choose your name</T>
      <Field
        label="Your name, unique to you"
        value={name}
        onChangeText={setName}
        maxLength={NAME_MAX}
        autoCapitalize="none"
        autoCorrect={false}
        error={local}
        hint={hint}
      />
      <View style={{ gap: 8 }}>
        <T v="label">Your colour</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {BANNER_COLORS.map((option, i) => (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={`Colour ${i + 1}`}
              accessibilityState={{ selected: color === option }}
              onPress={() => setColor(option)}
              style={{
                width: TOUCH,
                height: TOUCH,
                borderRadius: radius.sm,
                backgroundColor: option,
                borderWidth: color === option ? 4 : 0,
                borderColor: colors.bone,
              }}
            />
          ))}
        </View>
      </View>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        onPress={() => setAgreed(!agreed)}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: TOUCH }}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            borderWidth: 2,
            borderColor: colors.gold,
            backgroundColor: agreed ? colors.gold : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {agreed ? <T style={{ color: colors.deep, fontSize: 16, lineHeight: 20 }}>✓</T> : null}
        </View>
        <T v="small" style={{ flex: 1, color: colors.bone }}>
          I am {MIN_AGE} or older, and I accept the terms and privacy notice.
        </T>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Button
          label="Read the terms"
          variant="ghost"
          onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/terms`)}
        />
        <Button
          label="Read the privacy notice"
          variant="ghost"
          onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/privacy`)}
        />
      </View>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Screen>
  );
}
