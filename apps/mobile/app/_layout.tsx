import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import {
  Figtree_400Regular,
  Figtree_600SemiBold,
  Figtree_700Bold,
  useFonts,
} from '@expo-google-fonts/figtree';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { APP_VERSION } from '../src/config';
import { useGameConnection } from '../src/game/useGameConnection';
import { takePendingLink } from '../src/lib/links';
import { useNotificationTaps, usePushRegistration } from '../src/lib/push';
import { olderThan } from '../src/lib/version';
import { queries } from '../src/state/cache';
import { useSession } from '../src/state/session';
import { colors } from '../src/theme';
import { Notice, Screen, SheetHost, T, ToastHost } from '../src/ui';
import { offerPush } from '../src/ui/PushOffer';
import { Splash } from '../src/ui/Splash';
import { TourHost } from '../src/ui/Tour';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  useGameConnection();
  const status = useSession((s) => s.status);
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, refetchInterval: 60_000 });
  const signedIn = status === 'in';
  useNotificationTaps((path) => router.push(path as never), signedIn);
  usePushRegistration(signedIn, offerPush);
  // A room link opened before signing in is followed once there is an account.
  useEffect(() => {
    if (!signedIn) return;
    const path = takePendingLink();
    if (path) router.push(path as never);
  }, [signedIn]);

  if (meta.data && olderThan(APP_VERSION, meta.data.minAppVersion)) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
          <T v="display">Time to update</T>
          <T>
            This version of holdyour.space is too old for the server. Update it from the app store to keep
            playing.
          </T>
        </View>
      </Screen>
    );
  }

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.deep },
          animation: 'slide_from_right',
          animationDuration: 220,
        }}
      >
        <Stack.Screen name="r/[id]" />
        <Stack.Screen name="join/[code]" />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="recovery" options={{ gestureEnabled: false }} />
          <Stack.Screen
            name="focus/running"
            options={{ presentation: 'fullScreenModal', gestureEnabled: false }}
          />
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="dm/[id]" />
          <Stack.Screen name="player/[id]" />
          <Stack.Screen name="rooms/[id]" />
          <Stack.Screen name="insights" />
          <Stack.Screen name="buddies" />
          <Stack.Screen name="players" />
          <Stack.Screen name="about" />
          <Stack.Screen name="search" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="ask" />
          <Stack.Screen name="report" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {meta.data?.full && signedIn === false ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 32 }}>
          <Notice tone="bad">
            holdyour.space is full right now. Keep trying, or tell us from the sign-in screen.
          </Notice>
        </View>
      ) : null}
    </>
  );
}

export { Crash as ErrorBoundary } from '../src/ui/Crash';

export default function Root() {
  const [fontsReady] = useFonts({
    Figtree_400Regular,
    Figtree_600SemiBold,
    Figtree_700Bold,
    BricolageGrotesque_800ExtraBold,
  });
  const status = useSession((s) => s.status);
  const [held, setHeld] = useState(true);

  useEffect(() => {
    void useSession.getState().start();
    // Held just long enough not to flash.
    const timer = setTimeout(() => setHeld(false), 700);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync();
  }, [fontsReady]);

  const ready = fontsReady && status !== 'loading' && !held;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.deep }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queries}>
          <StatusBar style="light" />
          {ready ? (
            <>
              <Gate />
              <SheetHost />
              <TourHost />
              <ToastHost />
            </>
          ) : fontsReady ? (
            <Splash />
          ) : null}
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
