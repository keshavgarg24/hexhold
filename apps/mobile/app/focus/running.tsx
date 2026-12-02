import type { FocusSession } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ApiError, api } from '../../src/api/client';
import { clock } from '../../src/lib/format';
import { colors } from '../../src/theme';
import { Button, Card, Chip, Field, Notice, Row, Screen, T } from '../../src/ui';

const SIZE = 260;
const STROKE = 14;

function Ring({ share, children }: { share: number; children: React.ReactNode }) {
  const radius = (SIZE - STROKE) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <View
      style={{
        width: SIZE,
        height: SIZE,
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Svg width={SIZE} height={SIZE} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={radius}
          stroke={colors.field}
          strokeWidth={STROKE}
          fill="none"
        />
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={radius}
          stroke={colors.gold}
          strokeWidth={STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.min(1, Math.max(0, share)))}
        />
      </Svg>
      {children}
    </View>
  );
}

export default function Running() {
  useKeepAwake();
  const client = useQueryClient();
  const overview = useQuery({ queryKey: ['focus'], queryFn: api.focus, refetchInterval: 8_000 });
  const session = overview.data?.current ?? null;
  const [now, setNow] = useState(Date.now());
  const [distractions, setDistractions] = useState<number | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  const checkDue = session?.checkDue && session.checkDue.expiresAt > now ? session.checkDue : null;
  const checkExpires = checkDue?.expiresAt;
  useEffect(() => {
    if (checkExpires)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, [checkExpires]);

  const answer = useMutation({
    mutationFn: api.checkIn,
    onSuccess: () => client.invalidateQueries({ queryKey: ['focus'] }),
  });
  const distracted = useMutation({
    mutationFn: api.distraction,
    onSuccess: (r) => setDistractions(r.distractions),
  });

  if (!session) {
    return (
      <Screen>
        <T v="display">No session running</T>
        <Button label="Back" onPress={() => router.back()} />
      </Screen>
    );
  }
  const total = session.endsAt - session.startedAt;
  const left = session.endsAt - now;
  const over = left <= 0 || session.status !== 'running';
  if (over) return <Finish session={session} />;

  return (
    <Screen
      footer={
        <Button
          label={`I got distracted${distractions ? ` (${distractions})` : ''}`}
          variant="secondary"
          onPress={() => distracted.mutate()}
        />
      }
    >
      <T v="title" style={{ textAlign: 'center' }}>
        {session.goal}
      </T>
      <Ring share={1 - left / total}>
        <T v="display" style={{ fontSize: 56, lineHeight: 62, color: colors.gold }} accessibilityRole="timer">
          {clock(left)}
        </T>
      </Ring>
      {checkDue ? (
        <Card style={{ borderColor: colors.gold, borderWidth: 2 }}>
          <T v="title">Still focusing?</T>
          <T v="small">Answer within {clock(checkDue.expiresAt - now)} so this time counts as verified.</T>
          <Button label="I’m here" onPress={() => answer.mutate()} loading={answer.isPending} />
        </Card>
      ) : null}
      <T v="small" style={{ textAlign: 'center' }}>
        The map rests while you work. You can leave the app: a presence check arrives as a notification.
      </T>
    </Screen>
  );
}

function Finish({ session }: { session: FocusSession }) {
  const client = useQueryClient();
  const [reached, setReached] = useState<'yes' | 'partly' | 'no'>('yes');
  const [note, setNote] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FocusSession | null>(null);

  const finish = useMutation({
    mutationFn: () => api.finishFocus({ reached, note: note.trim() || undefined, rating }),
    onSuccess: async (done) => {
      setResult(done);
      await client.invalidateQueries({ queryKey: ['focus'] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save. Try again.'),
  });

  if (result) {
    return (
      <Screen footer={<Button label="Done" onPress={() => router.replace('/(tabs)/focus')} />}>
        <T v="display">Well done</T>
        <Card>
          <T v="title">{result.focused} focused minutes</T>
          <T>
            +{result.supplies} supplies, +{result.xp} experience
          </T>
          <T v="small">{result.verified} minutes were backed by presence checks.</T>
        </Card>
      </Screen>
    );
  }
  return (
    <Screen
      footer={
        <Button
          label="Save and finish"
          onPress={() => {
            setError('');
            finish.mutate();
          }}
          loading={finish.isPending}
        />
      }
    >
      <T v="display">Time is up</T>
      <T>{session.goal}</T>
      <T v="label">Did you reach your goal?</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {(['yes', 'partly', 'no'] as const).map((r) => (
          <Chip
            key={r}
            label={r === 'yes' ? 'Yes' : r === 'partly' ? 'Partly' : 'No'}
            selected={reached === r}
            onPress={() => setReached(r)}
          />
        ))}
      </Row>
      <Field
        label="What did you get done? (optional)"
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={400}
        style={{ minHeight: 90, textAlignVertical: 'top', paddingTop: 12 }}
        hint="A short note helps teammates see what the time went on."
      />
      <T v="label">How did it go?</T>
      <Row>
        {[1, 2, 3, 4, 5].map((n) => (
          <Chip
            key={n}
            label={String(n)}
            selected={rating === n}
            onPress={() => setRating(rating === n ? null : n)}
          />
        ))}
      </Row>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Screen>
  );
}
