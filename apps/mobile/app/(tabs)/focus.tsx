import { Ionicons } from '@expo/vector-icons';
import type { Task } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { PUBLIC_ROOM_ID } from '../../src/config';
import { minutes as showMinutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { TOUCH, colors, fonts, radius, space } from '../../src/theme';
import {
  Button,
  Card,
  CardSkeleton,
  Chip,
  Columns,
  Empty,
  Field,
  HexField,
  ListRow,
  Load,
  Notice,
  Pip,
  Ring,
  Row,
  Screen,
  Section,
  Stat,
  StreakCard,
  T,
  presentSheet,
  toast,
} from '../../src/ui';
import type { SheetProps } from '../../src/ui';
import { Avatar } from '../../src/ui/Avatar';
import { useTourTarget } from '../../src/ui/useTourTarget';

const LENGTHS = [15, 25, 50, 90];
const MODES = [
  { minutes: 15, icon: '🌱', name: 'Warm up' },
  { minutes: 25, icon: '🍅', name: 'Pomodoro' },
  { minutes: 50, icon: '🧠', name: 'Deep work' },
  { minutes: 90, icon: '🏔️', name: 'Expedition' },
] as const;

function StartSheet({ close, tasks, minutes = 25 }: SheetProps & { tasks: Task[]; minutes?: number }) {
  const client = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const [goal, setGoal] = useState('');
  const [length, setLength] = useState<number>(minutes);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState(PUBLIC_ROOM_ID);
  const [error, setError] = useState('');
  const start = useMutation({
    mutationFn: () =>
      api.startFocus({ minutes: length, goal: goal.trim(), taskId, shareGoal: false, roomId }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['focus'] });
      close();
      router.push('/focus/running');
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not start. Try again.'),
  });
  const open = tasks.filter((t) => !t.doneAt).slice(0, 6);
  return (
    <>
      <Field
        label="One clear goal"
        value={goal}
        onChangeText={setGoal}
        maxLength={120}
        placeholder="For example: finish the report intro"
        autoFocus
      />
      <View style={{ gap: 8 }}>
        <T v="label">How long</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {LENGTHS.map((m) => (
            <Chip key={m} label={`${m} min`} selected={length === m} onPress={() => setLength(m)} />
          ))}
        </Row>
      </View>
      {open.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">Work on a task</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {open.map((t) => (
              <Chip
                key={t.id}
                label={t.title.length > 22 ? `${t.title.slice(0, 21)}…` : t.title}
                selected={taskId === t.id}
                onPress={() => setTaskId(taskId === t.id ? null : t.id)}
              />
            ))}
          </Row>
        </View>
      ) : null}
      {(rooms.data?.mine.length ?? 0) > 1 ? (
        <View style={{ gap: 8 }}>
          <T v="label">Focus in</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {rooms.data?.mine.map((r) => (
              <Chip key={r.id} label={r.name} selected={roomId === r.id} onPress={() => setRoomId(r.id)} />
            ))}
          </Row>
        </View>
      ) : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button
        label="Start focusing"
        icon="play"
        loading={start.isPending}
        disabled={!goal.trim()}
        onPress={() => {
          setError('');
          start.mutate();
        }}
      />
      <T v="small">
        The map rests while the timer runs. Now and then a presence check asks whether you are still there.
      </T>
    </>
  );
}

function TaskSheet({ close }: SheetProps) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const add = useMutation({
    mutationFn: () => api.addTask({ title: title.trim() }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['focus'] });
      toast('Task added', 'good');
      close();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not add the task.', 'bad'),
  });
  return (
    <>
      <Field
        label="Something to finish"
        value={title}
        onChangeText={setTitle}
        maxLength={140}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => title.trim() && add.mutate()}
      />
      <Button
        label="Add task"
        loading={add.isPending}
        disabled={!title.trim()}
        onPress={() => add.mutate()}
      />
    </>
  );
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  // The thick lower edge makes each mode a button to be pushed in.
  mode: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: space.lg,
    gap: 2,
    borderRadius: radius.lg,
    backgroundColor: colors.panel,
    borderWidth: 2,
    borderBottomWidth: 5,
    borderColor: colors.rim,
  },
  modeDown: { borderBottomWidth: 2, marginTop: 3, borderColor: colors.gold },
  hero: {
    backgroundColor: colors.panel,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.rim,
    padding: space.lg,
    gap: space.lg,
    overflow: 'hidden',
  },
});

