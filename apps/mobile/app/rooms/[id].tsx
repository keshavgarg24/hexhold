import { PURPOSES, type Sprint, VISIBILITIES, inviteLink, roomLink } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { clock, count } from '../../src/lib/format';
import { colors } from '../../src/theme';
import {
  Button,
  Card,
  CardSkeleton,
  Chip,
  Field,
  Header,
  ListRow,
  Load,
  MusicCard,
  Row,
  Screen,
  Section,
  Stat,
  T,
  ask,
  presentSheet,
  toast,
} from '../../src/ui';
import type { SheetProps } from '../../src/ui';
import { Avatar } from '../../src/ui/Avatar';

function SprintSheet({ roomId, close }: SheetProps & { roomId: string }) {
  const client = useQueryClient();
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(25);
  const start = useMutation({
    mutationFn: () => api.startSprint(roomId, title.trim(), minutes),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['sprint', roomId] });
      toast('Sprint started. Everyone in the room can join.', 'good');
      close();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not start the sprint.', 'bad'),
  });
  return (
    <>
      <Field label="What is the sprint for" value={title} onChangeText={setTitle} maxLength={80} autoFocus />
      <Row style={{ flexWrap: 'wrap' }}>
        {[15, 25, 45, 60].map((m) => (
          <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
        ))}
      </Row>
      <Button
        label="Start sprint"
        icon="flash"
        loading={start.isPending}
        disabled={title.trim().length < 2}
        onPress={() => start.mutate()}
      />
    </>
  );
}

function JoinSprintSheet({ roomId, close }: SheetProps & { roomId: string }) {
  const client = useQueryClient();
  const [goal, setGoal] = useState('');
  const join = useMutation({
    mutationFn: () => api.joinSprint(roomId, goal.trim()),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['focus'] });
      close();
      router.push('/focus/running');
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not join the sprint.', 'bad'),
  });
  return (
    <>
      <Field
        label="Your goal for this sprint"
        value={goal}
        onChangeText={setGoal}
        maxLength={120}
        autoFocus
      />
      <Button
        label="Join and start"
        icon="play"
        loading={join.isPending}
        disabled={!goal.trim()}
        onPress={() => join.mutate()}
      />
    </>
  );
}

function SprintCard({ roomId, sprint }: { roomId: string; sprint: Sprint }) {
  const left = Math.max(0, sprint.endsAt - Date.now());
  return (
    <Card style={{ borderColor: colors.gold, borderWidth: 2 }}>
      <T v="label">Sprint, {clock(left)} left</T>
      <T v="title">{sprint.title}</T>
      <T v="small">
        Hosted by {sprint.host.name}. {count(sprint.members.length, 'person')} in.
      </T>
      <Row style={{ flexWrap: 'wrap' }}>
        {sprint.members.slice(0, 8).map((m) => (
          <Avatar key={m.gameId} avatar={m.avatar} size={34} />
        ))}
      </Row>
      <Button
        label="Join the sprint"
        icon="flash"
        onPress={() =>
          presentSheet('Join the sprint', (props) => <JoinSprintSheet {...props} roomId={roomId} />)
        }
      />
    </Card>
  );
}

