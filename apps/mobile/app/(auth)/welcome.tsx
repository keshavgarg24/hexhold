import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { API_URL } from '../../src/config';
import { colors } from '../../src/theme';
import { Button, Card, Screen, T } from '../../src/ui';

const POINTS = [
  ['Focus for real', 'Set one goal, start a timer, and earn supplies for time that truly passes.'],
  ['Claim the Earth', '1.4 billion hexagons of the real world, shared with everyone.'],
  ['Work with others', 'Public and private rooms for study halls, sprints, classes and friends.'],
] as const;

export default function Welcome() {
  return (
    <Screen
      footer={
        <>
          <Button label="Create my explorer" onPress={() => router.push('/(auth)/sign-up')} />
          <Button
            label="I have a game ID"
            variant="secondary"
            onPress={() => router.push('/(auth)/sign-in')}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
            <Button
              label="Privacy"
              variant="ghost"
              onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/privacy`)}
            />
            <Button
              label="Terms"
              variant="ghost"
              onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/terms`)}
            />
          </View>
        </>
      }
    >
      <View style={{ paddingTop: 48, gap: 8 }}>
        <T v="display" style={{ fontSize: 44, lineHeight: 48, color: colors.gold }}>
          Hexhold
        </T>
        <T v="title">Get real work done, and claim the Earth with it</T>
      </View>
      {POINTS.map(([title, text]) => (
        <Card key={title}>
          <T v="title">{title}</T>
          <T v="small">{text}</T>
        </Card>
      ))}
    </Screen>
  );
}
