import { useQuery } from '@tanstack/react-query';
import { Tabs, usePathname } from 'expo-router';
import { View } from 'react-native';
import { api } from '../../src/api/client';
import { colors } from '../../src/theme';
import { PipButton } from '../../src/ui/PipButton';
import { TabBar } from '../../src/ui/TabBar';

export default function TabsLayout() {
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels, refetchInterval: 120_000 });
  const unread = (channels.data ?? []).reduce((sum, c) => sum + c.unread, 0);
  // The map has its own buttons down that side.
  const onMap = usePathname().endsWith('/map');
  return (
    <View style={{ flex: 1 }}>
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
      {onMap ? null : <PipButton />}
    </View>
  );
}
