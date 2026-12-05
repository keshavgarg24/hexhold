// A room's music, played by the streaming service's own player. No audio passes through our server.
import { MUSIC_NAMES, parseMusic } from '@hexhold/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ApiError, api } from '../api/client';
import { API_URL } from '../config';
import { type Playlist, READY_PLAYLISTS, savePlaylists, savedPlaylists } from '../lib/playlists';
import { colors, radius, space } from '../theme';
import { toast } from './Toast';
import { Button, Card, Field, ListRow, Row, Toggle } from './base';
import { T } from './text';

export function MusicCard({ roomId }: { roomId: string }) {
  const client = useQueryClient();
  const key = ['music', roomId];
  const music = useQuery({ queryKey: key, queryFn: () => api.roomMusic(roomId), refetchInterval: 30_000 });
  const [link, setLink] = useState('');
  const [saved, setSaved] = useState<Playlist[]>([]);
  const [name, setName] = useState('');
  useEffect(() => {
    void savedPlaylists().then(setSaved);
  }, []);
  const keep = (next: Playlist[]) => {
    setSaved(next);
    void savePlaylists(next);
  };
  const [own, setOwn] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const failed = (e: unknown) =>
    toast(e instanceof ApiError ? e.message : 'Could not change the music.', 'bad');
  const set = useMutation({
    mutationFn: (url: string) => api.setRoomMusic(roomId, url),
    onSuccess: (state) => {
      client.setQueryData(key, state);
      setLink('');
    },
    onError: failed,
  });
  const access = useMutation({
    mutationFn: (everyone: boolean) => api.setMusicAccess(roomId, everyone),
    onSuccess: (state) => client.setQueryData(key, state),
    onError: failed,
  });
  const state = music.data;
  const shared = state?.music ? parseMusic(state.music.url) : null;
  const mine = own ? parseMusic(own) : null;
  const playing = mine ?? (listening ? shared : null);
  const typed = parseMusic(link);

  return (
    <Card>
      <T v="title">Music</T>
      {playing ? (
        <>
          <View style={{ height: playing.height + 20, borderRadius: radius.md, overflow: 'hidden' }}>
            <WebView
              source={{
                html: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#143249"><iframe src="${playing.embed}" width="100%" height="${playing.height}" frameborder="0" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe></body>`,
                baseUrl: API_URL,
              }}
              originWhitelist={['https://*']}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              setSupportMultipleWindows={false}
              // The player stays a player: links inside it open in the real app or browser.
              onShouldStartLoadWithRequest={(request) => {
                if (Platform.OS !== 'ios' && request.isTopFrame === false) return true;
                if (request.url.startsWith(API_URL) || request.url === 'about:blank') return true;
                if (request.url === playing.embed) return true;
                void Linking.openURL(request.url);
                return false;
              }}
              style={{ backgroundColor: colors.panel }}
            />
          </View>
          <T v="small">{mine ? 'Only you hear this.' : `Chosen for the room by ${state?.music?.setBy}.`}</T>
          <Row>
            <Button
              label={`Open ${MUSIC_NAMES[playing.provider]}`}
              variant="secondary"
              onPress={() => void Linking.openURL(playing.url)}
              style={{ flex: 1 }}
            />
            <Button
              label="Stop"
              variant="ghost"
              onPress={() => {
                setOwn(null);
                setListening(false);
              }}
              style={{ flex: 1 }}
            />
          </Row>
        </>
      ) : shared ? (
        <Button
          label={`Listen with the room (${MUSIC_NAMES[shared.provider]})`}
          icon="musical-notes"
          onPress={() => setListening(true)}
        />
      ) : (
        <T v="small">Nothing is playing. Paste a YouTube, Spotify, Apple Music or SoundCloud link.</T>
      )}
      <Field
        label="Music link"
        value={link}
        onChangeText={setLink}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        maxLength={300}
        error={link && !typed ? 'That link is not from a supported service.' : undefined}
      />
      {typed ? (
        <>
          <Field label="Playlist name" value={name} onChangeText={setName} maxLength={40} />
          <Button
            label="Save to my playlists"
            variant="secondary"
            icon="bookmark"
            onPress={() => {
              keep(
                [
                  { name: name.trim() || `${MUSIC_NAMES[typed.provider]} mix`, url: typed.url },
                  ...saved.filter((p) => p.url !== typed.url),
                ].slice(0, 20),
              );
              setName('');
              setLink('');
            }}
          />
        </>
      ) : null}
      {[...saved, ...READY_PLAYLISTS].map((list) => (
        <ListRow
          key={list.url}
          icon="play-circle"
          title={list.name}
          detail={saved.some((p) => p.url === list.url) ? 'Hold to remove' : 'Ready made'}
          onPress={() => setOwn(list.url)}
          onLongPress={() => keep(saved.filter((p) => p.url !== list.url))}
        />
      ))}
      <View style={{ gap: space.sm }}>
        <Button
          label="Play for me"
          variant="secondary"
          disabled={!typed}
          onPress={() => {
            setOwn(typed?.url ?? null);
            setLink('');
          }}
        />
        {state?.canChange ? (
          <Button
            label="Play for the room"
            disabled={!typed}
            loading={set.isPending}
            onPress={() => set.mutate(link.trim())}
          />
        ) : null}
        {state?.canChange && state.music ? (
          <Button label="Stop for the room" variant="ghost" onPress={() => set.mutate('')} />
        ) : null}
      </View>
      {state?.canSetAccess ? (
        <Toggle
          title="Everyone may change the music"
          detail="Otherwise only the owner and moderators can."
          value={state.everyone}
          onChange={(on) => access.mutate(on)}
        />
      ) : null}
    </Card>
  );
}
