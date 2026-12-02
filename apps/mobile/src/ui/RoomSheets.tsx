import {
  PURPOSES,
  PURPOSE_IDS,
  type PurposeId,
  VERIFICATIONS,
  VISIBILITIES,
  type Verification,
  type Visibility,
} from '@hexhold/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, api } from '../api/client';
import type { SheetProps } from './Sheet';
import { toast } from './Toast';
import { Button, Chip, Field, Notice, Row } from './base';
import { T } from './text';

/** Make a room: what it is for, its name, who can come in, and how time is checked. */
export function CreateRoomSheet({ close }: SheetProps) {
  const client = useQueryClient();
  const [purpose, setPurpose] = useState<PurposeId>('study');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [verification, setVerification] = useState<Verification>('checked');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setBusy(true);
    setError('');
    try {
      const room = await api.createRoom({
        name: name.trim(),
        description: description.trim(),
        purpose,
        visibility,
        verification,
        map: { base: { kind: 'earth' }, edits: [] },
        rules: { ...PURPOSES[purpose].rules },
      });
      await client.invalidateQueries({ queryKey: ['rooms'] });
      toast(`${room.name} is ready`, 'good');
      close();
      router.push({ pathname: '/rooms/[id]', params: { id: room.id } });
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not create the room. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <View style={{ gap: 8 }}>
        <T v="label">What is it for</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {PURPOSE_IDS.map((id) => (
            <Chip
              key={id}
              label={PURPOSES[id].name}
              selected={purpose === id}
              onPress={() => setPurpose(id)}
            />
          ))}
        </Row>
        <T v="small">{PURPOSES[purpose].tagline}</T>
      </View>
      <Field label="Name" value={name} onChangeText={setName} maxLength={40} />
      <Field
        label="Description"
        value={description}
        onChangeText={setDescription}
        maxLength={300}
        multiline
      />
      <View style={{ gap: 8 }}>
        <T v="label">Who can join</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {(Object.keys(VISIBILITIES) as Visibility[]).map((key) => (
            <Chip
              key={key}
              label={VISIBILITIES[key].name}
              selected={visibility === key}
              onPress={() => setVisibility(key)}
            />
          ))}
        </Row>
        <T v="small">{VISIBILITIES[visibility].about}</T>
      </View>
      <View style={{ gap: 8 }}>
        <T v="label">How time is checked</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {(Object.keys(VERIFICATIONS) as Verification[]).map((key) => (
            <Chip
              key={key}
              label={VERIFICATIONS[key].name}
              selected={verification === key}
              onPress={() => setVerification(key)}
            />
          ))}
        </Row>
        <T v="small">{VERIFICATIONS[verification].about}</T>
      </View>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button
        label="Create room"
        icon="add-circle"
        loading={busy}
        disabled={name.trim().length < 3}
        onPress={() => void create()}
      />
    </>
  );
}

/** Join by invite code. */
export function JoinCodeSheet({ close }: SheetProps) {
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function join() {
    setBusy(true);
    setError('');
    try {
      const room = await api.joinRoom(code);
      await client.invalidateQueries({ queryKey: ['rooms'] });
      toast(room.isMember ? `You joined ${room.name}` : `Request sent to ${room.name}`, 'good');
      close();
      if (room.isMember) router.push({ pathname: '/rooms/[id]', params: { id: room.id } });
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'That code did not work.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Field
        label="Invite code"
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        maxLength={8}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        error={error}
        hint="Whoever runs the room can share it with you."
      />
      <Button label="Join room" loading={busy} disabled={code.length < 8} onPress={() => void join()} />
    </>
  );
}
