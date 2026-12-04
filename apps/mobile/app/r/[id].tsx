// Opened by https://holdyour.space/r/<room>.
import { Redirect, useLocalSearchParams } from 'expo-router';
import { keepLink } from '../../src/lib/links';
import { useSession } from '../../src/state/session';

export default function RoomLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useSession((s) => s.status === 'in');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(id))) return <Redirect href="/" />;
  if (!signedIn) {
    keepLink(`/rooms/${id}`);
    return <Redirect href="/(auth)/welcome" />;
  }
  return <Redirect href={{ pathname: '/rooms/[id]', params: { id: String(id) } }} />;
}
