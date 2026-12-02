import { PURPOSES, type RoomSummary } from '@hexhold/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, api } from '../../src/api/client';
import { count } from '../../src/lib/format';
import { Button, Card, Chip, Empty, Field, ListRow, Notice, Row, Screen, T } from '../../src/ui';

export default function Rooms() {
  const client = useQueryClient();
  const [tab, setTab] = useState<'mine' | 'discover'>('mine');
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const mine = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const directory = useQuery({
    queryKey: ['directory', q],
    queryFn: () => api.directory({ q, purpose: '', sort: 'active', page: 0 }),
    enabled: tab === 'discover',
  });

  const detail = (r: RoomSummary) =>
    `${PURPOSES[r.purpose]?.name ?? 'Room'}, ${count(r.members, 'member')}, ${r.online} online${r.visibility === 'private' ? ', private' : ''}`;

  async function join(run: () => Promise<RoomSummary>) {
    try {
      const room = await run();
      setMessage({
        tone: 'good',
        text: room.isMember ? `You joined ${room.name}.` : `Your request to join ${room.name} was sent.`,
      });
      void client.invalidateQueries({ queryKey: ['rooms'] });
      void client.invalidateQueries({ queryKey: ['directory'] });
    } catch (failure) {
      setMessage({
        tone: 'bad',
        text: failure instanceof ApiError ? failure.message : 'Could not join. Try again.',
      });
    }
  }

  return (
    <Screen>
      <T v="display">Rooms</T>
      <Row>
        <Chip label="My rooms" selected={tab === 'mine'} onPress={() => setTab('mine')} />
        <Chip label="Discover" selected={tab === 'discover'} onPress={() => setTab('discover')} />
      </Row>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}

      {tab === 'mine' ? (
        <>
          <Card>
            <T v="title">Have an invite code?</T>
            <Field
              label="8-letter code"
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase())}
              maxLength={8}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <Button
              label="Join with code"
              variant="secondary"
              disabled={code.length < 8}
              onPress={() => join(() => api.joinRoom(code))}
            />
          </Card>
          {(mine.data?.mine ?? []).length === 0 && !mine.isLoading ? (
            <Empty title="No rooms yet">Join one with a code, or find a public room under Discover.</Empty>
          ) : null}
          {(mine.data?.mine ?? []).map((r) => (
            <ListRow key={r.id} title={r.name} detail={detail(r)} />
          ))}
          <T v="small">
            Creating and running rooms, with members, rules, chat controls and history, is planned for the
            next release of the app. Until then, use the website.
          </T>
        </>
      ) : (
        <>
          <Field
            label="Search public rooms"
            value={q}
            onChangeText={setQ}
            maxLength={40}
            returnKeyType="search"
          />
          {directory.isError ? <Notice tone="bad">Could not load rooms.</Notice> : null}
          {(directory.data?.rooms ?? []).length === 0 && !directory.isLoading ? (
            <Empty title="No public rooms found" />
          ) : null}
          {(directory.data?.rooms ?? []).map((r) => (
            <Card key={r.id}>
              <T v="title">{r.name}</T>
              <T v="small">{detail(r)}</T>
              {r.description ? <T>{r.description}</T> : null}
              {r.isMember ? (
                <T v="small">You are a member.</T>
              ) : (
                <Button
                  label={r.requested ? 'Request sent' : r.visibility === 'request' ? 'Ask to join' : 'Join'}
                  variant="secondary"
                  disabled={r.requested}
                  onPress={() => join(() => api.joinListed(r.id))}
                />
              )}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
