import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from '../api/client';
import { toast } from '../ui/Toast';
import { routeFor } from './notificationRoutes';
import { storage } from './storage';

const KEY = 'hexhold.push';
const OFF = 'hexhold.push.off';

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
    return { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
  },
});

const CHANNELS = [
  ['presence', 'Presence checks', 'Asks whether you are still focusing', 'checkin', 'MAX'],
  ['messages', 'Messages', 'Someone wrote to you or mentioned you', 'message', 'HIGH'],
  ['rooms', 'Rooms', 'Join requests and group sprints', 'room', 'HIGH'],
  ['streak', 'Streak reminders', 'Keeps your daily flame lit', 'streak', 'DEFAULT'],
  ['game', 'Your land', 'Your castle and borders', 'game', 'DEFAULT'],
] as const;

/** One channel per kind, each with its own sound, so people can tune them in system settings. */
async function setUpChannels() {
  for (const [id, name, description, sound, importance] of CHANNELS) {
    await Notifications.setNotificationChannelAsync(id, {
      name,
      description,
      sound: `hys_${sound}.wav`,
      importance: Notifications.AndroidImportance[importance],
      lightColor: '#f5b841',
      vibrationPattern: [0, 200, 120, 200],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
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

/** Android builds talk to Firebase directly. iPhones would need an Apple developer account first. */
export const pushAvailable = () => Platform.OS === 'android';

export async function pushEnabled(): Promise<boolean> {
  return (await storage.get(KEY)) !== null;
}

export async function enablePush(): Promise<'on' | 'denied' | 'unavailable'> {
  if (!pushAvailable()) return 'unavailable';
  // Android shows the permission question only once a channel exists.
  await setUpChannels();
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return 'denied';
  const { data } = await Notifications.getDevicePushTokenAsync();
  await api.registerDevice(String(data), 'android');
  await storage.set(KEY, String(data));
  await storage.remove(OFF);
  return 'on';
}

const ASK_AFTER_MS = 40_000;
const ASK_AGAIN_MS = 3 * 86_400_000;
const ASKED = 'hexhold.push.asked';

/**
 * Keeps the server's copy of this phone's token current. Someone who has not allowed notifications is
 * shown why they help after using the app for a moment, and again no sooner than three days later.
 */
export function usePushRegistration(signedIn: boolean, offer: () => void) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the offer is the same sheet every time
  useEffect(() => {
    if (!signedIn || !pushAvailable()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      if (await storage.get(OFF)) return;
      if ((await Notifications.getPermissionsAsync()).granted) {
        await enablePush();
        return;
      }
      if (Date.now() - Number((await storage.get(ASKED)) ?? 0) < ASK_AGAIN_MS) return;
      timer = setTimeout(() => {
        void storage.set(ASKED, String(Date.now()));
        offer();
      }, ASK_AFTER_MS);
    })().catch(() => {});
    const sub = Notifications.addPushTokenListener(({ data }) => {
      void api
        .registerDevice(String(data), 'android')
        .then(() => storage.set(KEY, String(data)))
        .catch(() => {});
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [signedIn]);
}

export async function disablePush(): Promise<void> {
  const token = await storage.get(KEY);
  if (token) await api.unregisterDevice(token).catch(() => {});
  await storage.remove(KEY);
  await storage.set(OFF, '1');
}
