import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { ago } from '../../src/lib/format';
import { useLayout } from '../../src/lib/layout';
import { TOUCH, colors, fonts, radius, space } from '../../src/theme';
import { Empty, Header, IconButton, ListSkeleton, Notice, Sending, T, toast } from '../../src/ui';

export default function Thread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { insets } = useLayout();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const list = useRef<FlatList>(null);
  const thread = useQuery({
    queryKey: ['thread', id],
    queryFn: () => api.thread(id),
    refetchInterval: 45_000,
  });
  const send = useMutation({
    mutationFn: (body: string) => api.send(id, body),
    onMutate: () => setText(''),
    onSuccess: async () => {
      void client.invalidateQueries({ queryKey: ['conversations'] });
      await client.invalidateQueries({ queryKey: ['thread', id] });
    },
    onError: (e, body) => {
      setText((current) => current || body);
      toast(e instanceof ApiError ? e.message : 'Could not send that.', 'bad');
    },
  });
  const messages = [...(thread.data?.messages ?? [])].reverse();
  return (
    <View style={{ flex: 1, backgroundColor: colors.deep, paddingTop: insets.top }}>
      <Header title={thread.data?.with.name ?? 'Message'} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {thread.isPending ? (
          <View style={{ padding: space.lg }}>
            <ListSkeleton rows={4} />
          </View>
        ) : (
          <FlatList
            ref={list}
            inverted
            data={messages}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
            ListHeaderComponent={send.isPending ? <Sending body={send.variables} /> : undefined}
            ListEmptyComponent={
              <View style={{ flex: 1, justifyContent: 'center', transform: [{ scaleY: -1 }] }}>
                <Empty title="Say hello" pip="wave">
                  Your messages with {thread.data?.with.name} show up here.
                </Empty>
              </View>
            }
            renderItem={({ item }) => {
              const mineMessage = item.from !== id;
              return (
                <View style={{ alignItems: mineMessage ? 'flex-end' : 'flex-start' }}>
                  <View
                    style={{
                      maxWidth: '82%',
                      backgroundColor: mineMessage ? colors.gold : colors.panel,
                      borderRadius: radius.lg,
                      borderBottomRightRadius: mineMessage ? 6 : radius.lg,
                      borderBottomLeftRadius: mineMessage ? radius.lg : 6,
                      paddingVertical: space.sm,
                      paddingHorizontal: space.md,
                      gap: 2,
                    }}
                  >
                    <T style={{ color: mineMessage ? colors.deep : colors.bone }}>{item.body}</T>
                    <T v="small" style={{ color: mineMessage ? '#5a3f0c' : colors.mist, fontSize: 11 }}>
                      {ago(item.at)}
                    </T>
                  </View>
                </View>
              );
            }}
          />
        )}
        {thread.data?.refusal ? (
          <View style={{ padding: space.lg }}>
            <Notice>{thread.data.refusal}</Notice>
          </View>
        ) : (
          <View
            style={{
              flexDirection: 'row',
              gap: space.sm,
              padding: space.md,
              paddingBottom: Math.max(insets.bottom, space.md),
              alignItems: 'flex-end',
            }}
          >
            <TextInput
              accessibilityLabel="Message"
              value={text}
              onChangeText={setText}
              placeholder="Write a message"
              placeholderTextColor={colors.rim}
              selectionColor={colors.gold}
              multiline
              maxLength={1000}
              style={{
                flex: 1,
                maxHeight: 120,
                minHeight: TOUCH,
                backgroundColor: colors.field,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderColor: colors.rim,
                paddingHorizontal: space.md,
                paddingTop: 12,
                color: colors.bone,
                fontFamily: fonts.body,
                fontSize: 16,
              }}
            />
            <IconButton
              icon="send"
              label="Send message"
              tint={text.trim() ? colors.gold : colors.rim}
              onPress={() => text.trim() && !send.isPending && send.mutate(text.trim())}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
