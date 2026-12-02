<script lang="ts">
  import { game } from '../state/game.svelte';

  let { parchment = $bindable(false), taps = 0 }: { parchment?: boolean; taps?: number } = $props();

  const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  const TAPS_FOR_SHIP = 7;

  let progress = 0;
  let voyage = $state(0);
  let launched = 0;

  // The old code every explorer knows turns the world into an antique chart.
  function onkeydown(event: KeyboardEvent) {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    progress = key === CODE[progress] ? progress + 1 : key === CODE[0] ? 1 : 0;
    if (progress < CODE.length) return;
    progress = 0;
    parchment = !parchment;
    game.notify(parchment ? 'You unrolled an old chart.' : 'Back to the living map.', 'good');
  }

  $effect(() => {
    if (taps < TAPS_FOR_SHIP || taps - launched < TAPS_FOR_SHIP) return;
    launched = taps;
    voyage++;
    game.notify('Sail ho! A ghost ship crosses your chart.', 'good');
  });
</script>

<svelte:window onkeydowncapture={onkeydown} />

{#key voyage}
  {#if voyage}
    <svg class="ship" viewBox="0 0 120 100" aria-hidden="true">
      <path d="M12 66h96l-14 22H28z" fill="#7a5a38" />
      <path d="M18 72h84" stroke="#4b3521" stroke-width="3" />
      <path d="M58 66V8M30 66V28M88 66V26" stroke="#2b2018" stroke-width="3" />
      <path d="M60 14c22 6 24 28 0 40zM32 32c16 4 17 20 0 28zM90 30c17 4 18 22 0 30z" fill="#f8f1dc" opacity="0.92" />
      <path d="M58 8 38 13l20 6z" fill="#e5383b" />
      <path d="M4 92q10-8 20 0t20 0 20 0 20 0 20 0 14 0" fill="none" stroke="#c4ece8" stroke-width="3" />
    </svg>
  {/if}
{/key}

<style>
  .ship {
    position: fixed;
    bottom: 26vh;
    left: -160px;
    width: 140px;
    pointer-events: none;
    z-index: 7;
    animation: sail 14s linear forwards;
  }

  @keyframes sail {
    0% {
      translate: 0 0;
      rotate: -3deg;
    }
    25% {
      rotate: 3deg;
    }
    50% {
      rotate: -3deg;
    }
    75% {
      rotate: 3deg;
    }
    100% {
      translate: calc(100vw + 320px) 0;
      rotate: -3deg;
    }
  }
</style>
