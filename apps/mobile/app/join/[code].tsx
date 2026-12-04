// Opened by https://holdyour.space/join/<code>. Joining waits for a tap, so a link alone changes nothing.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ApiError, api } from '../../src/api/client';
import { keepLink } from '../../src/lib/links';
import { useSession } from '../../src/state/session';
import { Button, Header, Notice, Screen, T } from '../../src/ui';

export default function InviteLink() {
  const code = String(useLocalSearchParams<{ code: string }>().code).toUpperCase();
  const signedIn = useSession((s) => s.status === 'in');
  const client = useQueryClient();
  const join = useMutation({
    mutationFn: () => api.joinRoom(code),
    onSuccess: async (room) => {
      await client.invalidateQueries({ queryKey: ['rooms'] });
      router.replace({ pathname: '/rooms/[id]', params: { id: room.id } });
    },
  });
  if (!/^[A-Z0-9]{8}$/.test(code)) return <Redirect href="/" />;
  if (!signedIn) {
    keepLink(`/join/${code}`);
    return <Redirect href="/(auth)/welcome" />;
  }
  return (
    <Screen header={<Header title="Room invite" />}>
      <T v="title">You were invited to a room</T>
      <T v="small">Invite code {code}</T>
      {join.isError ? (
        <Notice tone="bad">
          {join.error instanceof ApiError ? join.error.message : 'Could not join. Try again.'}
        </Notice>
      ) : null}
      <Button label="Join the room" icon="enter" loading={join.isPending} onPress={() => join.mutate()} />
      <Button label="Not now" variant="ghost" onPress={() => router.replace('/(tabs)/rooms')} />
    </Screen>
  );
}
