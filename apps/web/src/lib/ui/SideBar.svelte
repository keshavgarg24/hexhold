<script lang="ts">
  import { companions, toggle } from '../state/companions.svelte';
  import { game } from '../state/game.svelte';
  import { openPanel } from '../state/ui.svelte';
  import ViewSwitcher from './ViewSwitcher.svelte';

  const leader = $derived(game.leaderboard[0]);
</script>

<!-- Everything for finding and looking sits on the right, leaving the left to the name and the chat. -->
<nav class="side" aria-label="Find players and change the view">
  <button class="piece" onclick={() => openPanel('people')}>Find players</button>
  <button class="piece leader" onclick={() => openPanel('standings')}>
    {#if leader}<span style:background={leader.color}></span>{leader.name} leads{:else}Standings{/if}
  </button>
  <ViewSwitcher />
  <button class="piece" class:live={companions.playing} aria-pressed={companions.open === 'music'} onclick={() => toggle('music')}>♪ Music</button>
  <button class="piece gold" aria-pressed={companions.open === 'ask'} onclick={() => toggle('ask')}>Ask Pip</button>
</nav>

<style>
  .side { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: flex-start; align-content: flex-start; gap: 8px; max-width: 100%; max-height: 100%; min-height: 0; }
  .side > .piece { flex: none; }
  .live { outline: 2px solid var(--good); }
  .leader { display: inline-flex; align-items: center; gap: 6px; max-width: 200px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .leader span { flex: none; width: 10px; height: 10px; border-radius: 3px; }

  @media (max-width: 760px) {
    .side { flex-direction: column; flex-wrap: nowrap; align-items: flex-end; gap: 4px; }
    .side > .piece { padding: 6px 10px; font-size: 0.76rem; max-width: 42vw; }
    /* On a narrow screen the standings button gives way to the header beside it. */
    .leader { display: none; }
  }
</style>
