<script lang="ts">
  // Two small companions that stay out of the way: shared music, and Pip who answers questions.
  import { MUSIC_NAMES, PUBLIC_ROOM_ID, type RoomMusicState, parseMusic } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import Pip from '../brand/Pip.svelte';
  import { AMBIENT, type AmbientKind, playAmbient, setAmbientLevel, stopAmbient } from '../state/ambient';
  import { api } from '../state/api';
  import { companions } from '../state/companions.svelte';
  import { game } from '../state/game.svelte';
  import { stored } from '../state/session';

  const MINE = 'hexhold.myMusic';
  const open = $derived(companions.open);
  const close = () => (companions.open = null);
  let shared = $state.raw<RoomMusicState | null>(null);
  let own = $state(stored.get(MINE) ?? '');
  const SAVED = 'hexhold.playlists';
  const READY = [
    { name: 'Lo-fi beats', url: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn' },
    { name: 'Deep focus', url: 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ' },
    { name: 'Peaceful piano', url: 'https://open.spotify.com/playlist/37i9dQZF1DX4sWSpwq3LiO' },
  ];
  const readSaved = (): { name: string; url: string }[] => {
    try {
      const list = JSON.parse(stored.get(SAVED) ?? '[]');
      return Array.isArray(list) ? list.filter((p) => parseMusic(String(p?.url))) : [];
    } catch {
      return [];
    }
  };
  let saved = $state(readSaved());
  let name = $state('');
  const keep = () => stored.set(SAVED, JSON.stringify(saved));

  function save() {
    const track = parseMusic(link);
    if (!track) return void (problem = 'Paste a playlist or song link first.');
    saved = [{ name: name.trim() || `${MUSIC_NAMES[track.provider]} mix`, url: track.url }, ...saved.filter((p) => p.url !== track.url)].slice(0, 20);
    keep();
    name = '';
    link = '';
    problem = '';
  }

  const drop = (url: string) => {
    saved = saved.filter((p) => p.url !== url);
    keep();
  };

  function play(url: string) {
    own = url;
    stored.set(MINE, url);
  }
  let link = $state('');
  let problem = $state('');
  /** The room's player starts only once the listener asks, so nothing loads or plays by surprise. */
  let listening = $state(false);

  const roomId = $derived(game.room?.id ?? PUBLIC_ROOM_ID);
  const mine = $derived(own ? parseMusic(own) : null);
  const theirs = $derived(shared?.music ? parseMusic(shared.music.url) : null);
  const playing = $derived(mine ?? (listening ? theirs : null));
  let ambient = $state<AmbientKind | null>(null);
  let level = $state(0.4);
  function sound(kind: AmbientKind) {
    ambient = ambient === kind ? null : kind;
    if (ambient) playAmbient(ambient, level);
    else stopAmbient();
  }
  $effect(() => {
    companions.playing = !!playing || !!ambient;
  });

  /** Everything stops when this moment arrives. */
  let sleepAt = $state(0);
  function stopAll() {
    stopAmbient();
    ambient = null;
    listening = false;
    own = '';
    stored.set(MINE, null);
    sleepAt = 0;
  }
  $effect(() => {
    if (!sleepAt) return;
    const timer = setTimeout(stopAll, Math.max(0, sleepAt - Date.now()));
    return () => clearTimeout(timer);
  });
  const minutesLeft = $derived(sleepAt ? Math.max(1, Math.ceil((sleepAt - game.now) / 60_000)) : 0);

  $effect(() => {
    const room = roomId;
    const signedIn = !!game.self;
    void game.musicSignal;
    untrack(() => {
      if (!signedIn || room === PUBLIC_ROOM_ID) return void (shared = null);
      api
        .roomMusic(room)
        .then((state) => room === roomId && (shared = state))
        .catch(() => (shared = null));
    });
  });

  async function change(work: () => Promise<RoomMusicState>) {
    problem = '';
    try {
      shared = await work();
      link = '';
    } catch (failure) {
      problem = (failure as Error).message;
    }
  }

  function playForMe() {
    const track = parseMusic(link);
    if (!track) return void (problem = 'Use a YouTube, Spotify, Apple Music or SoundCloud link.');
    own = track.url;
    stored.set(MINE, own);
    link = '';
    problem = '';
  }

  function stopMine() {
    own = '';
    stored.set(MINE, null);
  }

  interface Line {
    mine: boolean;
    text: string;
    sources?: { id: string; title: string }[];
  }
  let lines = $state<Line[]>([{ mine: false, text: 'Hoot! I am Pip. Ask me anything about holdyour.space.' }]);
  let question = $state('');
  let thinking = $state(false);
  let log = $state<HTMLElement>();
  const STARTERS = ['How do I earn supplies?', 'How do I invite friends?', 'What do walls do?'];

  async function ask(text: string) {
    const asked = text.trim();
    if (!asked || thinking) return;
    const history = lines.slice(1).slice(-6).map((l) => ({ mine: l.mine, text: l.text.slice(0, 1200) }));
    lines.push({ mine: true, text: asked });
    question = '';
    thinking = true;
    try {
      const reply = await api.ask(asked, history);
      lines.push({ mine: false, text: reply.answer, sources: reply.sources });
    } catch (failure) {
      lines.push({ mine: false, text: (failure as Error).message });
    }
    thinking = false;
  }

  $effect(() => {
    void lines.length;
    void thinking;
    log?.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
  });
</script>

{#if open}
  <button class="scrim" aria-label="Close" onclick={close}></button>
{/if}

{#if companions.playing && !open}
  <div class="mini surface">
    <button class="link" onclick={() => (companions.open = 'music')}>♪ {ambient ? AMBIENT[ambient] : playing ? MUSIC_NAMES[playing.provider] : ''}</button>
    <button class="link" onclick={stopAll} aria-label="Stop all sound">■</button>
  </div>
{/if}

<!-- Kept in the page while closed, so closing the card does not stop the music. -->
<section class="card surface" class:shut={open !== 'music'} aria-label="Music" inert={open !== 'music'}>
  <header><strong>Music</strong><button class="link" onclick={close}>Close</button></header>
  {#if playing}
    <iframe
      title="{MUSIC_NAMES[playing.provider]} player"
      src={playing.embed}
      height={playing.height}
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
      referrerpolicy="strict-origin-when-cross-origin"
      loading="lazy"
    ></iframe>
    <small class="muted">{mine ? 'Only you hear this.' : `Chosen for the room by ${shared?.music?.setBy}.`}</small>
  {:else if theirs}
    <button class="piece gold" onclick={() => (listening = true)}>Listen with the room ({MUSIC_NAMES[theirs.provider]})</button>
  {:else}
    <p class="muted">Nothing is playing. Paste a link from YouTube, Spotify, Apple Music or SoundCloud.</p>
  {/if}
  <form onsubmit={(e) => (e.preventDefault(), playForMe())}>
    <input bind:value={link} maxlength="300" placeholder="Paste a music link" aria-label="Music link" inputmode="url" />
    <div class="row">
      <button class="piece" disabled={!link.trim()}>Play for me</button>
      {#if shared?.canChange}
        <button type="button" class="piece gold" disabled={!link.trim()} onclick={() => change(() => api.setRoomMusic(roomId, link.trim()))}>Play for the room</button>
      {/if}
    </div>
  </form>
  <div class="row">
    {#if mine}<button class="link" onclick={stopMine}>Stop my music</button>{/if}
    {#if listening && !mine}<button class="link" onclick={() => (listening = false)}>Stop listening</button>{/if}
    {#if shared?.canChange && shared.music}<button class="link" onclick={() => change(() => api.setRoomMusic(roomId, ''))}>Stop for the room</button>{/if}
  </div>
  <h3>Ambient sounds</h3>
  <div class="row">
    {#each Object.entries(AMBIENT) as [kind, label] (kind)}
      <button class="piece" aria-pressed={ambient === kind} onclick={() => sound(kind as AmbientKind)}>{label}</button>
    {/each}
  </div>
  {#if ambient}<label class="check">Volume <input type="range" min="0.05" max="1" step="0.05" bind:value={level} oninput={() => setAmbientLevel(level)} /></label>{/if}

  <h3>Sleep timer{sleepAt ? `: stops in ${minutesLeft} min` : ''}</h3>
  <div class="row">
    {#each [15, 25, 50] as minutes (minutes)}<button class="piece" onclick={() => (sleepAt = Date.now() + minutes * 60_000)}>{minutes} min</button>{/each}
    {#if sleepAt}<button class="link" onclick={() => (sleepAt = 0)}>Cancel</button>{/if}
  </div>

  <h3>My playlists</h3>
  <div class="save">
    <input bind:value={name} maxlength="40" placeholder="Name for the link above" aria-label="Playlist name" />
    <button class="piece" onclick={save} disabled={!link.trim()}>Save</button>
  </div>
  <ul class="lists">
    {#each [...saved, ...READY] as list (list.url)}
      <li>
        <button class="pick" aria-pressed={own === list.url} onclick={() => play(list.url)}>▶ {list.name}</button>
        {#if shared?.canChange}<button class="link" onclick={() => change(() => api.setRoomMusic(roomId, list.url))}>For room</button>{/if}
        {#if saved.some((p) => p.url === list.url)}<button class="link" aria-label="Remove {list.name}" onclick={() => drop(list.url)}>Remove</button>{/if}
      </li>
    {/each}
  </ul>
  {#if shared?.canSetAccess}
    <label class="check"><input type="checkbox" checked={shared.everyone} onchange={(e) => change(() => api.setMusicAccess(roomId, e.currentTarget.checked))} /> Everyone here may change the music</label>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</section>

{#if open === 'ask'}
  <section class="card surface" aria-label="Ask Pip">
    <header><span class="who"><Pip size={44} mood={thinking ? 'think' : 'hello'} /><strong>Pip, your guide</strong></span><button class="link" onclick={close}>Close</button></header>
    <div class="log" bind:this={log} aria-live="polite">
      {#each lines as line, i (i)}
        <p class="bubble" class:mine={line.mine}>{line.text}</p>
        {#each line.sources ?? [] as source (source.id)}
          <a class="source" href="/guide#{source.id}" target="_blank" rel="noopener">Read: {source.title}</a>
        {/each}
      {/each}
      {#if thinking}<p class="bubble">Pip is thinking…</p>{/if}
    </div>
    {#if lines.length === 1}
      <div class="row">{#each STARTERS as starter (starter)}<button class="piece" onclick={() => ask(starter)}>{starter}</button>{/each}</div>
    {/if}
    <form class="send" onsubmit={(e) => (e.preventDefault(), void ask(question))}>
      <input bind:value={question} maxlength="300" placeholder="Ask in your own words" aria-label="Your question" />
      <button class="piece gold" disabled={!question.trim() || thinking}>Ask</button>
    </form>
  </section>
{/if}

<style>
  /* One companion at a time, in a drawer above the map and everything on it. */
  .scrim { position: fixed; inset: 0; z-index: 29; border: 0; background: rgb(4 18 29 / 0.55); cursor: default; }
  .card {
    position: fixed;
    right: 12px;
    bottom: 12px;
    z-index: 30;
    width: min(390px, calc(100vw - 24px));
    max-height: min(640px, calc(100dvh - 72px));
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
  }
  .card > * { flex: none; }
  .card.shut { visibility: hidden; pointer-events: none; left: -9999px; right: auto; }
  @media (max-width: 760px) {
    .card { left: 0; right: 0; bottom: 0; width: auto; border-radius: 20px 20px 0 0; max-height: 86dvh; padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
  }
  .mini { position: fixed; z-index: 14; left: 50%; translate: -50% 0; top: calc(var(--banner, 0px) + 6px); display: flex; gap: 10px; align-items: center; border-radius: 99px; padding: 4px 14px; font-size: 0.78rem; white-space: nowrap; }
  header { display: flex; justify-content: space-between; align-items: center; }
  .who { display: flex; align-items: center; gap: 8px; }
  iframe { width: 100%; border: 0; border-radius: 12px; }
  form { display: grid; gap: 8px; }
  h3 { font-size: 0.8rem; color: var(--mist); }
  .send, .save { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; }
  .check { display: flex; gap: 8px; align-items: center; font-size: 0.82rem; }
  .lists { list-style: none; display: grid; gap: 6px; }
  .lists li { display: flex; align-items: center; gap: 8px; background: var(--panel-raised); border-radius: 11px; padding: 4px 10px 4px 4px; }
  .pick { flex: 1; min-width: 0; text-align: left; border: 0; background: none; padding: 7px 8px; cursor: pointer; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .pick[aria-pressed='true'] { color: var(--gold); font-weight: 800; }
  .card .log { flex: 1 1 auto; min-height: 160px; max-height: 360px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
  .bubble { align-self: flex-start; max-width: 88%; background: var(--field); border-radius: 16px 16px 16px 4px; padding: 9px 13px; white-space: pre-line; font-size: 0.88rem; }
  .bubble.mine { align-self: flex-end; background: var(--gold); color: #25180a; border-radius: 16px 16px 4px 16px; }
  .source { font-size: 0.76rem; }
</style>
