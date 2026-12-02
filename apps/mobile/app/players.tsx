import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { api } from '../src/api/client';
import { Card, Empty, Field, Header, ListRow, ListSkeleton, Screen } from '../src/ui';
import { Avatar } from '../src/ui/Avatar';

export default function Players() {
  const [q, setQ] = useState('');
  const term = useDeferredValue(q.trim());
  const found = useQuery({
    queryKey: ['players', term],
    queryFn: () => api.players(term),
    enabled: term.length >= 2,
  });
  return (
    <Screen header={<Header title="Find players" />}>
      <Field
        label="Name"
        value={q}
        onChangeText={setQ}
        maxLength={20}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
      />
      {term.length < 2 ? (
        <Empty title="Search by name" pip="point">
          Type at least two letters.
        </Empty>
      ) : found.isPending ? (
        <ListSkeleton rows={4} />
      ) : found.data?.length ? (
        <Card style={{ padding: 4 }}>
          {found.data.map((p) => (
            <ListRow
              key={p.gameId}
              lead={<Avatar avatar={p.avatar} size={40} />}
              title={p.name}
              detail={`Level ${p.level}${p.online ? ', online' : ''}${p.motto ? `. ${p.motto}` : ''}`}
              onPress={() => router.push({ pathname: '/player/[id]', params: { id: p.gameId } })}
            />
          ))}
        </Card>
      ) : (
        <Empty title="Nobody found" pip="think">
          Check the spelling, or try fewer letters.
        </Empty>
      )}
    </Screen>
  );
}