export default function RoomDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const client = useQueryClient();
  const room = useQuery({ queryKey: ['room', id], queryFn: () => api.room(id) });
  const sprint = useQuery({
    queryKey: ['sprint', id],
    queryFn: () => api.sprint(id),
    refetchInterval: 15_000,
    enabled: !!room.data?.isMember,
  });
  const enter = useMutation({
    mutationFn: () => api.joinListed(id),
    onSuccess: async (joined) => {
      toast(joined.isMember ? `You joined ${joined.name}` : 'Your request was sent', 'good');
      await client.invalidateQueries({ queryKey: ['room', id] });
      await client.invalidateQueries({ queryKey: ['rooms'] });
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not join.', 'bad'),
  });
  const leave = useMutation({
    mutationFn: () => api.leaveRoom(id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['rooms'] });
      toast('You left the room');
      router.back();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not leave the room.', 'bad'),
  });

  return (
    <Screen
      header={<Header title={room.data?.name ?? 'Room'} />}
      onRefresh={() => {
        void room.refetch();
        void sprint.refetch();
      }}
      refreshing={room.isRefetching}
    >
      <Load query={room} skeleton={<CardSkeleton lines={4} />}>
        {(r) => (
          <>
            <Card>
              <T v="label">{PURPOSES[r.purpose]?.name}</T>
              {r.description ? <T>{r.description}</T> : null}
              {r.announcement ? <T style={{ color: colors.gold }}>{r.announcement}</T> : null}
              <Row>
                <Stat value={r.members} label="members" />
                <Stat value={r.online} label="online now" tint={colors.good} />
              </Row>
              <T v="small">
                {VISIBILITIES[r.visibility].name}
                {r.owner ? `. Run by ${r.owner.name}.` : ''}
              </T>
            </Card>

            {r.isMember ? (
              <>
                {sprint.data?.current ? (
                  <SprintCard roomId={id} sprint={sprint.data.current} />
                ) : (
                  <Card>
                    <T v="title">Focus together</T>
                    <T v="small">Start a timed sprint and everyone in the room can join the same block.</T>
                    <Button
                      label="Start a sprint"
                      icon="flash"
                      onPress={() =>
                        presentSheet('Start a sprint', (props) => <SprintSheet {...props} roomId={id} />)
                      }
                    />
                  </Card>
                )}
                <Card style={{ padding: 4 }}>
                  <ListRow
                    icon="chatbubbles"
                    title="Room chat"
                    detail="Talk with everyone in the room"
                    onPress={() => router.push(`/chat/${encodeURIComponent(`room:${id}`)}`)}
                  />
                  <ListRow
                    icon="earth"
                    title="See it on the map"
                    detail="Open this room’s map"
                    onPress={() => router.push('/(tabs)/map')}
                  />
                </Card>
                {r.code ? (
                  <Card>
                    <T v="label">Invite code</T>
                    <T v="display" selectable style={{ letterSpacing: 4 }}>
                      {r.code}
                    </T>
                    <Row>
                      <Button
                        label="Copy"
                        variant="secondary"
                        icon="copy"
                        onPress={async () => {
                          await Clipboard.setStringAsync(r.code ?? '');
                          toast('Code copied', 'good');
                        }}
                        style={{ flex: 1 }}
                      />
                      <Button
                        label="Share"
                        variant="secondary"
                        icon="share-outline"
                        onPress={() =>
                          void Share.share({
                            message: `Join ${r.name} on holdyour.space: ${inviteLink(r.code ?? '')}`,
                          })
                        }
                        style={{ flex: 1 }}
                      />
                    </Row>
                  </Card>
                ) : null}
                <MusicCard roomId={id} />
                {r.visibility !== 'private' ? (
                  <Button
                    label="Share the room link"
                    variant="secondary"
                    icon="link"
                    onPress={() => void Share.share({ message: roomLink(r.id) })}
                  />
                ) : null}
                {sprint.data?.past.length ? (
                  <Section title="Recent sprints">
                    <Card style={{ padding: 4 }}>
                      {sprint.data.past.slice(0, 5).map((s) => (
                        <ListRow
                          key={s.id}
                          title={s.title}
                          detail={`${s.minutes} min, ${count(s.members.length, 'person')}`}
                        />
                      ))}
                    </Card>
                  </Section>
                ) : null}
                {!r.isOwner ? (
                  <Button
                    label="Leave room"
                    variant="ghost"
                    onPress={async () => {
                      if (
                        await ask({
                          title: `Leave ${r.name}?`,
                          body: 'You can join again with the invite code.',
                          action: 'Leave room',
                          danger: true,
                        })
                      )
                        leave.mutate();
                    }}
                  />
                ) : (
                  <T v="small">Rules, members and archiving are managed from the website for now.</T>
                )}
              </>
            ) : (
              <>
                <Button
                  label={r.requested ? 'Request sent' : r.visibility === 'request' ? 'Ask to join' : 'Join'}
                  icon="enter"
                  disabled={r.requested || r.visibility === 'private'}
                  loading={enter.isPending}
                  onPress={() => enter.mutate()}
                />
                <T v="small">Join this room to see its sprints, music and chat.</T>
              </>
            )}
          </>
        )}
      </Load>
    </Screen>
  );
}
