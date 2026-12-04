import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { API_URL } from '../../src/config';
import { colors, radius, space } from '../../src/theme';
import { Button, Logo, Pip, Row, Screen, T } from '../../src/ui';

const POINTS = [
  {
    icon: 'timer',
    title: 'Focus for real',
    text: 'Set one goal, start a timer, and earn supplies for time that truly passes.',
  },
  {
    icon: 'earth',
    title: 'Claim the Earth',
    text: '1.4 billion hexagons of the real world, shared with everyone.',
  },
  { icon: 'people', title: 'Work with others', text: 'Rooms for study halls, sprints, classes and friends.' },
] as const;

export default function Welcome() {
  return (
    <Screen
      footer={
        <>
          <Button label="Create my explorer" icon="sparkles" onPress={() => router.push('/(auth)/sign-up')} />
          <Button
            label="I have a game ID"
            variant="secondary"
            onPress={() => router.push('/(auth)/sign-in')}
          />
          <Row style={{ justifyContent: 'center' }}>
            <Button
              label="Privacy"
              variant="ghost"
              onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/privacy`)}
            />
            <Button
              label="Terms"
              variant="ghost"
              onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/terms`)}
            />
          </Row>
        </>
      }
    >
      <View style={{ paddingTop: 24, gap: space.md, alignItems: 'flex-start' }}>
        <Row style={{ width: '100%', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Logo size={96} />
          <Pip mood="wave" size={104} />
        </Row>
        <T v="display" style={{ fontSize: 40, lineHeight: 44, color: colors.gold }}>
          holdyour.
        </T>
        <T v="title">Get real work done, and claim the Earth with it</T>
      </View>
      {POINTS.map((point, index) => (
        <Animated.View
          key={point.title}
          entering={FadeInDown.delay(120 * index).duration(320)}
          style={{
            flexDirection: 'row',
            gap: space.md,
            backgroundColor: colors.panel,
            borderRadius: radius.lg,
            padding: space.lg,
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: colors.raised,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={point.icon} size={22} color={colors.gold} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="heading">{point.title}</T>
            <T v="small">{point.text}</T>
          </View>
        </Animated.View>
      ))}
    </Screen>
  );
}
