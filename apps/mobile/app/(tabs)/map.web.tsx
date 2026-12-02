import { router } from 'expo-router';
import { Button, Card, Screen, T } from '../../src/ui';

/** The native map has no web version here; the website is the web version of the game. */
export default function MapWeb() {
  return (
    <Screen>
      <T v="display">Map</T>
      <Card>
        <T v="title">The map runs on the phone</T>
        <T v="small">
          This preview shows every screen except the native map. On a phone it draws the relief globe and
          flies to any place you search for.
        </T>
        <Button label="Search any place" variant="secondary" onPress={() => router.push('/search')} />
      </Card>
    </Screen>
  );
}
