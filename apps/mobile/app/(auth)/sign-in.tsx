import { useState } from 'react';
import { ApiError, api } from '../../src/api/client';
import { useSession } from '../../src/state/session';
import { Button, Field, Header, Notice, Screen, T } from '../../src/ui';

export default function SignIn() {
  const [gameId, setGameId] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { token } = await api.signIn(gameId.trim(), key.trim());
      await useSession.getState().signedIn(token);
      // The router sends a signed-in player on from here by itself.
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<Header title="" />}
      footer={
        <Button label="Sign in" onPress={submit} loading={busy} disabled={!gameId.trim() || !key.trim()} />
      }
    >
      <T v="display">Welcome back</T>
      <T v="small">Use the game ID and recovery key you saved when you made your explorer.</T>
      <Field
        label="Game ID"
        value={gameId}
        onChangeText={setGameId}
        placeholder="HX-XXXX-XXXX"
        autoCapitalize="characters"
        autoCorrect={false}
        textContentType="username"
      />
      <Field
        label="Recovery key"
        value={key}
        onChangeText={setKey}
        secureTextEntry
        autoCapitalize="characters"
        autoCorrect={false}
        textContentType="password"
      />
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Screen>
  );
}
