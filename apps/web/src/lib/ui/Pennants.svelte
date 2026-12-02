<script lang="ts">
  import { inkOn } from '../state/format';
  import { game } from '../state/game.svelte';
  import { openPanel } from '../state/ui.svelte';

  const leaders = $derived(game.leaderboard.slice(0, 5));
  const mine = (side: string) => side === game.me?.bannerId || side === game.me?.id;
</script>

{#if leaders.length}
  <nav aria-label="Leading banners" data-tour="standings">
    <div class="pole" aria-hidden="true"></div>
    <ol>
      {#each leaders as entry, place (entry.side)}
        <li>
          <button
            class:mine={mine(entry.side)}
            style:--cloth={entry.color}
            style:--ink-on={inkOn(entry.color)}
            style:--place={place}
            onclick={() => openPanel('standings')}
            aria-label="Rank {place + 1}: {entry.name}, {entry.score} points. Open standings."
          >
            <span class="rank">{place + 1}</span>
            <span class="score">{entry.score.toLocaleString()}</span>
            <span class="name">{entry.name}</span>
          </button>
        </li>
      {/each}
    </ol>
  </nav>
{/if}

<style>
  nav {
    --width: 64px;
    --gap: 7px;
    position: relative;
    flex: none;
    padding: 2px 12px 0;
  }

  /* One rod, exactly as wide as the pennants it carries, with a knob at each end. */
  .pole {
    position: absolute;
    top: 0;
    left: -10px;
    right: -10px;
    height: 9px;
    border-radius: 5px;
    background: linear-gradient(#a47b4e, var(--wood) 55%, #4b3521);
    box-shadow: 0 3px 6px rgb(3 20 32 / 0.4);
    z-index: 1;
  }

  .pole::before,
  .pole::after {
    content: '';
    position: absolute;
    top: -3px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--gold);
    box-shadow: inset -2px -3px 0 var(--gold-deep);
  }

  .pole::before {
    left: -8px;
  }

  .pole::after {
    right: -8px;
  }

  ol {
    display: grid;
    grid-template-columns: repeat(5, var(--width));
    grid-auto-flow: column;
    grid-auto-columns: var(--width);
    gap: var(--gap);
    list-style: none;
    align-items: start;
    padding-top: 6px;
  }

  button {
    width: 100%;
    /* Each rank hangs one even step shorter than the one above it. */
    height: calc(136px - var(--place) * 11px);
    display: grid;
    grid-template-rows: auto 1fr auto;
    justify-items: center;
    padding: 7px 5px 24px;
    border: 0;
    background: var(--cloth);
    color: var(--ink-on);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 17px), 0 100%);
    cursor: pointer;
    transition: translate 0.2s;
  }

  button:hover {
    translate: 0 4px;
  }

  button.mine {
    box-shadow:
      inset 4px 0 0 var(--gold),
      inset -4px 0 0 var(--gold);
  }

  .rank {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--deep);
    color: var(--bone);
    font: 800 0.72rem/20px var(--display);
  }

  .score {
    align-self: center;
    font: 800 1.12rem/1 var(--display);
    font-variant-numeric: tabular-nums;
  }

  .name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.68rem;
    font-weight: 700;
  }

  @media (max-width: 1360px) {
    nav {
      --width: 50px;
      --gap: 5px;
    }

    .score {
      font-size: 0.9rem;
    }
  }
</style>
