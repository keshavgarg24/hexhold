<script lang="ts">
  import { SUPPLY_LABELS, depotAllowance } from '@hexhold/shared';
  import { count, duration } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { flyTo, ui } from '../../state/ui.svelte';

  const total = $derived(game.network.supply.reduce((a, b) => a + b, 0));
  const COLORS = ['#ff7a4d', '#f5b841', '#c8d66a', '#7ce38b'];

  function show(cell: string) {
    flyTo(cell);
    ui.selected = cell;
    ui.panel = null;
  }
</script>

<p class="muted">
  Supply flows out from your capital{game.banner ? ' and your allies’ capitals' : ''}. Rough ground drains it, rivers and short sea lanes carry it further, and depots top it up.
</p>

{#if !total}
  <p>Found a capital and take some land to see your supply network.</p>
{:else}
  <div class="bar" aria-hidden="true">
    {#each game.network.supply as amount, level (level)}
      <i style:flex-grow={amount} style:background={COLORS[level]}></i>
    {/each}
  </div>
  <ul class="legend">
    {#each [3, 2, 1, 0] as level (level)}
      <li><span style:background={COLORS[level]}></span>{SUPPLY_LABELS[level]}<b>{game.network.supply[level]}</b></li>
    {/each}
  </ul>
  <p class="muted">Well supplied land is harder to take. Cut-off land costs a rival 1 energy.</p>

  {#if game.network.nextWither}
    <p class="problem">
      Cut-off land returns to the wild in {duration(game.network.nextWither - game.now)}. Reconnect it to save it.
    </p>
  {/if}

  <h3>Weak points</h3>
  <ul class="tile-list">
    {#each game.network.chokepoints as point (point.cell)}
      <li>
        <span>Losing this cell would cut off {count(point.stranded, 'other')}.</span>
        <button class="piece" onclick={() => show(point.cell)}>Show</button>
      </li>
    {:else}
      <li class="muted">No single cell can split your territory badly. Well built.</li>
    {/each}
  </ul>
{/if}

{#if game.self}
  <h3>Depots</h3>
  <p>
    {game.self.depots.length} of {depotAllowance(game.rules, game.self.stats.cells)} in use. Each costs {game.rules.depotCost} energy, and you
    earn another slot every {game.rules.cellsPerDepot} cells. A depot on a coast is a harbour that sails much farther.
  </p>
{/if}

<style>
  .bar {
    display: flex;
    height: 16px;
    border-radius: 6px;
    overflow: hidden;
    background: var(--field);
  }

  .legend {
    list-style: none;
    display: grid;
    gap: 4px;
  }

  .legend li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .legend span {
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }

  .legend b {
    margin-left: auto;
  }

  .tile-list li:not(.muted) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
</style>
