import { useQuery } from '@tanstack/react-query';
import { Redirect, Tabs } from 'expo-router';
import { api } from '../../src/api/client';
import { useSession } from '../../src/state/session';
import { colors } from '../../src/theme';
import { TabBar } from '../../src/ui/TabBar';

export default function TabsLayout() {
  const tourDone = useSession((s) => s.me?.tourDone ?? true);
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels, refetchInterval: 30_000 });
  const unread = (channels.data ?? []).reduce((sum, c) => sum + c.unread, 0);
  if (!tourDone) return <Redirect href="/tour" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} badges={{ chat: unread }} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.deep } }}
    >
      <Tabs.Screen name="focus" options={{ title: 'Focus' }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="rooms" options={{ title: 'Rooms' }} />
      <Tabs.Screen name="chat" options={{ title: 'Chat' }} />
      <Tabs.Screen name="me" options={{ title: 'Me' }} />
    </Tabs>
  );
}
