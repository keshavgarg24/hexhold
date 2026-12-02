import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { api } from '../../src/api/client';
import { minutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { colors } from '../../src/theme';
import { Card, Columns, Initial, ListRow, Row, Screen, Section, Stat, T, presentSheet } from '../../src/ui';
import { EditProfileSheet } from '../../src/ui/EditProfile';

export default function Me() {
  const me = useSession((s) => s.me);
  const focus = useQuery({ queryKey: ['focus'], queryFn: api.focus });
  const stats = focus.data?.stats;
  if (!me) return null;
  return (
    <Screen tabs onRefresh={() => void focus.refetch()} refreshing={focus.isRefetching && !focus.isPending}>
      <Card>
        <Row style={{ gap: 16 }}>
          <Initial name={me.name} color={me.color} size={68} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="title" numberOfLines={1}>
              {me.name}
            </T>
            <T v="small" selectable>
              {me.gameId}
            </T>
            {me.profile.motto ? (
              <T v="small" numberOfLines={1} style={{ fontStyle: 'italic' }}>
                “{me.profile.motto}”
              </T>
            ) : null}
          </View>
        </Row>
        {stats ? (
          <Row>
            <Stat value={stats.streak} label="day streak" tint={colors.gold} />
            <Stat value={minutes(stats.weekMinutes)} label="this week" />
            <Stat value={stats.sessions} label="sessions" />
          </Row>
        ) : null}
        {stats ? (
          <T v="small">
            Trust:{' '}
            {stats.trust.score === null
              ? 'shows after a few sessions'
              : `${Math.round(stats.trust.score)}, ${stats.trust.label}`}
          </T>
        ) : null}
      </Card>

      <Columns
        left=<Section title="You">
          <Card style={{ padding: 4 }}>
            <ListRow
              icon="person"
              title="My public profile"
              detail="See what others see"
              onPress={() => router.push({ pathname: '/player/[id]', params: { id: me.gameId } })}
            />
            <ListRow
              icon="create"
              title="Edit profile"
              detail="Motto, about you, who can message you"
              onPress={() => presentSheet('Edit profile', EditProfileSheet)}
            />
            <ListRow
              icon="stats-chart"
              title="Your rhythm"
              detail="When you focus best"
              onPress={() => router.push('/insights')}
            />
            <ListRow icon="people-circle" title="Focus buddies" onPress={() => router.push('/buddies')} />
          </Card>
        </Section>
        right={
          <>
            <Section title="Explore">
              <Card style={{ padding: 4 }}>
                <ListRow
                  icon="search"
                  title="Search places"
                  detail="Find any city, mountain or landmark"
                  onPress={() => router.push('/search')}
                />
                <ListRow
                  icon="person-add"
                  title="Find players"
                  detail="Look someone up by name"
                  onPress={() => router.push('/players')}
                />
              </Card>
            </Section>

            <Section title="App">
              <Card style={{ padding: 4 }}>
                <ListRow
                  icon="settings"
                  title="Settings"
                  detail="Notifications, your data, sign out"
                  onPress={() => router.push('/settings')}
                />
                <ListRow
                  icon="help-circle"
                  title="Help and legal"
                  detail="Guide, privacy, terms"
                  onPress={() => router.push('/about')}
                />
                <ListRow
                  icon="flag"
                  title="Report a problem or abuse"
                  onPress={() => router.push('/report')}
                />
              </Card>
            </Section>
          </>
        }
      />
    </Screen>
  );
}
