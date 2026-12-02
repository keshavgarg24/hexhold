<script lang="ts">
  import { count, duration } from '../state/format';
  import { game } from '../state/game.svelte';
  import Logo from '../brand/Logo.svelte';
  import Wordmark from '../brand/Wordmark.svelte';

  let { oncrest }: { oncrest: () => void } = $props();
</script>

<header class="surface">
  <button class="crest" onclick={oncrest} aria-label="holdyour.space crest">
    <Logo size={50} flag={game.me?.color} />
  </button>
  <div>
    <h1><Wordmark height={29} /></h1>
    {#if game.season}
      <p class="season">{game.isPublic || !game.room ? `Season ${game.season.number}` : game.room.name} ends in <strong>{duration(game.season.endsAt - game.now)}</strong></p>
    {/if}
    <p class="presence">
      <span class="lamp" class:off={game.status !== 'online'}></span>
      {#if game.status === 'online'}
        {count(game.online, 'player')} online{game.watching ? `, ${game.watching} watching` : ''}
      {:else}
        Reconnecting
      {/if}
    </p>
  </div>
</header>

<style>
  header {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 9px 16px 9px 9px;
    max-width: 100%;
    min-width: 0;
  }

  .crest {
    border: 0;
    background: none;
    cursor: pointer;
    line-height: 0;
    border-radius: 10px;
  }

  h1 {
    font: 800 1.85rem/1 var(--display);
    letter-spacing: -0.02em;
  }

  p {
    font-size: 0.8rem;
    margin-top: 2px;
  }

  strong {
    font-variant-numeric: tabular-nums;
    color: var(--gold);
  }

  header > div {
    min-width: 0;
  }

  .season {
    max-width: 280px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .presence {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--mist);
  }

  .lamp {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--good);
  }

  .lamp.off {
    background: var(--danger);
  }

  @media (max-width: 760px) {
    header {
      padding: 6px 10px 6px 6px;
      gap: 7px;
    }

    .crest :global(svg) {
      width: 36px;
      height: 36px;
    }

    h1 :global(.wordmark) {
      font-size: 22px !important;
    }

    p {
      font-size: 0.7rem;
    }
  }
</style>
