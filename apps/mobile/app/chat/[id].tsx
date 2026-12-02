import type { ChatMessage } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, api } from '../../src/api/client';
import { ago } from '../../src/lib/format';
import { useSession } from '../../src/state/session';
import { colors, radius, space } from '../../src/theme';
import { Button, Field, Initial, Notice, T } from '../../src/ui';

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const channel = decodeURIComponent(String(id));
  const client = useQueryClient();
  const me = useSession((s) => s.me);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const page = useQuery({
    queryKey: ['chat', channel],
    queryFn: () => api.chatPage(channel),
    refetchInterval: 4_000,
  });
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels });
  const title = channels.data?.find((c) => c.id === channel)?.name ?? 'Chat';
  const refusal = page.data?.refusal ?? null;
  const messages = page.data?.messages ?? [];

  const newest = messages.at(-1)?.id;
  useEffect(() => {
    if (newest)
      void api
        .chatRead(channel, newest)
        .then(() => client.invalidateQueries({ queryKey: ['channels'] }))
        .catch(() => {});
  }, [newest, channel, client]);

  const send = useMutation({
    mutationFn: () => api.chatPost(channel, draft.trim(), null),
    onSuccess: () => {
      setDraft('');
      return client.invalidateQueries({ queryKey: ['chat', channel] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not send.'),
  });

  const render = ({ item }: { item: ChatMessage }) => {
    const mineMessage = item.author.gameId === me?.gameId;
    return (
      <View style={{ flexDirection: mineMessage ? 'row-reverse' : 'row', gap: space.sm, paddingVertical: 4 }}>
        <Initial name={item.author.name} color={item.author.color} size={32} />
        <View
          style={{
            maxWidth: '78%',
            backgroundColor: mineMessage ? colors.raised : colors.panel,
            borderRadius: radius.md,
            padding: space.md,
            gap: 2,
          }}
        >
          <T v="label">
            {item.author.name} <T v="small">{ago(item.at)}</T>
          </T>
          <T>
            {item.removed
              ? 'This message was removed.'
              : item.hidden
                ? 'Hidden after reports, waiting for a moderator.'
                : item.body}
          </T>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.deep }} edges={['top', 'bottom']}>
      <Stack.Screen
        options={{
          headerShown: true,
          title,
          headerStyle: { backgroundColor: colors.panel },
          headerTintColor: colors.bone,
          headerTitleStyle: { fontFamily: 'Figtree_700Bold' },
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          data={[...messages].reverse()}
          inverted
          keyExtractor={(m) => String(m.id)}
          renderItem={render}
          contentContainerStyle={{ padding: space.lg }}
          ListEmptyComponent={
            <T v="small" style={{ textAlign: 'center', transform: [{ scaleY: -1 }] }}>
              No messages yet. Say hello.
            </T>
          }
        />
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <View style={{ padding: space.md, gap: space.sm, backgroundColor: colors.panel }}>
          {refusal ? (
            <T v="small">{refusal}</T>
          ) : (
            <>
              <Field label="Message" value={draft} onChangeText={setDraft} maxLength={500} multiline />
              <Button
                label="Send"
                onPress={() => {
                  setError('');
                  send.mutate();
                }}
                loading={send.isPending}
                disabled={!draft.trim()}
              />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
