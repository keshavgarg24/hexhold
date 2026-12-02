<script lang="ts">
  import type { PlayerSummary, Post } from '@hexhold/shared';
  import { api } from '../../state/api';
  import { ago } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';
  import PlayerRow from '../PlayerRow.svelte';

  type Tab = 'find' | 'following' | 'followers' | 'feed' | 'blocked';

  let tab = $state<Tab>('find');
  let query = $state('');
  let results = $state<PlayerSummary[] | null>(null);
  let connections = $state<Awaited<ReturnType<typeof api.connections>> | null>(null);
  let feed = $state<Post[] | null>(null);
  let error = $state('');

  const fail = (failure: Error) => (error = failure.message);

  $effect(() => {
    const wanted = query.trim();
    if (!wanted) {
      results = null;
      return;
    }
    const timer = setTimeout(() => {
      api
        .search(wanted)
        .then((found) => {
          if (wanted === query.trim()) results = found;
          error = '';
        })
        .catch(fail);
    }, 300);
    return () => clearTimeout(timer);
  });

  function show(next: Tab) {
    tab = next;
    error = '';
    if (next === 'feed') api.feed().then((posts) => (feed = posts)).catch(fail);
    else if (next !== 'find') api.connections().then((c) => (connections = c)).catch(fail);
  }

  async function unblock(gameId: string) {
    await api.block(gameId, false).catch(fail);
    show('blocked');
  }
</script>

{#if game.self}
  <div class="row">
    <button class="piece gold" onclick={() => openPanel('banner')}>{game.banner ? `Banner: ${game.banner.name}` : 'Team up in a banner'}</button>
    <button class="piece" onclick={() => openPanel('standings')}>Standings</button>
  </div>
  <div class="row" role="group" aria-label="Lists">
    {#each [['find', 'Find'], ['following', 'Following'], ['followers', 'Followers'], ['feed', 'Feed'], ['blocked', 'Blocked']] as const as [id, label] (id)}
      <button class="piece" aria-pressed={tab === id} onclick={() => show(id)}>{label}</button>
    {/each}
  </div>
{/if}

{#if error}<p class="problem" role="alert">{error}</p>{/if}

{#if tab === 'find'}
  <label class="field">
    Search by name or game ID
    <input bind:value={query} placeholder="Name or HX-XXXX-XXXX" autocapitalize="off" spellcheck="false" />
  </label>
  <ul class="tile-list">
    {#each results ?? [] as player (player.gameId)}
      <li><PlayerRow {player} /></li>
    {:else}
      <li class="muted">{results ? 'Nobody by that name or ID.' : 'Every explorer has a unique name and game ID.'}</li>
    {/each}
  </ul>
{:else if tab === 'feed'}
  <ul class="tile-list">
    {#each feed ?? [] as post (post.id)}
      <li>
        <button class="link" onclick={() => openPanel('profile', post.author.gameId)}>{post.author.name}</button>
        <p class="body">{post.body}</p>
        <p class="muted">{ago(post.at)}</p>
      </li>
    {:else}
      <li class="muted">{feed ? 'Follow people to see their field notes here.' : 'Loading…'}</li>
    {/each}
  </ul>
{:else}
  <ul class="tile-list">
    {#each connections?.[tab] ?? [] as player (player.gameId)}
      <li>
        <PlayerRow {player}>
          {#if tab === 'blocked'}<button class="piece" onclick={() => unblock(player.gameId)}>Unblock</button>{/if}
        </PlayerRow>
      </li>
    {:else}
      <li class="muted">{connections ? 'Nobody here yet.' : 'Loading…'}</li>
    {/each}
  </ul>
{/if}

<style>
  .body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
