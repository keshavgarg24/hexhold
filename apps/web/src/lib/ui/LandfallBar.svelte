<script lang="ts">
  import { findLandfall } from '../state/actions';
  import { game } from '../state/game.svelte';
  import { flyTo, openPanel, ui } from '../state/ui.svelte';

  let asking = $state(false);

  $effect(() => {
    if (game.landfall) asking = false;
  });

  function ask() {
    asking = true;
    findLandfall();
    setTimeout(() => (asking = false), 6000);
  }

  function show(cell: string) {
    flyTo(cell);
    ui.selected = cell;
  }
</script>

{#if !ui.selected && !ui.panel && !ui.brush}
  <section class="surface" data-tour="landfall" aria-label="Choose where to start">
    <p><strong>Choose where to start.</strong> Tap any wild hexagon twice, let Landfall suggest, or begin where you are.</p>
    <button class="piece" onclick={() => openPanel('places')}>My location or a town</button>
    <button class="piece gold" onclick={ask} disabled={asking}>
      {asking ? 'Searching the world' : game.landfall ? 'Suggest others' : 'Find me a place'}
    </button>
    {#if game.landfall}
      <ol class="tile-list">
        {#each game.landfall as option, i (option.cell)}
          <li>
            <button onclick={() => show(option.cell)}>
              <b>{i + 1}</b>
              <span>{option.reasons.join('. ') || 'A fair place to begin'}</span>
            </button>
          </li>
        {:else}
          <li>No suggestion this time. Pick any wild hexagon.</li>
        {/each}
      </ol>
    {/if}
  </section>
{/if}

<style>
  section {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px;
    display: grid;
    gap: 10px;
    align-content: start;
    font-size: 0.88rem;
  }

  li button {
    display: flex;
    gap: 10px;
    text-align: left;
    background: none;
    border: 0;
    cursor: pointer;
    width: 100%;
  }

  b {
    flex: none;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: var(--gold);
    color: var(--deep);
    text-align: center;
  }
</style>
