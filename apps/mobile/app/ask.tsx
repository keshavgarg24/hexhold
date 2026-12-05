// Pip answers questions about the app, from the same guide the website shows.
import * as WebBrowser from 'expo-web-browser';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, type ScrollViewInstance, TextInput, View } from 'react-native';
import { ApiError, api } from '../src/api/client';
import { API_URL } from '../src/config';
import { useLayout } from '../src/lib/layout';
import { TOUCH, colors, fonts, radius, space } from '../src/theme';
import { Chip, Header, IconButton, Pip, Row, T } from '../src/ui';

interface Line {
  mine: boolean;
  text: string;
  sources?: { id: string; title: string }[];
}
const STARTERS = ['How do I earn supplies?', 'How do I invite friends?', 'What do walls do?'];

export default function Ask() {
  const { insets } = useLayout();
  const [lines, setLines] = useState<Line[]>([
    { mine: false, text: 'Hoot! I am Pip. Ask me anything about holdyour.space.' },
  ]);
  const [question, setQuestion] = useState('');
  const [thinking, setThinking] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  async function send(text: string) {
    const asked = text.trim();
    if (!asked || thinking) return;
    setLines((all) => [...all, { mine: true, text: asked }]);
    setQuestion('');
    setThinking(true);
    try {
      const reply = await api.ask(
        asked,
        lines
          .slice(1)
          .slice(-6)
          .map((l) => ({ mine: l.mine, text: l.text.slice(0, 1200) })),
      );
      setLines((all) => [...all, { mine: false, text: reply.answer, sources: reply.sources }]);
    } catch (failure) {
      const text = failure instanceof ApiError ? failure.message : 'I could not reach the nest. Try again.';
      setLines((all) => [...all, { mine: false, text }]);
    }
    setThinking(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.deep, paddingTop: insets.top }}>
      <Header title="Pip, your guide" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: space.lg, gap: space.md }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: 'center' }}>
            <Pip mood={thinking ? 'think' : 'wave'} size={110} />
          </View>
          {lines.map((line, i) => (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are only ever added at the end
              key={i}
              style={{ alignSelf: line.mine ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 4 }}
            >
              <View
                style={{
                  backgroundColor: line.mine ? colors.gold : colors.panel,
                  borderRadius: radius.lg,
                  padding: space.md,
                }}
              >
                <T style={{ color: line.mine ? colors.deep : colors.bone }}>{line.text}</T>
              </View>
              {line.sources?.map((source) => (
                <T
                  key={source.id}
                  v="small"
                  accessibilityRole="link"
                  style={{ color: colors.gold }}
                  onPress={() => void WebBrowser.openBrowserAsync(`${API_URL}/guide#${source.id}`)}
                >
                  Read: {source.title}
                </T>
              ))}
            </View>
          ))}
          {thinking ? <T v="small">Pip is thinking…</T> : null}
          {lines.length === 1 ? (
            <Row style={{ flexWrap: 'wrap' }}>
              {STARTERS.map((starter) => (
                <Chip key={starter} label={starter} selected={false} onPress={() => void send(starter)} />
              ))}
            </Row>
          ) : null}
        </ScrollView>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            padding: space.md,
            paddingBottom: Math.max(insets.bottom, space.md),
          }}
        >
          <TextInput
            accessibilityLabel="Your question"
            value={question}
            onChangeText={setQuestion}
            onSubmitEditing={() => void send(question)}
            placeholder="Ask in your own words"
            placeholderTextColor={colors.rim}
            maxLength={300}
            returnKeyType="send"
            style={{
              flex: 1,
              minHeight: TOUCH,
              backgroundColor: colors.field,
              borderRadius: radius.pill,
              borderWidth: 2,
              borderColor: colors.rim,
              paddingHorizontal: space.lg,
              color: colors.bone,
              fontFamily: fonts.body,
              fontSize: 16,
            }}
          />
          <IconButton
            icon="send"
            label="Ask"
            tint={question.trim() ? colors.gold : colors.rim}
            onPress={() => void send(question)}
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
