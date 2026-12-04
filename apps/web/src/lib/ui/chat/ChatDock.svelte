<script lang="ts">
  import { untrack } from 'svelte';
  import { alerts } from '../../state/alerts.svelte';
  import { chatState } from '../../state/chat.svelte';
  import { ago } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';
  import Conversation from './Conversation.svelte';

  // Reloaded on signing in, on changing room, and after reconnecting.
  $effect(() => {
    void game.self?.id;
    void game.room?.id;
    void game.banner?.id;
    if (game.status !== 'online') return;
    untrack(() => {
      void chatState.refresh().then(() => {
        if (chatState.open && chatState.active) void chatState.show(chatState.active);
      });
    });
  });

  const groups = $derived([
    { title: 'Your rooms and banners', list: chatState.channels.filter((c) => !c.id.startsWith('lounge:')).sort((a, b) => b.lastAt - a.lastAt) },
    { title: 'Lounges, open to everyone', list: chatState.channels.filter((c) => c.id.startsWith('lounge:')) },
  ]);
  const total = $derived(chatState.unread + game.unread);

  function toggle(open: boolean) {
    chatState.open = open;
    if (open) {
      alerts.ask();
      if (chatState.active) void chatState.show(chatState.active);
      else void chatState.refresh();
    }
  }
</script>

<div class="chat" class:open={chatState.open} data-tour="chat">
  {#if chatState.open}
    <section class="surface" aria-label="Chat">
      <header>
        {#if chatState.active}
          <button class="back" onclick={() => chatState.back()} aria-label="All conversations">‹</button>
          <span><strong>{chatState.current?.name ?? 'Conversation'}</strong><small>{chatState.current?.about ?? ''}</small></span>
        {:else}
          <span><strong>Chat</strong><small>Rooms, banners, lounges and direct messages</small></span>
        {/if}
        <button class="sound" aria-pressed={alerts.on} onclick={() => alerts.set(!alerts.on)} title="Message tone and notifications">{alerts.on ? 'Sound on' : 'Sound off'}</button>
        <button class="close" onclick={() => toggle(false)} aria-label="Close chat">×</button>
      </header>
      {#if chatState.error}<p class="problem" role="alert">{chatState.error}</p>{/if}

      {#if chatState.active}
        <Conversation />
      {:else}
        <div class="list">
          <button class="row" onclick={() => (openPanel('messages'), toggle(false))}>
            <span><strong>Direct messages</strong><small>Private, between you and one person</small></span>
            {#if game.unread}<b>{game.unread}</b>{/if}
          </button>
          {#each groups as group (group.title)}
            {#if group.list.length}
              <h3>{group.title}</h3>
              {#each group.list as channel (channel.id)}
                <button class="row" onclick={() => chatState.show(channel.id)}>
                  <span><strong>{channel.name}</strong><small>{channel.about}{channel.lastAt ? `, ${ago(channel.lastAt, game.now)}` : ''}</small></span>
                  {#if channel.unread}<b>{channel.unread >= 99 ? '99+' : channel.unread}</b>{/if}
                </button>
              {/each}
            {/if}
          {/each}
          <p class="muted">Join or create a room to get its own channel. Blocked people never appear for you.</p>
        </div>
      {/if}
    </section>
  {:else}
    <button class="piece toggle" onclick={() => toggle(true)}>Chat{#if total}<b>{total > 99 ? '99+' : total}</b>{/if}</button>
  {/if}
</div>

<style>
  .chat { display: flex; flex-direction: column; justify-content: flex-end; max-width: 100%; }
  .chat.open { flex: 1 1 0; min-height: 0; width: 100%; }
  section { flex: 1 1 0; min-height: 0; width: 100%; max-height: 680px; padding: 10px; display: flex; flex-direction: column; gap: 7px; }
  header { display: flex; gap: 8px; align-items: center; }
  header span { display: grid; min-width: 0; flex: 1; }
  header strong { font: 800 1.1rem var(--display); }
  small { color: var(--mist); font-size: 0.72rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .close, .back { border: 0; background: none; font-size: 1.5rem; line-height: 1; cursor: pointer; padding: 0 4px; }
  .sound { border: 1px solid var(--mist); background: none; color: var(--mist); border-radius: 99px; padding: 2px 9px; font-size: 0.7rem; cursor: pointer; white-space: nowrap; }
  .sound[aria-pressed='true'] { border-color: var(--gold); color: var(--gold); }
  .list { overflow-y: auto; display: grid; align-content: start; gap: 6px; flex: 1; min-height: 0; }
  h3 { font-size: 0.78rem; color: var(--mist); margin-top: 6px; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; text-align: left; background: var(--panel-raised); border: 0; border-radius: 11px; padding: 9px 11px; cursor: pointer; }
  .row span { display: grid; min-width: 0; }
  b { margin-left: 7px; background: var(--danger); color: #26070a; border-radius: 99px; padding: 0 7px; font-size: 0.74rem; }

  /* On a phone an open chat is a screen of its own, above everything else. */
  @media (max-width: 760px) {
    .chat.open { position: fixed; inset: 0; z-index: 20; background: rgb(4 18 29 / 0.6); padding-top: 52px; }
    .chat.open section { max-height: none; border-radius: 18px 18px 0 0; padding-bottom: calc(10px + env(safe-area-inset-bottom)); }
  }
</style>
