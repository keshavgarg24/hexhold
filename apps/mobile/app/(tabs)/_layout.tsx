import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { api } from '../../src/api/client';
import { colors, fonts } from '../../src/theme';

type Icon = keyof typeof Ionicons.glyphMap;
const TAB = (name: string, title: string, icon: Icon) => ({
  name,
  options: {
    title,
    tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => (
      <Ionicons name={icon} size={size} color={color as string} />
    ),
  },
});

export default function TabsLayout() {
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels, refetchInterval: 30_000 });
  const unread = (channels.data ?? []).reduce((sum, c) => sum + c.unread, 0);
  const tabs = [
    TAB('focus', 'Focus', 'timer-outline'),
    TAB('map', 'Map', 'earth-outline'),
    TAB('rooms', 'Rooms', 'people-outline'),
    TAB('chat', 'Chat', 'chatbubbles-outline'),
    TAB('me', 'Me', 'person-circle-outline'),
  ];
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.mist,
        tabBarStyle: { backgroundColor: colors.panel, borderTopColor: colors.rim },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 12 },
        sceneStyle: { backgroundColor: colors.deep },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            ...tab.options,
            ...(tab.name === 'chat' && unread ? { tabBarBadge: unread > 99 ? '99+' : unread } : {}),
          }}
        />
      ))}
    </Tabs>
  );
}
