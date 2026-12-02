import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api } from '../../src/api/client';
import { ago } from '../../src/lib/format';
import { Empty, ListRow, Notice, Screen, T } from '../../src/ui';

export default function Chat() {
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels, refetchInterval: 15_000 });
  const list = channels.data ?? [];
  const mine = list.filter((c) => !c.id.startsWith('lounge:')).sort((a, b) => b.lastAt - a.lastAt);
  const lounges = list.filter((c) => c.id.startsWith('lounge:'));
  const row = (c: (typeof list)[number]) => (
    <ListRow
      key={c.id}
      title={c.name}
      detail={`${c.about}${c.lastAt ? `, ${ago(c.lastAt)}` : ''}`}
      badge={c.unread || undefined}
      onPress={() => router.push(`/chat/${encodeURIComponent(c.id)}`)}
    />
  );
  return (
    <Screen>
      <T v="display">Chat</T>
      {channels.isError ? <Notice tone="bad">Could not load your conversations.</Notice> : null}
      {mine.length ? <T v="label">Your rooms and banners</T> : null}
      {mine.map(row)}
      <T v="label">Lounges, open to everyone</T>
      {lounges.map(row)}
      {!list.length && !channels.isLoading ? <Empty title="No conversations yet" /> : null}
      <T v="small">
        Direct messages, reactions, replies and room chat controls are planned for the next release.
      </T>
    </Screen>
  );
}
