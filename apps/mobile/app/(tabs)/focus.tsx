import { Ionicons } from '@expo/vector-icons';
import type { Task } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { PUBLIC_ROOM_ID } from '../../src/config';
import { minutes as showMinutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { TOUCH, colors, fonts } from '../../src/theme';
import {
  Button,
  Card,
  CardSkeleton,
  Chip,
  Columns,
  Empty,
  Field,
  Initial,
  ListRow,
  Load,
  Meter,
  Notice,
  Row,
  Screen,
  Section,
  Stat,
  T,
  presentSheet,
  toast,
} from '../../src/ui';
import type { SheetProps } from '../../src/ui';

const LENGTHS = [15, 25, 50, 90];

function StartSheet({ close, tasks }: SheetProps & { tasks: Task[] }) {
  const client = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const [goal, setGoal] = useState('');
  const [length, setLength] = useState(25);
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

export default function FocusHome() {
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
            <Initial name={me.name} color={me.color} size={44} />
          </Pressable>
        ) : null}
      </Row>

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
                  <Card>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="label">Today</T>
                      <T v="small">
                        {showMinutes(data.stats.todayMinutes)} of {showMinutes(data.stats.dailyGoal)}
                      </T>
                    </Row>
                    <Meter value={data.stats.todayMinutes} max={data.stats.dailyGoal} />
                    <Row>
                      <Stat value={data.stats.streak} label="day streak" tint={colors.gold} />
                      <Stat value={showMinutes(data.stats.weekMinutes)} label="this week" />
                      <Stat value={data.stats.sessions} label="sessions" />
                    </Row>
                  </Card>

                  {running ? (
                    <Card style={{ borderColor: colors.gold, borderWidth: 2 }}>
                      <T v="label">Session running</T>
                      <T v="title">{data.current?.goal}</T>
                      <Button
                        label="Open the timer"
                        icon="timer"
                        onPress={() => router.push('/focus/running')}
                      />
                    </Card>
                  ) : (
                    <Card>
                      <T v="title">Ready when you are</T>
                      <T v="small">Pick one goal, set a length, and the map rests while you work.</T>
                      <Button
                        label="Start a session"
                        icon="play"
                        onPress={() =>
                          presentSheet('Start a session', (props) => (
                            <StartSheet {...props} tasks={data.tasks} />
                          ))
                        }
                      />
                    </Card>
                  )}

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
                      <Empty title="Nothing planned" icon="checkbox-outline">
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
