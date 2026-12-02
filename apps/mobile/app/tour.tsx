import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { api } from '../src/api/client';
import { useLayout } from '../src/lib/layout';
import { useSession } from '../src/state/session';
import { colors, space } from '../src/theme';
import { Button, Row, T } from '../src/ui';

const PAGES = [
  {
    icon: 'timer',
    title: 'Start with one goal',
    text: 'Pick something small, choose a length, and start. The map rests while you work, and a presence check now and then keeps it honest.',
  },
  {
    icon: 'earth',
    title: 'Time becomes supplies',
    text: 'Every focused minute earns supplies. Spend them on the map to claim hexagons next to land you already hold.',
  },
  {
    icon: 'people',
    title: 'Better together',
    text: 'Join a room, start a sprint with friends, or pair up with a buddy. Working next to someone makes it easier to keep going.',
  },
  {
    icon: 'notifications',
    title: 'Stay in the loop',
    text: 'Turn on notifications in Settings to get presence checks and messages while the app is closed. They never show what a message says.',
  },
] as const;

/** Four short pages shown once, right after a new explorer saves their recovery key. */
export default function Tour() {
  const { width, insets } = useLayout();
  const list = useRef<FlatList>(null);
  const [page, setPage] = useState(0);
  const last = page === PAGES.length - 1;

  async function done() {
    try {
      await api.settings({ tourDone: true });
      await useSession.getState().refresh();
    } catch {
      // The tour is a nicety, so a failed save never blocks the app.
    }
    router.replace('/(tabs)/focus');
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.deep,
        paddingTop: insets.top,
        paddingBottom: Math.max(insets.bottom, space.lg),
      }}
    >
      <Row style={{ justifyContent: 'flex-end', padding: space.md }}>
        <Button label="Skip" variant="ghost" onPress={() => void done()} />
      </Row>
      <FlatList
        ref={list}
        data={PAGES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyExtractor={(p) => p.title}
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View
            style={{
              width,
              paddingHorizontal: space.xl,
              justifyContent: 'center',
              alignItems: 'center',
              gap: space.lg,
            }}
          >
            <View
              style={{
                width: 120,
                height: 120,
                borderRadius: 60,
                backgroundColor: colors.panel,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={item.icon} size={56} color={colors.gold} />
            </View>
            <T v="display" style={{ textAlign: 'center' }}>
              {item.title}
            </T>
            <T style={{ textAlign: 'center', maxWidth: 420 }}>{item.text}</T>
          </View>
        )}
      />
      <View style={{ paddingHorizontal: space.lg, gap: space.lg }}>
        <Row style={{ justifyContent: 'center' }}>
          {PAGES.map((p, i) => (
            <View
              key={p.title}
              style={{
                width: i === page ? 24 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === page ? colors.gold : colors.rim,
              }}
            />
          ))}
        </Row>
        <Button
          label={last ? 'Start focusing' : 'Next'}
          onPress={() =>
            last ? void done() : list.current?.scrollToIndex({ index: page + 1, animated: true })
          }
        />
      </View>
    </View>
  );
}