export default function FocusHome() {
  const startMark = useTourTarget('start');
  const client = useQueryClient();
  const me = useSession((s) => s.me);
  const overview = useQuery({ queryKey: ['focus'], queryFn: api.focus, refetchInterval: 20_000 });
  const refresh = () => client.invalidateQueries({ queryKey: ['focus'] });
  const toggle = useMutation({
    mutationFn: (t: Task) => api.updateTask(t.id, { done: !t.doneAt }),
    onSuccess: refresh,
    onError: () => toast('Could not update the task.', 'bad'),
  });
  const remove = useMutation({
    mutationFn: (t: Task) => api.deleteTask(t.id),
    onSuccess: refresh,
  });

  return (
    <Screen
      tabs
      onRefresh={() => void overview.refetch()}
      refreshing={overview.isRefetching && !overview.isPending}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T v="small">Welcome back{me ? `, ${me.name}` : ''}</T>
          <T v="display">Focus</T>
        </View>
        {me ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Your profile"
            onPress={() => router.push('/(tabs)/me')}
          >
            <Avatar avatar={me.avatar} size={46} />
          </Pressable>
        ) : null}
      </Row>
      {overview.data ? (
        <StreakCard streak={overview.data.stats.streak} doneToday={overview.data.stats.todayMinutes > 0} />
      ) : null}

      <Load
        query={overview}
        skeleton={
          <>
            <CardSkeleton lines={3} />
            <CardSkeleton lines={4} />
          </>
        }
      >
        {(data) => {
          const running = data.current?.status === 'running';
          const open = data.tasks.filter((t) => !t.doneAt);
          const done = data.tasks.filter((t) => t.doneAt).slice(0, 5);
          return (
            <Columns
              left={
                <>
                  <View style={styles.hero}>
                    <HexField width="100%" height={230} size={24} opacity={0.35} />
                    <Row style={{ gap: 16 }}>
                      <Ring
                        share={data.stats.dailyGoal ? data.stats.todayMinutes / data.stats.dailyGoal : 0}
                        size={108}
                        stroke={10}
                      >
                        <T v="title">{showMinutes(data.stats.todayMinutes)}</T>
                        <T v="small">of {showMinutes(data.stats.dailyGoal)}</T>
                      </Ring>
                      <View style={{ flex: 1, gap: 4 }}>
                        <T v="heading">
                          {data.stats.streak > 0
                            ? `${data.stats.streak} day streak`
                            : 'Start your streak today'}
                        </T>
                        <T v="small">
                          {showMinutes(data.stats.weekMinutes)} this week, {data.stats.sessions} sessions in
                          all
                        </T>
                      </View>
                      <Pip
                        mood={
                          running
                            ? 'focus'
                            : data.stats.todayMinutes >= data.stats.dailyGoal
                              ? 'cheer'
                              : 'hello'
                        }
                        size={64}
                      />
                    </Row>
                    {running ? (
                      <>
                        <T v="small">Session running: {data.current?.goal}</T>
                        <Button
                          label="Open the timer"
                          icon="timer"
                          onPress={() => router.push('/focus/running')}
                        />
                      </>
                    ) : (
                      <View ref={startMark} collapsable={false}>
                        <Button
                          label="Start a session"
                          icon="play"
                          onPress={() =>
                            presentSheet('Start a session', (props) => (
                              <StartSheet {...props} tasks={data.tasks} />
                            ))
                          }
                        />
                      </View>
                    )}
                  </View>

                  {!running ? (
                    <View style={styles.modes}>
                      {MODES.map((mode) => (
                        <Pressable
                          key={mode.minutes}
                          accessibilityRole="button"
                          accessibilityLabel={`${mode.name}, ${mode.minutes} minutes`}
                          onPress={() =>
                            presentSheet(mode.name, (props) => (
                              <StartSheet {...props} tasks={data.tasks} minutes={mode.minutes} />
                            ))
                          }
                          style={({ pressed }) => [styles.mode, pressed && styles.modeDown]}
                        >
                          <T v="display">{mode.icon}</T>
                          <T v="heading">{mode.name}</T>
                          <T v="small">{mode.minutes} min</T>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  <Card style={{ padding: 4 }}>
                    <ListRow
                      icon="stats-chart"
                      title="Your rhythm"
                      detail="When you focus best, and how sessions go"
                      onPress={() => router.push('/insights')}
                    />
                    <ListRow
                      icon="people-circle"
                      title="Focus buddies"
                      detail="Pair up and keep each other going"
                      onPress={() => router.push('/buddies')}
                    />
                  </Card>
                </>
              }
              right={
                <Section
                  title="Tasks"
                  action={
                    <Button
                      label="Add"
                      variant="ghost"
                      icon="add"
                      onPress={() => presentSheet('New task', TaskSheet)}
                    />
                  }
                >
                  <Card style={{ gap: 0, paddingVertical: 8 }}>
                    {open.length === 0 && done.length === 0 ? (
                      <Empty title="Nothing planned" pip="think">
                        Add the things you want to get done, then pick one when you start a session.
                      </Empty>
                    ) : null}
                    {[...open, ...done].map((t) => (
                      <Pressable
                        key={t.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: !!t.doneAt }}
                        onPress={() => toggle.mutate(t)}
                        onLongPress={() => remove.mutate(t)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH + 4 }}
                      >
                        <View
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            borderWidth: 2,
                            borderColor: colors.gold,
                            backgroundColor: t.doneAt ? colors.gold : 'transparent',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {t.doneAt ? <Ionicons name="checkmark" size={18} color={colors.deep} /> : null}
                        </View>
                        <T
                          style={{
                            flex: 1,
                            textDecorationLine: t.doneAt ? 'line-through' : 'none',
                            color: t.doneAt ? colors.mist : colors.bone,
                            fontFamily: fonts.body,
                          }}
                        >
                          {t.title}
                        </T>
                        {t.focusMinutes ? <T v="small">{showMinutes(t.focusMinutes)}</T> : null}
                      </Pressable>
                    ))}
                  </Card>
                  {open.length + done.length > 0 ? (
                    <T v="small">Touch and hold a task to delete it.</T>
                  ) : null}
                </Section>
              }
            />
          );
        }}
      </Load>
    </Screen>
  );
}
