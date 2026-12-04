import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMusic, parseRoomLink } from '../src/music';

test('known music links become official players', () => {
  assert.equal(
    parseMusic('https://youtu.be/jfKfPfyJRdk')?.embed,
    'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk',
  );
  assert.equal(parseMusic('https://music.youtube.com/watch?v=jfKfPfyJRdk')?.provider, 'youtube');
  assert.equal(
    parseMusic('https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn?si=x')?.embed,
    'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn',
  );
  assert.equal(parseMusic('https://music.apple.com/us/album/name/123456')?.provider, 'apple');
  assert.equal(parseMusic('https://soundcloud.com/someone/a-song')?.provider, 'soundcloud');
});

test('anything else is refused', () => {
  for (const bad of [
    'javascript:alert(1)',
    'http://youtu.be/jfKfPfyJRdk',
    'https://evil.com/watch?v=jfKfPfyJRdk',
    'https://youtube.com.evil.com/watch?v=jfKfPfyJRdk',
    'https://user@youtube.com/watch?v=jfKfPfyJRdk',
    'https://youtube.com/watch?v="><script>',
    'not a link',
  ]) {
    assert.equal(parseMusic(bad), null, bad);
  }
});

test('room links open a room or an invite', () => {
  assert.deepEqual(parseRoomLink('/r/r_abc-123'), { room: 'r_abc-123' });
  assert.deepEqual(parseRoomLink('/join/abcd2345'), { code: 'ABCD2345' });
  assert.equal(parseRoomLink('/r/../etc'), null);
});
