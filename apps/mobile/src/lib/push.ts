import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '../api/client';
import { storage } from './storage';

const KEY = 'hexhold.push';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** The project id comes from running `eas init` once; until then notifications are simply unavailable. */
const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;

export const pushAvailable = () => Platform.OS !== 'web' && !!projectId();

export async function pushEnabled(): Promise<boolean> {
  return (await storage.get(KEY)) !== null;
}

export async function enablePush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!pushAvailable()) return 'unavailable';
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return 'denied';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Presence checks and messages',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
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
