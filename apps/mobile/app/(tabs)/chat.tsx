import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { api } from '../../src/api/client';
import { ago } from '../../src/lib/format';
import {
  Card,
  Empty,
  Initial,
  ListRow,
  ListSkeleton,
  Load,
  Screen,
  Section,
  Segmented,
  T,
} from '../../src/ui';

export default function Chat() {
  const [tab, setTab] = useState<'channels' | 'direct'>('channels');
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels, refetchInterval: 15_000 });
  const direct = useQuery({
    queryKey: ['conversations'],
    queryFn: api.conversations,
    refetchInterval: 15_000,
  });
  const active = tab === 'channels' ? channels : direct;
  const directUnread = (direct.data ?? []).reduce((sum, c) => sum + c.unread, 0);

  return (
    <Screen tabs onRefresh={() => void active.refetch()} refreshing={active.isRefetching}>
      <T v="display">Chat</T>
      <Segmented
        options={[
          { key: 'channels', label: 'Rooms and lounges' },
          { key: 'direct', label: directUnread ? `Messages (${directUnread})` : 'Messages' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'channels' ? (
        <Load query={channels} skeleton={<ListSkeleton rows={6} avatar={false} />}>
          {(list) => {
            const mine = list.filter((c) => !c.id.startsWith('lounge:')).sort((a, b) => b.lastAt - a.lastAt);
            const lounges = list.filter((c) => c.id.startsWith('lounge:'));
            const row = (c: (typeof list)[number]) => (
              <ListRow
                key={c.id}
                icon="chatbubbles"
                title={c.name}
                detail={`${c.about}${c.lastAt ? `, ${ago(c.lastAt)}` : ''}`}
                badge={c.unread || undefined}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id } })}
              />
            );
            return list.length === 0 ? (
              <Empty title="No conversations yet" icon="chatbubbles-outline">
                Join a room or open a lounge to start talking.
              </Empty>
            ) : (
              <>
                {mine.length ? (
                  <Section title="Your rooms and banners">
                    <Card style={{ padding: 4 }}>{mine.map(row)}</Card>
                  </Section>
                ) : null}
                <Section title="Lounges, open to everyone">
                  <Card style={{ padding: 4 }}>{lounges.map(row)}</Card>
                </Section>
              </>
            );
          }}
        </Load>
      ) : (
        <Load query={direct} skeleton={<ListSkeleton rows={5} />}>
          {(list) =>
            list.length === 0 ? (
              <Empty title="No messages yet" icon="mail-outline">
                Open someone’s profile and press Message to start a conversation.
              </Empty>
            ) : (
              <Card style={{ padding: 4 }}>
                {list.map((c) => (
                  <ListRow
                    key={c.with.gameId}
                    lead={<Initial name={c.with.name} color={c.with.color} />}
                    title={c.with.name}
                    detail={`${c.last.body}, ${ago(c.last.at)}`}
                    badge={c.unread || undefined}
                    onPress={() => router.push({ pathname: '/dm/[id]', params: { id: c.with.gameId } })}
                  />
                ))}
              </Card>
            )
          }
        </Load>
      )}
    </Screen>
  );
}
