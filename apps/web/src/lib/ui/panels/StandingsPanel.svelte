<script lang="ts">
  import { WONDERS, cellAt } from '@hexhold/shared';
  import { count, duration } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { flyTo, openPanel } from '../../state/ui.svelte';

  const visit = (lat: number, lng: number) => {
    const cell = cellAt(lat, lng);
    flyTo(cell);
  };
</script>

{#if game.season}
  <p class="muted">Season {game.season.number} ends in {duration(game.season.endsAt - game.now)}. The top three sides earn experience.</p>
{/if}
<ol class="tile-list">
  {#each game.leaderboard as entry, i (entry.side)}
    <li>
      <span class="rank">{i + 1}</span>
      <span class="flag" style:background={entry.color}></span>
      <span class="text">
        {#if entry.gameId}
          <button class="link" onclick={() => entry.gameId && openPanel('profile', entry.gameId)}>{entry.name}</button>
        {:else}
          <strong>{entry.name}</strong>
        {/if}
        <small>{entry.isBanner ? 'Banner, ' : ''}{count(entry.cells, 'cell')}, {count(entry.wonders, 'wonder')}</small>
      </span>
      <b>{entry.score.toLocaleString()}</b>
      {#if entry.capital}<button class="piece" onclick={() => entry.capital && flyTo(entry.capital)}>Map</button>{/if}
    </li>
  {:else}
    <li class="muted">Nobody holds land yet. The first capital leads.</li>
  {/each}
</ol>

<h3>Hall of fame</h3>
<ul class="tile-list">
  {#each game.history as result (result.season)}
    <li class="past">
      <strong>Season {result.season}</strong>
      <span>{result.winners.map((w, i) => `${i + 1}. ${w.name} (${w.score.toLocaleString()})`).join(', ')}</span>
    </li>
  {:else}
    <li class="muted">The first season is still being fought.</li>
  {/each}
</ul>

<h3>Wonders of the world</h3>
<p class="muted">Real places. Each one you hold and keep supplied raises your energy limit.</p>
<div class="row">
  {#each WONDERS as wonder (wonder.id)}
    <button class="chip wonder" onclick={() => visit(wonder.lat, wonder.lng)}>{wonder.name}</button>
  {/each}
</div>

<style>
  ol li {
    display: flex;
    align-items: center;
    gap: 9px;
  }

  .rank {
    width: 20px;
    font: 800 1.05rem var(--display);
    color: var(--gold);
  }

  .flag {
    flex: none;
    width: 12px;
    height: 30px;
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 75%, 0 100%);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    justify-items: start;
  }

  small {
    color: var(--mist);
  }

  b {
    font: 800 1.1rem var(--display);
    font-variant-numeric: tabular-nums;
  }

  .past {
    display: grid;
  }

  .wonder {
    border: 0;
    cursor: pointer;
  }
</style>
