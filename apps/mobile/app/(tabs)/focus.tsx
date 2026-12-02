import type { Task } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { PUBLIC_ROOM_ID } from '../../src/config';
import { minutes as showMinutes } from '../../src/lib/format';
import { TOUCH, colors, fonts } from '../../src/theme';
import { Button, Card, Chip, Empty, Field, Meter, Notice, Row, Screen, T } from '../../src/ui';

const LENGTHS = [25, 50, 90];

export default function FocusHome() {
  const client = useQueryClient();
  const overview = useQuery({ queryKey: ['focus'], queryFn: api.focus, refetchInterval: 20_000 });
  const [goal, setGoal] = useState('');
  const [length, setLength] = useState(25);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState('');
  const [error, setError] = useState('');

  const refresh = () => client.invalidateQueries({ queryKey: ['focus'] });
  const start = useMutation({
    mutationFn: () =>
      api.startFocus({
        minutes: length,
        goal: goal.trim(),
        taskId,
        shareGoal: false,
        roomId: PUBLIC_ROOM_ID,
      }),
    onSuccess: async () => {
      await refresh();
      router.push('/focus/running');
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not start. Try again.'),
  });
  const addTask = useMutation({
    mutationFn: () => api.addTask({ title: newTask.trim() }),
    onSuccess: () => {
      setNewTask('');
      return refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (t: Task) => api.updateTask(t.id, { done: !t.doneAt }),
    onSuccess: refresh,
  });

  const data = overview.data;
  const running = data?.current && data.current.status === 'running';
  const open = (data?.tasks ?? []).filter((t) => !t.doneAt);
  const done = (data?.tasks ?? []).filter((t) => t.doneAt).slice(0, 5);

  return (
    <Screen>
      <T v="display">Focus</T>
      {overview.isError ? (
        <Notice tone="bad">Could not load your focus data. Pull to try again later.</Notice>
      ) : null}

      {data ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="label">Today</T>
            <T v="small">
              {showMinutes(data.stats.todayMinutes)} of {showMinutes(data.stats.dailyGoal)}
            </T>
          </Row>
          <Meter value={data.stats.todayMinutes} max={data.stats.dailyGoal} />
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">Streak {data.stats.streak} days</T>
            <T v="small">This week {showMinutes(data.stats.weekMinutes)}</T>
          </Row>
        </Card>
      ) : null}

      {running ? (
        <Card style={{ borderColor: colors.gold, borderWidth: 2 }}>
          <T v="label">Session running</T>
          <T v="title">{data.current?.goal}</T>
          <Button label="Open the timer" onPress={() => router.push('/focus/running')} />
        </Card>
      ) : (
        <Card>
          <T v="title">Start a session</T>
          <Field
            label="One clear goal"
            value={goal}
            onChangeText={setGoal}
            maxLength={120}
            placeholder="For example: finish the report intro"
          />
          <Row style={{ flexWrap: 'wrap' }}>
            {LENGTHS.map((m) => (
              <Chip key={m} label={`${m} min`} selected={length === m} onPress={() => setLength(m)} />
            ))}
          </Row>
          {open.length ? (
            <View style={{ gap: 6 }}>
              <T v="label">Work on a task (optional)</T>
              <Row style={{ flexWrap: 'wrap' }}>
                {open.slice(0, 6).map((t) => (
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
          {error ? <Notice tone="bad">{error}</Notice> : null}
          <Button
            label="Start focusing"
            onPress={() => {
              setError('');
              start.mutate();
            }}
            loading={start.isPending}
            disabled={!goal.trim()}
          />
          <T v="small">
            The map rests while the timer runs. Now and then a presence check asks whether you are still
            there.
          </T>
        </Card>
      )}

      <Card>
        <T v="title">Tasks</T>
        <Row>
          <View style={{ flex: 1 }}>
            <Field
              label="Add something to finish"
              value={newTask}
              onChangeText={setNewTask}
              maxLength={140}
              returnKeyType="done"
              onSubmitEditing={() => newTask.trim() && addTask.mutate()}
            />
          </View>
        </Row>
        <Button
          label="Add task"
          variant="secondary"
          onPress={() => addTask.mutate()}
          disabled={!newTask.trim()}
          loading={addTask.isPending}
        />
        {open.length === 0 && done.length === 0 ? (
          <Empty title="Nothing planned">Add the things you want to get done.</Empty>
        ) : null}
        {[...open, ...done].map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!t.doneAt }}
            onPress={() => toggle.mutate(t)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH }}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 7,
                borderWidth: 2,
                borderColor: colors.gold,
                backgroundColor: t.doneAt ? colors.gold : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {t.doneAt ? <T style={{ color: colors.deep, fontSize: 16, lineHeight: 20 }}>✓</T> : null}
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
    </Screen>
  );
}
