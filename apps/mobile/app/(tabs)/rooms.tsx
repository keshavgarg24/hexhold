import { PURPOSES, PURPOSE_IDS, type RoomSummary } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { count } from '../../src/lib/format';
import { colors } from '../../src/theme';
import {
  Button,
  Card,
  Chip,
  Empty,
  Field,
  ListRow,
  ListSkeleton,
  Load,
  Row,
  Screen,
  Segmented,
  T,
  presentSheet,
  toast,
} from '../../src/ui';
import { CreateRoomSheet, JoinCodeSheet } from '../../src/ui/RoomSheets';

const detail = (r: RoomSummary) =>
  `${PURPOSES[r.purpose]?.name ?? 'Room'}, ${count(r.members, 'member')}, ${r.online} online${r.visibility === 'private' ? ', private' : ''}`;

export default function Rooms() {
  const client = useQueryClient();
  const [tab, setTab] = useState<'mine' | 'discover'>('mine');
  const [q, setQ] = useState('');
  const [purpose, setPurpose] = useState('');
  const mine = useQuery({ queryKey: ['rooms'], queryFn: api.rooms });
  const directory = useQuery({
    queryKey: ['directory', q, purpose],
    queryFn: () => api.directory({ q, purpose, sort: 'active', page: 0 }),
    enabled: tab === 'discover',
  });
  const join = useMutation({
    mutationFn: (room: RoomSummary) => api.joinListed(room.id),
    onSuccess: (room) => {
      toast(room.isMember ? `You joined ${room.name}` : `Request sent to ${room.name}`, 'good');
      void client.invalidateQueries({ queryKey: ['rooms'] });
      void client.invalidateQueries({ queryKey: ['directory'] });
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not join. Try again.', 'bad'),
  });
  const open = (r: RoomSummary) => router.push({ pathname: '/rooms/[id]', params: { id: r.id } });

  return (
    <Screen
      tabs
      onRefresh={() => void (tab === 'mine' ? mine.refetch() : directory.refetch())}
      refreshing={tab === 'mine' ? mine.isRefetching : directory.isRefetching}
    >
      <T v="display">Rooms</T>
      <Segmented
        options={[
          { key: 'mine', label: 'My rooms' },
          { key: 'discover', label: 'Discover' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'mine' ? (
        <>
          <Row>
            <Button
              label="Create"
              icon="add-circle"
              onPress={() => presentSheet('Create a room', CreateRoomSheet)}
              style={{ flex: 1 }}
            />
            <Button
              label="Join with code"
              icon="key"
              variant="secondary"
              onPress={() => presentSheet('Join with a code', JoinCodeSheet)}
              style={{ flex: 1 }}
            />
          </Row>
          <Load query={mine} skeleton={<ListSkeleton rows={4} />}>
            {(data) =>
              data.mine.length === 0 ? (
                <Empty title="No rooms yet" pip="wave">
                  Create one for your class, team or friends, or find a public room under Discover.
                </Empty>
              ) : (
                <Card style={{ padding: 4 }}>
                  {data.mine.map((r) => (
                    <ListRow
                      key={r.id}
                      icon="people-circle"
                      title={r.name}
                      detail={detail(r)}
                      onPress={() => open(r)}
                    />
                  ))}
                </Card>
              )
            }
          </Load>
        </>
      ) : (
        <>
          <T v="label">What are you here to do?</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {PURPOSE_IDS.map((id) => (
              <Chip
                key={id}
                label={PURPOSES[id].name}
                selected={purpose === id}
                onPress={() => setPurpose(purpose === id ? '' : id)}
              />
            ))}
          </Row>
          <Field
            label="Search public and private rooms"
            value={q}
            onChangeText={setQ}
            maxLength={40}
            returnKeyType="search"
          />
          <Load query={directory} skeleton={<ListSkeleton rows={4} />}>
            {(data) =>
              data.rooms.length === 0 ? (
                <Empty title="No public rooms found" pip="think">
                  Try a different word, or create the first one.
                </Empty>
              ) : (
                <View style={{ gap: 12 }}>
                  {data.rooms.map((r) => (
                    <Card key={r.id} onPress={() => open(r)} label={r.name}>
                      <T v="title">{r.name}</T>
                      <T v="small">{detail(r)}</T>
                      {r.description ? <T numberOfLines={3}>{r.description}</T> : null}
                      {r.isMember ? (
                        <T v="small" style={{ color: colors.good }}>
                          You are a member
                        </T>
                      ) : (
                        <Button
                          label={
                            r.requested ? 'Request sent' : r.visibility === 'request' ? 'Ask to join' : 'Join'
                          }
                          variant="secondary"
                          disabled={r.requested}
                          loading={join.isPending && join.variables?.id === r.id}
                          onPress={() => join.mutate(r)}
                        />
                      )}
                    </Card>
                  ))}
                </View>
              )
            }
          </Load>
        </>
      )}
    </Screen>
  );
}
