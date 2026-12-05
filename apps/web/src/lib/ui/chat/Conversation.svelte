<script lang="ts">
  import Loader from '../Loader.svelte';
  import { BUILT_IN_EMOTES, CHAT_EDIT_MS, CHAT_MAX, CHAT_REACTIONS, type ChatMessage, type Emote } from '@hexhold/shared';
  import { tick, untrack } from 'svelte';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { chatState } from '../../state/chat.svelte';
  import { ago } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { send } from '../../state/socket';
  import { openPanel } from '../../state/ui.svelte';
  import MessageText from './MessageText.svelte';

  let draft = $state('');
  let editing = $state<ChatMessage | null>(null);
  /** The message whose actions are showing. */
  let chosen = $state<number | null>(null);
  let reporting = $state<number | null>(null);
  let busy = $state(false);
  let picking = $state(false);
  let emotes = $state<Emote[]>([]);
  let log = $state<HTMLElement>();
  let input = $state<HTMLTextAreaElement>();
  let pinned = true;

  const page = $derived(chatState.page);
  const waiting = $derived(chatState.pending.filter((p) => p.channel === chatState.active));
  const mine = $derived(game.self?.gameId ?? '');
  const announcement = $derived(
    game.room && chatState.active === `room:${game.room.id}` ? game.room.announcement : '',
  );

  // @ followed by a few letters offers the people who have spoken here.
  const wanted = $derived(/(?:^|\s)@([\p{L}\p{N}_]{0,24})$/u.exec(draft)?.[1] ?? null);
  const suggestions = $derived.by(() => {
    if (wanted === null || !page) return [];
    const names = new Set(page.messages.map((m) => m.author.name));
    names.delete(game.me?.name ?? '');
    return [...names].filter((n) => n.toLowerCase().startsWith(wanted.toLowerCase())).slice(0, 5);
  });

  function mention(name: string) {
    draft = draft.replace(/@[\p{L}\p{N}_]{0,24}$/u, `@${name} `);
    input?.focus();
  }

  // New messages scroll into view only for someone already reading the end.
  $effect(() => {
    void page?.messages.at(-1)?.id;
    void waiting.length;
    untrack(() => {
      if (pinned) void tick().then(() => log?.scrollTo({ top: log.scrollHeight }));
    });
  });

  function scrolled() {
    if (log) pinned = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  }

  async function run(work: () => Promise<unknown>) {
    busy = true;
    try {
      await work();
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }

  function submit(event?: SubmitEvent) {
    event?.preventDefault();
    const body = draft.trim();
    if (!body) return;
    if (editing) {
      const message = editing;
      if (busy) return;
      void run(async () => {
        await chatState.edit(message, body);
        editing = null;
        draft = '';
      });
      return;
    }
    pinned = true;
    draft = '';
    chatState.post(body).catch((failure: Error) => {
      // Nothing typed is lost: it goes back in the box unless something new is there.
      draft ||= body;
      game.notify(failure.message, 'bad');
    });
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (suggestions.length && wanted !== null && wanted.length) mention(suggestions[0]!);
      else submit();
    } else if (event.key === 'Escape') {
      editing = null;
      chatState.replyTo = null;
      draft = '';
    }
  }

  function startEdit(message: ChatMessage) {
    editing = message;
    chatState.replyTo = null;
    draft = message.body;
    chosen = null;
    input?.focus();
  }

  function reply(message: ChatMessage) {
    chatState.replyTo = message;
    editing = null;
    chosen = null;
    input?.focus();
  }

  function showEmotes() {
    picking = !picking;
    if (picking) api.me().then((me) => (emotes = me.emotes)).catch(() => {});
  }

  /** Performed on the map, where people looking at your area see it. */
  function perform(emote: Emote) {
    const channel = chatState.active?.startsWith('team:') ? 'banner' : 'local';
    send({ type: 'emote', emote: $state.snapshot(emote), channel });
    picking = false;
  }

  const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
</script>

