import { LOOKING_FOR, MESSAGE_POLICIES, PLAY_STYLES, type Profile } from '@hexhold/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, api } from '../api/client';
import { useSession } from '../state/session';
import type { SheetProps } from './Sheet';
import { toast } from './Toast';
import { Button, Chip, Field, Notice, Row, Segmented, Toggle } from './base';
import { T } from './text';

/** Edit what other players see on your profile, in one sheet. */
export function EditProfileSheet({ close }: SheetProps) {
  const me = useSession((s) => s.me);
  const client = useQueryClient();
  const [draft, setDraft] = useState<Profile | null>(me?.profile ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!draft) return null;
  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setDraft({ ...draft, [key]: value });
  const toggleLooking = (key: keyof typeof LOOKING_FOR) =>
    set(
      'lookingFor',
      draft.lookingFor.includes(key) ? draft.lookingFor.filter((k) => k !== key) : [...draft.lookingFor, key],
    );

  async function save() {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      await api.saveProfile(draft);
      await useSession.getState().refresh();
      await client.invalidateQueries({ queryKey: ['player'] });
      toast('Profile saved', 'good');
      close();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not save your profile.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field label="Motto" value={draft.motto} onChangeText={(v) => set('motto', v)} maxLength={80} />
      <Field
        label="About you"
        value={draft.about}
        onChangeText={(v) => set('about', v)}
        maxLength={600}
        multiline
      />
      <Row>
        <View style={{ flex: 1 }}>
          <Field
            label="Pronouns"
            value={draft.pronouns}
            onChangeText={(v) => set('pronouns', v)}
            maxLength={24}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Home base"
            value={draft.homeBase}
            onChangeText={(v) => set('homeBase', v)}
            maxLength={40}
          />
        </View>
      </Row>
      <Field
        label="Languages"
        value={draft.languages}
        onChangeText={(v) => set('languages', v)}
        maxLength={80}
      />
      <View style={{ gap: 8 }}>
        <T v="label">Play style</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {(Object.keys(PLAY_STYLES) as (keyof typeof PLAY_STYLES)[]).map((key) => (
            <Chip
              key={key}
              label={PLAY_STYLES[key]}
              selected={draft.playStyle === key}
              onPress={() => set('playStyle', draft.playStyle === key ? null : key)}
            />
          ))}
        </Row>
      </View>
      <View style={{ gap: 8 }}>
        <T v="label">Looking for</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {(Object.keys(LOOKING_FOR) as (keyof typeof LOOKING_FOR)[]).map((key) => (
            <Chip
              key={key}
              label={LOOKING_FOR[key]}
              selected={draft.lookingFor.includes(key)}
              onPress={() => toggleLooking(key)}
            />
          ))}
        </Row>
      </View>
      <View style={{ gap: 8 }}>
        <T v="label">Who can message you</T>
        <Segmented
          options={(Object.keys(MESSAGE_POLICIES) as (keyof typeof MESSAGE_POLICIES)[]).map((key) => ({
            key,
            label: MESSAGE_POLICIES[key],
          }))}
          value={draft.messagePolicy}
          onChange={(key) => set('messagePolicy', key)}
        />
      </View>
      <Toggle title="Show when I am online" value={draft.showOnline} onChange={(v) => set('showOnline', v)} />
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button label="Save profile" loading={busy} onPress={() => void save()} />
    </>
  );
}
