import { Redirect } from 'expo-router';
import { useSession } from '../src/state/session';

export default function Index() {
  const { status, pending } = useSession();
  if (status !== 'in') return <Redirect href="/(auth)/welcome" />;
  return <Redirect href={pending ? '/recovery' : '/(tabs)/focus'} />;
}
