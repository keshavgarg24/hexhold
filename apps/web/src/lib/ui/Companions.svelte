<script lang="ts">
  // Two small companions that stay out of the way: shared music, and Pip who answers questions.
  import { MUSIC_NAMES, PUBLIC_ROOM_ID, type RoomMusicState, parseMusic } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import Pip from '../brand/Pip.svelte';
  import { api } from '../state/api';
  import { game } from '../state/game.svelte';
  import { stored } from '../state/session';

  const MINE = 'hexhold.myMusic';
  let open = $state<'music' | 'ask' | null>(null);
  let shared = $state.raw<RoomMusicState | null>(null);
  let own = $state(stored.get(MINE) ?? '');
  let link = $state('');
  let problem = $state('');
  /** The room's player starts only once the listener asks, so nothing loads or plays by surprise. */
  let listening = $state(false);

  const roomId = $derived(game.room?.id ?? PUBLIC_ROOM_ID);
  const mine = $derived(own ? parseMusic(own) : null);
  const theirs = $derived(shared?.music ? parseMusic(shared.music.url) : null);
  const playing = $derived(mine ?? (listening ? theirs : null));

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
    lines.push({ mine: true, text: asked });
    question = '';
    thinking = true;
    try {
      const reply = await api.ask(asked);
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

<nav class="launch" aria-label="Music, guide and help">
  <button class="piece" aria-pressed={open === 'music'} class:live={!!playing} onclick={() => (open = open === 'music' ? null : 'music')} aria-label="Music">♪</button>
  <button class="piece" aria-pressed={open === 'ask'} onclick={() => (open = open === 'ask' ? null : 'ask')} aria-label="Ask Pip">?</button>
  <a class="piece" href="/guide" target="_blank" rel="noopener" aria-label="Open the guide">Guide</a>
  <a class="piece" href="https://github.com/keshavgarg24/hexhold/releases/latest" target="_blank" rel="noopener" title="Android app: coming soon to the Play Store. Download it here until then.">App</a>
</nav>

<!-- Kept in the page while closed, so closing the card does not stop the music. -->
<section class="card surface" class:shut={open !== 'music'} aria-label="Music" inert={open !== 'music'}>
  <header><strong>Music</strong><button class="link" onclick={() => (open = null)}>Close</button></header>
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
  {#if shared?.canSetAccess}
    <label class="check"><input type="checkbox" checked={shared.everyone} onchange={(e) => change(() => api.setMusicAccess(roomId, e.currentTarget.checked))} /> Everyone here may change the music</label>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</section>

{#if open === 'ask'}
  <section class="card surface" aria-label="Ask Pip">
    <header><span class="who"><Pip size={44} mood={thinking ? 'think' : 'hello'} /><strong>Pip, your guide</strong></span><button class="link" onclick={() => (open = null)}>Close</button></header>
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
      <input bind:value={question} maxlength="200" placeholder="Ask in your own words" aria-label="Your question" />
      <button class="piece gold" disabled={!question.trim() || thinking}>Ask</button>
    </form>
  </section>
{/if}

<style>
  .launch {
    position: fixed;
    left: max(8px, env(safe-area-inset-left));
    top: 42%;
    z-index: 5;
    display: grid;
    gap: 8px;
  }
  .launch .piece { width: 46px; padding: 8px 0; text-align: center; text-decoration: none; font-size: 0.8rem; font-weight: 800; }
  /* On narrow screens a row under the chat button keeps clear of the cards below. */
  @media (max-width: 900px) {
    .launch { top: 264px; display: flex; left: auto; right: max(8px, env(safe-area-inset-right)); }
  }
  .live { outline: 2px solid var(--good); }
  .card {
    position: fixed;
    left: max(62px, env(safe-area-inset-left));
    bottom: 16px;
    z-index: 6;
    width: min(360px, calc(100vw - 74px));
    max-height: min(560px, calc(100dvh - 32px));
    overflow-y: auto;
    display: grid;
    gap: 9px;
    padding: 12px;
  }
  .card.shut { visibility: hidden; pointer-events: none; left: -9999px; }
  header { display: flex; justify-content: space-between; align-items: center; }
  .who { display: flex; align-items: center; gap: 6px; }
  iframe { width: 100%; border: 0; border-radius: 12px; }
  form { display: grid; gap: 7px; }
  .send { grid-template-columns: 1fr auto; }
  .row { display: flex; flex-wrap: wrap; gap: 7px; }
  .check { display: flex; gap: 8px; align-items: center; font-size: 0.82rem; }
  .log { display: grid; gap: 7px; max-height: 300px; overflow-y: auto; align-content: start; }
  .bubble { background: var(--field); border-radius: 12px 12px 12px 3px; padding: 8px 11px; white-space: pre-line; font-size: 0.86rem; justify-self: start; }
  .bubble.mine { background: var(--gold); color: #25180a; border-radius: 12px 12px 3px 12px; justify-self: end; }
  .source { font-size: 0.76rem; }
</style>
