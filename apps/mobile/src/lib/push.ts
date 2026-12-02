import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from '../api/client';
import { toast } from '../ui/Toast';
import { routeFor } from './notificationRoutes';
import { storage } from './storage';

const KEY = 'hexhold.push';

// With the app open, a notification is shown as the app's own banner instead of the system's, so it
// matches everything else and a tap goes straight to the right screen.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const { title, body, data } = notification.request.content;
    const path = routeFor(data);
    toast(body ?? '', 'info', {
      title: title ?? undefined,
      onPress: path ? () => router.push(path as never) : undefined,
    });
    return { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };
  },
});

/** The project id comes from running `eas init` once; until then notifications are simply unavailable. */
const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;

/** Two channels, so people can tune presence checks and messages separately in system settings. */
async function setUpChannels() {
  await Notifications.setNotificationChannelAsync('presence', {
    name: 'Presence checks',
    description: 'Asks whether you are still focusing',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
  await Notifications.setNotificationChannelAsync('messages', {
    name: 'Messages',
    description: 'Someone wrote to you',
    importance: Notifications.AndroidImportance.HIGH,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
  });
}

/** Open the right screen when a notification is tapped, even if the app was closed. */
export function useNotificationTaps(go: (path: string) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const path = response ? routeFor(response.notification.request.content.data) : null;
      if (path) go(path);
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [go, enabled]);
}

export const pushAvailable = () => Platform.OS !== 'web' && !!projectId();

export async function pushEnabled(): Promise<boolean> {
  return (await storage.get(KEY)) !== null;
}

export async function enablePush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!pushAvailable()) return 'unavailable';
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return 'denied';
  if (Platform.OS === 'android') await setUpChannels();
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() as string });
  await api.registerDevice(data, Platform.OS === 'ios' ? 'ios' : 'android');
  await storage.set(KEY, data);
  return 'on';
}

export async function disablePush(): Promise<void> {
  const token = await storage.get(KEY);
  if (token) await api.unregisterDevice(token).catch(() => {});
  await storage.remove(KEY);
}
