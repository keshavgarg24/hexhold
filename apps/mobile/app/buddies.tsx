import type { Buddy } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ApiError, api } from '../src/api/client';
import { minutes } from '../src/lib/format';
import { colors } from '../src/theme';
import {
  Button,
  Card,
  Empty,
  Field,
  Header,
  ListRow,
  ListSkeleton,
  Load,
  Row,
  Screen,
  Section,
  T,
  toast,
} from '../src/ui';
import { Avatar } from '../src/ui/Avatar';

const state: Record<Buddy['state'], string> = {
  paired: 'Paired',
  invited: 'Waiting for them to accept',
  invites_you: 'Wants to pair with you',
};

export default function Buddies() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['buddies'], queryFn: api.buddies });
  const [name, setName] = useState('');
  const refresh = () => client.invalidateQueries({ queryKey: ['buddies'] });
  const change = useMutation({
    mutationFn: ({ gameId, on }: { gameId: string; on: boolean }) => api.buddy(gameId, on),
    onSuccess: refresh,
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not update your buddies.', 'bad'),
  });
  const find = useMutation({
    mutationFn: async () => {
      const found = await api.players(name.trim());
      const first = found[0];
      if (!first) throw new ApiError(404, 'Nobody has that name.');
      await api.buddy(first.gameId, true);
      return first.name;
    },
    onSuccess: async (who) => {
      setName('');
      toast(`Invitation sent to ${who}`, 'good');
      await refresh();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not send the invitation.', 'bad'),
  });
  return (
    <Screen
      header={<Header title="Focus buddies" />}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
    >
      <Card>
        <T v="title">Invite a buddy</T>
        <T v="small">Paired buddies see each other’s focus time, streak and when a session is running.</T>
        <Field
          label="Their name"
          value={name}
          onChangeText={setName}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          label="Send invitation"
          icon="paper-plane"
          loading={find.isPending}
          disabled={name.trim().length < 3}
          onPress={() => find.mutate()}
        />
      </Card>
      <Load query={query} skeleton={<ListSkeleton rows={3} />}>
        {(buddies) =>
          buddies.length === 0 ? (
            <Empty title="No buddies yet" pip="wave">
              Working next to someone makes it easier to start and to keep going.
            </Empty>
          ) : (
            <Section title="Your buddies">
              <Card style={{ padding: 4 }}>
                {buddies.map((b) => (
                  <ListRow
                    key={b.gameId}
                    lead={<Avatar avatar={b.avatar} size={40} />}
                    title={b.name}
                    detail={
                      b.state === 'paired'
                        ? `${b.focusingUntil && b.focusingUntil > Date.now() ? 'Focusing now. ' : ''}${minutes(b.todayMinutes)} today, ${b.streak} day streak`
                        : state[b.state]
                    }
                    onPress={() => router.push({ pathname: '/player/[id]', params: { id: b.gameId } })}
                  />
                ))}
              </Card>
              {buddies
                .filter((b) => b.state === 'invites_you')
                .map((b) => (
                  <Row key={b.gameId}>
                    <Button
                      label={`Accept ${b.name}`}
                      onPress={() => change.mutate({ gameId: b.gameId, on: true })}
                      style={{ flex: 1 }}
                    />
                    <Button
                      label="Decline"
                      variant="secondary"
                      onPress={() => change.mutate({ gameId: b.gameId, on: false })}
                    />
                  </Row>
                ))}
              {buddies.some((b) => b.state !== 'invites_you') ? (
                <T v="small" style={{ color: colors.mist }}>
                  Open a buddy to remove them.
                </T>
              ) : null}
            </Section>
          )
        }
      </Load>
    </Screen>
  );
}
