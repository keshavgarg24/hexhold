<script lang="ts">
  import { type DirectMessage, MESSAGE_MAX, type PlayerSummary } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import { api } from '../../state/api';
  import { ago } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';
  import PlayerRow from '../PlayerRow.svelte';

  let { gameId }: { gameId: string } = $props();

  let other = $state<PlayerSummary | null>(null);
  let messages = $state<DirectMessage[]>([]);
  let refusal = $state<string | null>(null);
  let draft = $state('');
  let error = $state('');
  let sending = $state('');

  async function load() {
    try {
      const thread = await api.thread(gameId);
      other = thread.with;
      messages = thread.messages;
      refusal = thread.refusal;
      game.unread = (await api.conversations()).reduce((sum, c) => sum + c.unread, 0);
    } catch (failure) {
      error = (failure as Error).message;
    }
  }

  $effect(() => {
    const incoming = game.inbox;
    untrack(() => {
      if (!incoming || incoming.from === gameId || !other) void load();
    });
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    sending = body;
    draft = '';
    try {
      messages = [...messages, await api.send(gameId, body)];
      error = '';
    } catch (failure) {
      draft ||= body;
      error = (failure as Error).message;
    } finally {
      sending = '';
    }
  }

  const pinToEnd = (node: HTMLElement) => {
    void messages.length;
    void sending;
    node.scrollTop = node.scrollHeight;
  };
</script>

<button class="link" onclick={() => openPanel('messages')}>All messages</button>
{#if other}<PlayerRow player={other} />{/if}

<ol role="log" {@attach pinToEnd}>
  {#each messages as message (message.id)}
    <li class:mine={message.from === game.self?.gameId}>
      <p>{message.body}</p>
      <time>{ago(message.at, game.now)}</time>
    </li>
  {:else}
    {#if !sending}<li class="muted">No messages yet.</li>{/if}
  {/each}
  {#if sending}<li class="mine"><p>{sending}</p><time>Sending</time></li>{/if}
</ol>

{#if error}<p class="problem" role="alert">{error}</p>{/if}
{#if refusal}
  <p class="muted">{refusal}</p>
{:else if other}
  <form onsubmit={submit}>
    <input bind:value={draft} maxlength={MESSAGE_MAX} placeholder="Write a message" aria-label="Message" />
    <button class="piece gold" disabled={!!sending || !draft.trim()}>Send</button>
  </form>
{/if}

<style>
  ol {
    list-style: none;
    display: grid;
    align-content: start;
    gap: 7px;
    max-height: 48dvh;
    overflow-y: auto;
  }

  li {
    justify-self: start;
    max-width: 85%;
    background: var(--panel-raised);
    border-radius: 4px 12px 12px 12px;
    padding: 7px 11px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .mine {
    justify-self: end;
    background: var(--bone);
    color: var(--deep);
    border-radius: 12px 4px 12px 12px;
  }

  time {
    font-size: 0.66rem;
    opacity: 0.65;
  }

  form {
    display: flex;
    gap: 7px;
  }
</style>
