import { SUPPORT_MESSAGE_MAX, SUPPORT_REASONS, type SupportReason } from '@hexhold/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, api } from '../src/api/client';
import { TOUCH, colors } from '../src/theme';
import { Button, CheckRow, Chip, Field, Header, Notice, Row, Screen, T, useHumanCheck } from '../src/ui';

export default function Report() {
  const [reason, setReason] = useState<SupportReason>('problem');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const check = useHumanCheck('support');

  async function send() {
    setState('sending');
    setError('');
    try {
      await api.support({
        reason,
        email: email.trim(),
        message: message.trim(),
        context: { cause: 'app', page: 'report' },
        turnstile: check.token,
      });
      setState('sent');
    } catch (failure) {
      check.reset();
      setState('idle');
      setError(
        failure instanceof ApiError && failure.status > 0 && failure.status < 500
          ? failure.message
          : 'We could not take your report just now. Try again in a few minutes.',
      );
    }
  }

  if (state === 'sent') {
    return (
      <Screen
        header={<Header title="Report" />}
        footer={<Button label="Close" onPress={() => router.back()} />}
      >
        <T v="display">Thank you</T>
        <T>Your report is saved. We will write to {email.trim()} if we need to.</T>
      </Screen>
    );
  }
  return (
    <Screen
      header={<Header title="Report a problem" />}
      footer={
        <Button
          label="Send"
          onPress={send}
          loading={state === 'sending'}
          disabled={!consent || !email.includes('@') || !message.trim() || !check.passed}
        />
      }
    >
      <Row style={{ flexWrap: 'wrap' }}>
        {(Object.keys(SUPPORT_REASONS) as SupportReason[]).map((r) => (
          <Chip key={r} label={SUPPORT_REASONS[r]} selected={reason === r} onPress={() => setReason(r)} />
        ))}
      </Row>
      <Field
        label="Your email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        maxLength={254}
      />
      <Field
        label="What happened?"
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={SUPPORT_MESSAGE_MAX}
        style={{ minHeight: 120, textAlignVertical: 'top', paddingTop: 12 }}
      />
      <CheckRow checked={consent} onChange={setConsent}>
        <T v="small" style={{ flex: 1, color: colors.bone }}>
          You may email me about this.
        </T>
      </CheckRow>
      {check.view}
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Screen>
  );
}
