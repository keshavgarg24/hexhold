import * as WebBrowser from 'expo-web-browser';
import { Pressable, View } from 'react-native';
import { API_URL, APP_VERSION } from '../src/config';
import { useTour } from '../src/state/tour';
import { Card, Header, ListRow, Logo, Screen, T } from '../src/ui';

const open = (path: string) => WebBrowser.openBrowserAsync(`${API_URL}${path}`);

export default function About() {
  return (
    <Screen header={<Header title="Help and legal" />}>
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 16 }}>
        <Logo size={72} />
        <T v="title">holdyour.space</T>
        <T v="small">Version {APP_VERSION}</T>
      </View>
      <Card style={{ padding: 4 }}>
        <ListRow
          icon="book"
          title="Full guide"
          detail="How focusing, claiming and rooms work"
          onPress={() => void open('/guide')}
        />
        <ListRow icon="shield-checkmark" title="Privacy notice" onPress={() => void open('/privacy')} />
        <ListRow icon="document-text" title="Terms of use" onPress={() => void open('/terms')} />
      </Card>
      <Pressable
        accessibilityRole="link"
        onPress={() => void WebBrowser.openBrowserAsync('https://keshavgarg.com')}
        style={{ alignSelf: 'center', padding: 12, opacity: 0.7 }}
      >
        <T v="small">Made by keshavgarg.com</T>
      </Pressable>
    </Screen>
  );
}
