<script lang="ts">
  import { goHome } from '../state/actions';
  import { game } from '../state/game.svelte';
  import { ui } from '../state/ui.svelte';

  let { onzoom }: { onzoom: (step: number) => void } = $props();
</script>

<div class="tools" role="group" aria-label="Map controls" data-tour="tools">
  <button class="piece" onclick={() => onzoom(1)} aria-label="Zoom in">+</button>
  <button class="piece" onclick={() => onzoom(-1)} aria-label="Zoom out">−</button>
  <button class="piece" onclick={() => ui.globe++} aria-label="Show the whole globe" title="Whole globe">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c6 6 6 12 0 18M12 3c-6 6-6 12 0 18" /></svg>
  </button>
  <button
    class="piece locate"
    aria-pressed={ui.locating}
    onclick={() => (ui.locating = !ui.locating)}
    aria-label="Find me on the map"
    title="Find me"
    data-tour="locate"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.500" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3.500M12 18.500V22M2 12h3.500M18.500 12H22" /></svg>
  </button>
  {#if game.self}
    <button class="piece" onclick={goHome} disabled={!game.me?.capital} aria-label="Go to my capital" title="My capital">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V9l3 2V8l4-3 4 3v3l3-2v11zM10 20v-4h4v4" /></svg>
    </button>
    <button
      class="piece"
      aria-pressed={ui.flaring}
      onclick={() => (ui.flaring = !ui.flaring)}
      aria-label="Signal a place to others"
      title="Signal a place"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21V4l12 4-12 5" /></svg>
    </button>
  {/if}
</div>

<style>
  .tools {
    display: grid;
    gap: 7px;
    align-content: end;
  }

  button {
    width: 42px;
    height: 42px;
    padding: 0;
    display: grid;
    place-items: center;
    font-size: 1.35rem;
  }

  svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  /* A short window gets two columns, so the buttons never reach what is above them. */
  @media (max-height: 800px) {
    .tools {
      grid-template-columns: auto auto;
    }
  }

  @media (max-width: 760px) {
    .tools {
      gap: 5px;
    }

    button {
      width: 40px;
      height: 40px;
    }
  }
</style>
