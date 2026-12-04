import { CHAT_REACTIONS, type ChatMessage, REPORT_REASONS } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { ApiError, api } from '../../src/api/client';
import { putMessage, view } from '../../src/game/live';
import { ago } from '../../src/lib/format';
import { useLayout } from '../../src/lib/layout';
import { useSession } from '../../src/state/session';
import { TOUCH, colors, fonts, radius, space } from '../../src/theme';
import {
  Button,
  Chip,
  Empty,
  Header,
  IconButton,
  ListSkeleton,
  Notice,
  Row,
  Sending,
  T,
  ask,
  presentSheet,
  toast,
} from '../../src/ui';
import type { SheetProps } from '../../src/ui';
import { Avatar } from '../../src/ui/Avatar';

function ActionsSheet({
  message,
  mine,
  canModerate,
  onReply,
  onChanged,
  close,
}: SheetProps & {
  message: ChatMessage;
  mine: boolean;
  canModerate: boolean;
  onReply: () => void;
  onChanged: () => void;
}) {
  const me = useSession((s) => s.me);
  const react = async (reaction: (typeof CHAT_REACTIONS)[number]) => {
    const on = !(message.reactions[reaction] ?? []).includes(me?.gameId ?? '');
    try {
      await api.chatReact(message.id, reaction, on);
      onChanged();
      close();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not react.', 'bad');
    }
  };
  return (
    <>
      <Row style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
        {CHAT_REACTIONS.map((r) => (
          <Pressable
            key={r}
            accessibilityRole="button"
            accessibilityLabel={`React ${r}`}
            onPress={() => void react(r)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              backgroundColor: colors.raised,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T style={{ fontSize: 24, lineHeight: 30 }}>{r}</T>
          </Pressable>
        ))}
      </Row>
      <Button
        label="Reply"
        variant="secondary"
        icon="return-down-back"
        onPress={() => {
          onReply();
          close();
        }}
      />
      <Button
        label="View profile"
        variant="secondary"
        icon="person"
        onPress={() => {
          close();
          router.push({ pathname: '/player/[id]', params: { id: message.author.gameId } });
        }}
      />
      {mine || canModerate ? (
        <Button
          label="Remove message"
          variant="danger"
          icon="trash"
          onPress={async () => {
            close();
            if (
              await ask({
                title: 'Remove this message?',
                body: 'It will disappear for everyone.',
                action: 'Remove',
                danger: true,
              })
            ) {
              try {
                await api.chatRemove(message.id);
                onChanged();
              } catch (e) {
                toast(e instanceof ApiError ? e.message : 'Could not remove it.', 'bad');
              }
            }
          }}
        />
      ) : (
        <Button
          label="Report message"
          variant="ghost"
          icon="flag"
          onPress={() => {
            close();
            presentSheet('Report this message', (props) => <ReportSheet {...props} id={message.id} />);
          }}
        />
      )}
    </>
  );
}

function ReportSheet({ id, close }: SheetProps & { id: number }) {
  const send = useMutation({
    mutationFn: (reason: string) => api.chatReport(id, reason),
    onSuccess: () => {
      toast('Thanks. A person will look at it.', 'good');
      close();
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : 'Could not send the report.', 'bad'),
  });
  return (
    <Row style={{ flexWrap: 'wrap' }}>
      {(Object.keys(REPORT_REASONS) as (keyof typeof REPORT_REASONS)[]).map((key) => (
        <Chip key={key} label={REPORT_REASONS[key]} onPress={() => send.mutate(key)} />
      ))}
    </Row>
  );
}

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const channel = decodeURIComponent(String(id));
  const client = useQueryClient();
  const { insets } = useLayout();
  const me = useSession((s) => s.me);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const page = useQuery({
    queryKey: ['chat', channel],
    queryFn: () => api.chatPage(channel),
    // New messages arrive over the live connection; this only covers a missed one.
    refetchInterval: 45_000,
  });
  const channels = useQuery({ queryKey: ['channels'], queryFn: api.chatChannels });
  const title = channels.data?.find((c) => c.id === channel)?.name ?? 'Chat';
  const refusal = page.data?.refusal ?? null;
  const latest = page.data?.messages ?? [];
  const messages = useMemo(() => {
    const seen = new Set(latest.map((m) => m.id));
    return [...older.filter((m) => !seen.has(m.id)), ...latest];
  }, [older, latest]);
  const hasMore = more ?? page.data?.more ?? false;

  useEffect(() => {
    view(channel);
    return () => view(null);
  }, [channel]);

  const newest = latest.at(-1)?.id;
  useEffect(() => {
    if (newest)
      void api
        .chatRead(channel, newest)
        .then(() => client.invalidateQueries({ queryKey: ['channels'] }))
        .catch(() => {});
  }, [newest, channel, client]);

  const send = useMutation({
    mutationFn: (message: { body: string; replyTo: ChatMessage | null }) =>
      api.chatPost(channel, message.body, message.replyTo?.id ?? null),
    onMutate: () => {
      setDraft('');
      setReplyTo(null);
    },
    onSuccess: (message) => putMessage(message),
    onError: (e, message) => {
      setDraft((current) => current || message.body);
      setReplyTo(message.replyTo);
      toast(e instanceof ApiError ? e.message : 'Could not send that.', 'bad');
    },
  });
  const submit = () => {
    const body = draft.trim();
    if (body && !send.isPending) send.mutate({ body, replyTo });
  };

  async function loadOlder() {
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await api.chatPage(channel, first.id);
      setOlder((current) => [...result.messages, ...current]);
      setMore(result.more);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not load earlier messages.', 'bad');
    } finally {
      setLoadingOlder(false);
    }
  }

  const refresh = () => client.invalidateQueries({ queryKey: ['chat', channel] });

  const render = ({ item }: { item: ChatMessage }) => {
    const mineMessage = item.author.gameId === me?.gameId;
    const gone = item.removed || item.hidden;
    return (
      <View style={{ flexDirection: mineMessage ? 'row-reverse' : 'row', gap: space.sm, paddingVertical: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.author.name}’s profile`}
          onPress={() => router.push({ pathname: '/player/[id]', params: { id: item.author.gameId } })}
        >
          <Avatar avatar={item.author.avatar} size={36} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Message from ${item.author.name}. Opens actions.`}
          disabled={gone}
          onPress={() =>
            presentSheet('Message', (props) => (
              <ActionsSheet
                {...props}
                message={item}
                mine={mineMessage}
                canModerate={!!page.data?.canModerate}
                onReply={() => setReplyTo(item)}
                onChanged={() => void refresh()}
              />
            ))
          }
          style={{
            maxWidth: '78%',
            backgroundColor: mineMessage ? colors.raised : colors.panel,
            borderRadius: radius.lg,
            padding: space.md,
            gap: 3,
            opacity: gone ? 0.6 : 1,
          }}
        >
          <T v="label">
            {item.author.name}
            {item.role ? `, ${item.role}` : ''} <T v="small">{ago(item.at)}</T>
          </T>
          {item.replyTo ? (
            <View style={{ borderLeftWidth: 3, borderLeftColor: colors.gold, paddingLeft: 8 }}>
              <T v="small" numberOfLines={2}>
                {item.replyTo.name}: {item.replyTo.excerpt}
              </T>
            </View>
          ) : null}
          <T style={gone ? { fontStyle: 'italic' } : undefined}>
            {item.removed
              ? 'This message was removed.'
              : item.hidden
                ? 'Hidden after reports, waiting for a moderator.'
                : item.body}
          </T>
          {item.editedAt ? (
            <T v="small" style={{ fontSize: 11 }}>
              edited
            </T>
          ) : null}
          {Object.keys(item.reactions).length ? (
            <Row style={{ flexWrap: 'wrap', gap: 4 }}>
              {CHAT_REACTIONS.filter((r) => item.reactions[r]?.length).map((r) => (
                <View
                  key={r}
                  style={{
                    backgroundColor: colors.field,
                    borderRadius: 12,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <T v="small">
                    {r} {item.reactions[r]?.length}
                  </T>
                </View>
              ))}
            </Row>
          ) : null}
        </Pressable>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.deep, paddingTop: insets.top }}>
      <Header title={title} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {page.isPending ? (
          <View style={{ padding: space.lg }}>
            <ListSkeleton rows={6} />
          </View>
        ) : page.isError && !latest.length ? (
          <Notice tone="bad">Could not load this conversation. Pull back and try again.</Notice>
        ) : (
          <FlatList
            data={[...messages].reverse()}
            inverted
            keyExtractor={(m) => String(m.id)}
            renderItem={render}
            contentContainerStyle={{ padding: space.lg, flexGrow: 1 }}
            ListEmptyComponent={
              <View style={{ flex: 1, justifyContent: 'center', transform: [{ scaleY: -1 }] }}>
                <Empty title="No messages yet" pip="hello">
                  Say hello and start the conversation.
                </Empty>
              </View>
            }
            ListHeaderComponent={send.isPending ? <Sending body={send.variables.body} /> : undefined}
            ListFooterComponent={
              hasMore ? (
                <Button
                  label="Load earlier messages"
                  variant="ghost"
                  loading={loadingOlder}
                  onPress={() => void loadOlder()}
                />
              ) : undefined
            }
          />
        )}
        {refusal ? (
          <View style={{ padding: space.lg, paddingBottom: Math.max(insets.bottom, space.lg) }}>
            <Notice>{refusal}</Notice>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: colors.panel,
              paddingBottom: Math.max(insets.bottom, space.md),
              borderTopWidth: 1,
              borderTopColor: colors.rim,
            }}
          >
            {replyTo ? (
              <Row style={{ padding: space.md, paddingBottom: 0 }}>
                <T v="small" numberOfLines={1} style={{ flex: 1 }}>
                  Replying to {replyTo.author.name}: {replyTo.body}
                </T>
                <IconButton icon="close" label="Cancel reply" onPress={() => setReplyTo(null)} />
              </Row>
            ) : null}
            <View style={{ flexDirection: 'row', gap: space.sm, padding: space.md, alignItems: 'flex-end' }}>
              <TextInput
                accessibilityLabel="Message"
                value={draft}
                onChangeText={setDraft}
                placeholder="Write a message"
                placeholderTextColor={colors.rim}
                selectionColor={colors.gold}
                multiline
                maxLength={500}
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
                tint={draft.trim() ? colors.gold : colors.rim}
                onPress={submit}
              />
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
