import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { api } from '../../src/api/client';
import { minutes } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { Card, Initial, ListRow, Row, Screen, T } from '../../src/ui';

export default function Me() {
  const me = useSession((s) => s.me);
  const focus = useQuery({ queryKey: ['focus'], queryFn: api.focus });
  const stats = focus.data?.stats;
  if (!me) return null;
  return (
    <Screen>
      <Row style={{ gap: 16 }}>
        <Initial name={me.name} color={me.color} size={64} />
        <View style={{ flex: 1 }}>
          <T v="display" numberOfLines={1}>
            {me.name}
          </T>
          <T v="small" selectable>
            {me.gameId}
          </T>
        </View>
      </Row>
      {stats ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <T v="title">{stats.streak}</T>
              <T v="small">day streak</T>
            </View>
            <View>
              <T v="title">{minutes(stats.weekMinutes)}</T>
              <T v="small">this week</T>
            </View>
            <View>
              <T v="title">{stats.sessions}</T>
              <T v="small">sessions</T>
            </View>
          </Row>
          <T v="small">
            Trust:{' '}
            {stats.trust.score === null
              ? 'shows after a few sessions'
              : `${Math.round(stats.trust.score)}, ${stats.trust.label}`}
          </T>
        </Card>
      ) : null}
      <Card style={{ padding: 4 }}>
        <ListRow
          title="Search places"
          detail="Find any city, mountain or landmark"
          onPress={() => router.push('/search')}
        />
        <ListRow
          title="Settings"
          detail="Notifications, your data, privacy, sign out"
          onPress={() => router.push('/settings')}
        />
        <ListRow title="Report a problem or abuse" onPress={() => router.push('/report')} />
      </Card>
    </Screen>
  );
}
