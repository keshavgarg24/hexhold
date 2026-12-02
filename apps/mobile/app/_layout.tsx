import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import {
  Figtree_400Regular,
  Figtree_600SemiBold,
  Figtree_700Bold,
  useFonts,
} from '@expo-google-fonts/figtree';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api } from '../src/api/client';
import { APP_VERSION } from '../src/config';
import { olderThan } from '../src/lib/version';
import { useSession } from '../src/state/session';
import { colors } from '../src/theme';
import { Button, Notice, Screen, T } from '../src/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000 } } });

function Gate() {
  const status = useSession((s) => s.status);
  const meta = useQuery({ queryKey: ['meta'], queryFn: api.meta, refetchInterval: 60_000 });
  const signedIn = status === 'in';

  if (meta.data && olderThan(APP_VERSION, meta.data.minAppVersion)) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
          <T v="display">Time to update</T>
          <T>
            This version of Hexhold is too old for the server. Update it from the app store to keep playing.
          </T>
        </View>
      </Screen>
    );
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.deep } }}>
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
          <Stack.Screen name="search" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="report" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {meta.data?.full && signedIn === false ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 32 }}>
          <Notice tone="bad">
            Hexhold is full right now. Keep trying, or tell us from the sign-in screen.
          </Notice>
        </View>
      ) : null}
    </>
  );
}

export default function Root() {
  const [fontsReady] = useFonts({
    Figtree_400Regular,
    Figtree_600SemiBold,
    Figtree_700Bold,
    BricolageGrotesque_800ExtraBold,
  });
  const status = useSession((s) => s.status);

  useEffect(() => {
    void useSession.getState().start();
  }, []);
  useEffect(() => {
    if (fontsReady && status !== 'loading') void SplashScreen.hideAsync();
  }, [fontsReady, status]);

  if (!fontsReady || status === 'loading') return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.deep }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queries}>
          <StatusBar style="light" />
          <Gate />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
