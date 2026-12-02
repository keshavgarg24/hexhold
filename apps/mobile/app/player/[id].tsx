import { REPORT_REASONS } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { ago, minutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { colors } from '../../src/theme';
import {
  Button,
  Card,
  CardSkeleton,
  Chip,
  Field,
  Header,
  Initial,
  Load,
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
import { EditProfileSheet } from '../../src/ui/EditProfile';

function ReportSheet({ gameId, close }: SheetProps & { gameId: string }) {
  const [reason, setReason] = useState<keyof typeof REPORT_REASONS>('abuse');
  const [detail, setDetail] = useState('');
  const send = useMutation({
    mutationFn: () => api.reportPlayer(gameId, reason, detail.trim()),
    onSuccess: () => {
      toast('Thanks. A person will look at your report.', 'good');
      close();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not send the report.', 'bad'),
  });
  return (
    <>
      <Row style={{ flexWrap: 'wrap' }}>
        {(Object.keys(REPORT_REASONS) as (keyof typeof REPORT_REASONS)[]).map((key) => (
          <Chip
            key={key}
            label={REPORT_REASONS[key]}
            selected={reason === key}
            onPress={() => setReason(key)}
          />
        ))}
      </Row>
      <Field
        label="What happened (optional)"
        value={detail}
        onChangeText={setDetail}
        maxLength={300}
        multiline
      />
      <Button label="Send report" variant="danger" loading={send.isPending} onPress={() => send.mutate()} />
    </>
  );
}

export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mine = useSession((s) => s.me);
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['player', id], queryFn: () => api.player(id) });
  const refresh = () => client.invalidateQueries({ queryKey: ['player', id] });
  const follow = useMutation({
    mutationFn: (on: boolean) => api.follow(id, on),
    onSuccess: refresh,
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not do that.', 'bad'),
  });
  const block = useMutation({
    mutationFn: (on: boolean) => api.block(id, on),
    onSuccess: refresh,
  });
  const buddy = useMutation({
    mutationFn: (on: boolean) => api.buddy(id, on),
    onSuccess: () => toast('Buddy invitation sent', 'good'),
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not do that.', 'bad'),
  });
  const own = mine?.gameId === id;

  return (
    <Screen
      header={<Header title="Profile" />}
      onRefresh={() => void query.refetch()}
      refreshing={query.isRefetching}
    >
      <Load query={query} skeleton={<CardSkeleton lines={5} />}>
        {(p) => (
          <>
            <Card>
              <Row style={{ gap: 16 }}>
                <Initial name={p.name} color={p.color} size={72} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="display" numberOfLines={1}>
                    {p.name}
                  </T>
                  <T v="small">
                    Level {p.level}
                    {p.online ? ', online now' : ''}
                    {p.profile.pronouns ? `, ${p.profile.pronouns}` : ''}
                  </T>
                </View>
              </Row>
              {p.profile.motto || p.motto ? (
                <T style={{ fontStyle: 'italic' }}>“{p.profile.motto || p.motto}”</T>
              ) : null}
              {p.profile.about ? <T>{p.profile.about}</T> : null}
              <Row>
                <Stat value={p.followers} label="followers" />
                <Stat value={p.following} label="following" />
                <Stat value={p.stats.cells} label="cells held" />
              </Row>
            </Card>

            {own ? (
              <Button
                label="Edit profile"
                icon="create"
                onPress={() => presentSheet('Edit profile', EditProfileSheet)}
              />
            ) : p.relationship ? (
              <Row style={{ flexWrap: 'wrap' }}>
                <Button
                  label={p.relationship.following ? 'Following' : 'Follow'}
                  variant={p.relationship.following ? 'secondary' : 'primary'}
                  icon={p.relationship.following ? 'checkmark' : 'person-add'}
                  onPress={() => follow.mutate(!p.relationship?.following)}
                  style={{ flex: 1 }}
                />
                {p.relationship.canMessage ? (
                  <Button
                    label="Message"
                    variant="secondary"
                    icon="chatbubble"
                    onPress={() => router.push({ pathname: '/dm/[id]', params: { id } })}
                    style={{ flex: 1 }}
                  />
                ) : null}
              </Row>
            ) : null}

            <Section title="Focus">
              <Card>
                <Row>
                  <Stat value={p.focus.streak} label="day streak" tint={colors.gold} />
                  <Stat value={minutes(p.focus.weekMinutes)} label="this week" />
                  <Stat value={minutes(p.focus.totalMinutes)} label="in total" />
                </Row>
              </Card>
            </Section>

            <Section title="On the map">
              <Card>
                <Row>
                  <Stat value={p.stats.points} label="points" />
                  <Stat value={p.stats.wonders} label="wonders" />
                  <Stat value={p.discoveries} label="discoveries" />
                </Row>
                {p.capital ? <T v="small">Capital: {p.capital}</T> : null}
              </Card>
            </Section>

            {p.posts.length ? (
              <Section title="Notes">
                {p.posts.map((post) => (
                  <Card key={post.id}>
                    <T>{post.body}</T>
                    <T v="small">{ago(post.at)}</T>
                  </Card>
                ))}
              </Section>
            ) : null}

            {!own && p.relationship ? (
              <Row style={{ flexWrap: 'wrap' }}>
                <Button
                  label="Invite as buddy"
                  variant="ghost"
                  icon="people"
                  onPress={() => buddy.mutate(true)}
                />
                <Button
                  label={p.relationship.blocked ? 'Unblock' : 'Block'}
                  variant="ghost"
                  onPress={async () => {
                    if (
                      p.relationship?.blocked ||
                      (await ask({
                        title: `Block ${p.name}?`,
                        body: 'They will not be able to message or follow you.',
                        action: 'Block',
                        danger: true,
                      }))
                    ) {
                      block.mutate(!p.relationship?.blocked);
                    }
                  }}
                />
                <Button
                  label="Report"
                  variant="ghost"
                  onPress={() =>
                    presentSheet(`Report ${p.name}`, (props) => <ReportSheet {...props} gameId={id} />)
                  }
                />
              </Row>
            ) : null}
          </>
        )}
      </Load>
    </Screen>
  );
}
