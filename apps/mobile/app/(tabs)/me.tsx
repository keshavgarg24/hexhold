import { titleFor } from '@hexhold/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api } from '../../src/api/client';
import { minutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { colors } from '../../src/theme';
import {
  Button,
  Card,
  CardSkeleton,
  Columns,
  ListRow,
  ProfileHero,
  Row,
  Screen,
  Section,
  Stat,
  T,
  presentSheet,
} from '../../src/ui';
import { EditProfileSheet } from '../../src/ui/EditProfile';

export default function Me() {
  const me = useSession((s) => s.me);
  const focus = useQuery({ queryKey: ['focus'], queryFn: api.focus });
  const stats = focus.data?.stats;
  const profile = useQuery({
    queryKey: ['player', me?.gameId],
    queryFn: () => api.player(me?.gameId ?? ''),
    enabled: !!me,
  });
  if (!me) return null;
  return (
    <Screen tabs onRefresh={() => void focus.refetch()} refreshing={focus.isRefetching && !focus.isPending}>
      <ProfileHero
        name={me.name}
        color={me.color}
        avatar={me.avatar}
        subtitle={
          profile.data
            ? `Level ${profile.data.level}, ${titleFor(profile.data.level)}. ${me.gameId}`
            : me.gameId
        }
        motto={me.profile.motto}
      >
        <Button
          label="Edit"
          variant="secondary"
          icon="create"
          onPress={() => presentSheet('Edit profile', EditProfileSheet)}
          style={{ minHeight: 40 }}
        />
      </ProfileHero>
      {stats ? (
        <Card>
          <Row>
            <Stat value={stats.streak} label="day streak" tint={colors.gold} />
            <Stat value={minutes(stats.weekMinutes)} label="this week" />
            <Stat value={stats.sessions} label="sessions" />
          </Row>
          <T v="small">
            Trust:{' '}
            {stats.trust.score === null
              ? 'shows after a few sessions'
              : `${Math.round(stats.trust.score)}, ${stats.trust.label}`}
          </T>
        </Card>
      ) : focus.isPending ? (
        <CardSkeleton lines={2} />
      ) : null}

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
                  icon="chatbubble-ellipses"
                  title="Ask Pip"
                  detail="Questions answered in plain words"
                  onPress={() => router.push('/ask' as never)}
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
