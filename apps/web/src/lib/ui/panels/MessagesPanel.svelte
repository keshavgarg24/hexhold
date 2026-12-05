<script lang="ts">
  import Loader from '../Loader.svelte';
  import type { Conversation } from '@hexhold/shared';
  import { api } from '../../state/api';
  import { ago } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';

  let list = $state<Conversation[] | null>(null);
  let error = $state('');

  $effect(() => {
    void game.inbox;
    api
      .conversations()
      .then((found) => {
        list = found;
        game.unread = found.reduce((sum, c) => sum + c.unread, 0);
      })
      .catch((failure: Error) => (error = failure.message));
  });
</script>

{#if error}<p class="problem" role="alert">{error}</p>{/if}
<ul class="tile-list">
  {#each list ?? [] as conversation (conversation.with.gameId)}
    <li>
      <button onclick={() => openPanel('thread', conversation.with.gameId)}>
        <span class="flag" style:background={conversation.with.color}></span>
        <span class="text">
          <strong>{conversation.with.name}</strong>
          <small>{conversation.last.from === game.self?.gameId ? 'You: ' : ''}{conversation.last.body}</small>
          <small>{ago(conversation.last.at, game.now)}</small>
        </span>
        {#if conversation.unread}<b>{conversation.unread}</b>{/if}
      </button>
    </li>
  {:else}
    <li class="muted">{#if list}No messages yet. Open a player’s profile to start one.{:else}<Loader label="Fetching letters" />{/if}</li>
  {/each}
</ul>
<button class="piece" onclick={() => openPanel('people')}>Find someone to message</button>

<style>
  li button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .flag {
    flex: none;
    width: 10px;
    align-self: stretch;
    border-radius: 4px;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: grid;
  }

  small {
    color: var(--mist);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  b {
    background: var(--danger);
    color: #26070a;
    border-radius: 99px;
    padding: 1px 8px;
  }
</style>