{#if announcement}<p class="announcement"><strong>Announcement</strong> {announcement}</p>{/if}
{#if page?.pins.length}
  <details class="pins">
    <summary>{page.pins.length} pinned</summary>
    {#each page.pins as pin (pin.id)}
      <div><strong>{pin.author.name}</strong> <MessageText text={pin.body} />
        {#if page.canModerate}<button class="link" onclick={() => run(() => chatState.pin(pin, false))}>Unpin</button>{/if}
      </div>
    {/each}
  </details>
{/if}

<ol class="log" bind:this={log} onscroll={scrolled} role="log" aria-live="polite" aria-busy={chatState.loading}>
  {#if page?.more}<li class="center"><button class="link" onclick={() => run(() => chatState.older())}>Show earlier messages</button></li>{/if}
  {#each page?.messages ?? [] as message (message.id)}
    {@const own = message.author.gameId === mine}
    <li class:own class:chosen={chosen === message.id}>
      <button class="face" onclick={() => openPanel('profile', message.author.gameId)} aria-label="Profile of {message.author.name}">
        <Avatar avatar={message.author.avatar} size={30} />
      </button>
      <div class="bubble" style:--cloth={message.author.color}>
        <header>
          <strong>{message.author.name}</strong>
          {#if message.role}<span class="role">{message.role === 'owner' ? 'Owner' : 'Mod'}</span>{/if}
          <time title={new Date(message.at).toLocaleString()}>{game.now - message.at < 86_400_000 ? time(message.at) : ago(message.at, game.now)}</time>
        </header>
        {#if message.replyTo}<blockquote><strong>{message.replyTo.name}</strong> {message.replyTo.excerpt}</blockquote>{/if}
        {#if message.removed}<p class="gone">Message removed</p>
        {:else if message.hidden && !message.body}<p class="gone">Hidden after reports, waiting for a moderator</p>
        {:else}
          <MessageText text={message.body} me={game.me?.name ?? ''} />
          {#if message.hidden}<p class="gone">Reported by several people. Only moderators see it.</p>{/if}
        {/if}
        {#if message.editedAt && !message.removed}<small>edited</small>{/if}
        <div class="reactions">
          {#each Object.entries(message.reactions) as [reaction, people] (reaction)}
            <button aria-pressed={people.includes(mine)} onclick={() => run(() => chatState.react(message, reaction as (typeof CHAT_REACTIONS)[number]))}>{reaction} {people.length}</button>
          {/each}
          {#if !message.removed}
            <button class="more" aria-expanded={chosen === message.id} aria-label="Message actions" onclick={() => ((chosen = chosen === message.id ? null : message.id), (reporting = null))}>⋯</button>
          {/if}
        </div>
        {#if chosen === message.id && !message.removed}
          <div class="actions">
            <div class="quick" role="group" aria-label="React">
              {#each CHAT_REACTIONS as reaction (reaction)}
                <button onclick={() => ((chosen = null), run(() => chatState.react(message, reaction)))}>{reaction}</button>
              {/each}
            </div>
            <button class="link" onclick={() => reply(message)}>Reply</button>
            {#if own && game.now - message.at < CHAT_EDIT_MS}<button class="link" onclick={() => startEdit(message)}>Edit</button>{/if}
            {#if own || page?.canModerate}<button class="link" onclick={() => ((chosen = null), run(() => chatState.remove(message)))}>Remove</button>{/if}
            {#if page?.canModerate}<button class="link" onclick={() => ((chosen = null), run(() => chatState.pin(message, !message.pinned)))}>{message.pinned ? 'Unpin' : 'Pin'}</button>{/if}
            {#if !own}
              {#if reporting === message.id}
                {#each [['spam', 'Spam'], ['abuse', 'Abuse'], ['impersonation', 'Impersonation'], ['other', 'Other']] as const as [reason, label] (reason)}
                  <button class="link" onclick={() => ((chosen = null), run(async () => { await api.chatReport(message.id, reason); game.notify('Reported. Thank you.', 'good'); }))}>{label}</button>
                {/each}
              {:else}<button class="link" onclick={() => (reporting = message.id)}>Report</button>{/if}
            {/if}
          </div>
        {/if}
      </div>
    </li>
  {:else}
    {#if !waiting.length}
      <li class="center muted">{#if chatState.loading}<Loader label="Gathering the chatter" />{:else}No messages yet. Say the first thing.{/if}</li>
    {/if}
  {/each}
  {#each waiting as item (item.key)}
    <li class="own waiting">
      <div class="bubble"><p>{item.body}</p><small>Sending</small></div>
    </li>
  {/each}
</ol>

<p class="typing" aria-live="polite">
  {#if chatState.typing.length}{chatState.typing.slice(0, 3).join(', ')} {chatState.typing.length === 1 ? 'is' : 'are'} typing{/if}
</p>

{#if page?.refusal}
  <p class="refusal">{page.refusal}</p>
{:else}
  <form onsubmit={submit}>
    {#if chatState.replyTo || editing}
      <p class="context">
        {editing ? 'Editing your message' : `Replying to ${chatState.replyTo?.author.name}`}
        <button type="button" class="link" onclick={() => ((editing = null), (chatState.replyTo = null), (draft = ''))}>Cancel</button>
      </p>
    {/if}
    {#if suggestions.length}
      <div class="suggest">
        {#each suggestions as name (name)}<button type="button" class="piece" onclick={() => mention(name)}>@{name}</button>{/each}
      </div>
    {/if}
    {#if picking && game.me}
      <div class="emotes">
        {#each [...BUILT_IN_EMOTES, ...emotes] as emote, i (i)}
          <button type="button" onclick={() => perform(emote)} title={emote.name} aria-label={emote.name}><Avatar avatar={game.me.avatar} {emote} size={38} /></button>
        {/each}
      </div>
    {/if}
    <div class="quickbar" role="group" aria-label="Add an emoji">
      {#each ['😀', '😂', '🔥', '👏', '💪', '🎯', '☕', '❤️'] as emoji (emoji)}
        <button type="button" onclick={() => ((draft += emoji), input?.focus())}>{emoji}</button>
      {/each}
      <small title="**bold**, *italic*, `code`, ||spoiler||">**bold** ||spoiler||</small>
    </div>
    <div class="compose">
      <button class="piece" type="button" aria-pressed={picking} onclick={showEmotes} title="Perform an emote on the map">Emote</button>
      <textarea bind:this={input} bind:value={draft} onkeydown={keys} oninput={() => chatState.sendTyping()} maxlength={CHAT_MAX} rows="1" placeholder={page?.slowSeconds ? `Message (every ${page.slowSeconds}s)` : 'Message'} aria-label="Message"></textarea>
      <button class="piece gold" type="submit" disabled={(editing !== null && busy) || !draft.trim()}>{editing ? 'Save' : 'Send'}</button>
    </div>
    {#if draft.length > CHAT_MAX - 80}<small>{CHAT_MAX - draft.length} characters left</small>{/if}
  </form>
{/if}

<style>
  .announcement { background: var(--gold); color: var(--deep); border-radius: 10px; padding: 7px 10px; font-size: 0.8rem; overflow-wrap: anywhere; }
  .pins { background: var(--field); border-radius: 10px; padding: 6px 10px; font-size: 0.8rem; max-height: 110px; overflow-y: auto; }
  .log { list-style: none; overflow-y: auto; overscroll-behavior: contain; display: grid; align-content: start; gap: 8px; min-height: 0; flex: 1; padding-right: 4px; }
  li { display: grid; grid-template-columns: auto 1fr; gap: 7px; align-items: start; content-visibility: auto; contain-intrinsic-size: auto 60px; }
  li.chosen { content-visibility: visible; }
  .center { display: block; text-align: center; }
  .face { border: 0; background: none; padding: 0; cursor: pointer; line-height: 0; }
  li.own { grid-template-columns: 1fr; justify-items: end; padding-left: 34px; }
  li.own .face { display: none; }
  .bubble { justify-self: start; max-width: 100%; background: var(--panel-raised); border-left: 3px solid var(--cloth); border-radius: 6px 16px 16px 16px; padding: 7px 11px; font-size: 0.88rem; line-height: 1.4; min-width: 0; overflow-wrap: anywhere; box-shadow: 0 1px 2px rgb(0 0 0 / 0.25); }
  li.own .bubble { justify-self: end; background: #28607f; border-left: 0; border-radius: 16px 6px 16px 16px; }
  li.waiting .bubble { opacity: 0.65; }
  header { display: flex; gap: 6px; align-items: baseline; }
  header strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .role { background: var(--gold); color: var(--deep); border-radius: 99px; padding: 0 6px; font-size: 0.64rem; font-weight: 800; }
  time { margin-left: auto; color: var(--mist); font-size: 0.68rem; white-space: nowrap; }
  blockquote { border-left: 3px solid var(--mist); padding-left: 7px; color: var(--mist); font-size: 0.76rem; margin: 3px 0; overflow-wrap: anywhere; }
  .gone { color: var(--mist); font-size: 0.76rem; }
  small { color: var(--mist); font-size: 0.68rem; }
  .reactions { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
  .reactions button { border: 1px solid transparent; background: var(--field); border-radius: 99px; padding: 0 7px; cursor: pointer; font-size: 0.76rem; }
  .reactions button[aria-pressed='true'] { border-color: var(--gold); }
  .reactions .more { background: none; color: var(--mist); font-weight: 800; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 5px; font-size: 0.76rem; }
  .quick { display: flex; flex-wrap: wrap; gap: 2px; width: 100%; }
  .quick button { border: 0; background: var(--field); border-radius: 7px; padding: 3px 6px; cursor: pointer; }
  .typing { min-height: 1.1em; font-size: 0.72rem; color: var(--mist); }
  .refusal { background: var(--field); border-radius: 10px; padding: 9px; font-size: 0.82rem; }
  form { display: grid; gap: 6px; }
  .context { font-size: 0.76rem; color: var(--mist); display: flex; justify-content: space-between; }
  .suggest { display: flex; flex-wrap: wrap; gap: 5px; }
  .suggest .piece { padding: 4px 8px; font-size: 0.76rem; }
  .emotes { display: flex; flex-wrap: wrap; gap: 4px; max-height: 120px; overflow-y: auto; }
  .emotes button { border: 0; background: var(--panel-raised); border-radius: 8px; padding: 3px; cursor: pointer; }
  .quickbar { display: flex; align-items: center; gap: 2px; overflow-x: auto; scrollbar-width: none; }
  .quickbar button { border: 0; background: none; border-radius: 8px; padding: 2px 5px; cursor: pointer; font-size: 1rem; }
  .quickbar button:hover { background: var(--panel-raised); }
  .quickbar small { margin-left: auto; white-space: nowrap; padding-left: 8px; }
  .compose { display: grid; grid-template-columns: auto 1fr auto; gap: 6px; align-items: end; }
  textarea { resize: none; field-sizing: content; max-height: 110px; min-height: 42px; border-radius: 20px; padding: 10px 14px; min-width: 0; }
  @media (max-width: 760px) { textarea { font-size: 16px; } .compose .piece { min-height: 42px; } }
</style>
