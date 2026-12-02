<script lang="ts">
  import { untrack } from 'svelte';
  import Pip from '../brand/Pip.svelte';
  import { duration } from '../state/format';
  import { game } from '../state/game.svelte';
  import { presence } from '../state/presence.svelte';

  const left = $derived(game.checkDue ? game.checkDue - game.now : 0);
  let handled = 0;
  let button = $state<HTMLButtonElement>();

  $effect(() => {
    const due = game.checkDue;
    if (due && due !== handled) {
      handled = due;
      untrack(() => void presence.arrived());
    }
  });
  $effect(() => {
    void presence.watch();
  });
  // Cleared once it has run out; the server has already recorded it as missed.
  $effect(() => {
    if (game.checkDue && left <= 0) game.checkDue = null;
  });
  $effect(() => {
    button?.focus();
  });
</script>

{#if game.checkDue && left > 0}
  <div class="surface check" role="alertdialog" aria-labelledby="check-title" aria-describedby="check-about">
    <Pip mood="wave" size={70} />
    <div>
      <h2 id="check-title">Still focusing?</h2>
      <p id="check-about">A presence check. Answer within {duration(left)} so this time counts as verified.</p>
      <button bind:this={button} class="piece gold" disabled={presence.answering} onclick={() => presence.answer()}>I’m here</button>
    </div>
  </div>
{/if}

<style>
  .check { display: flex; flex: none; gap: 12px; align-items: center; padding: 12px 16px; width: min(420px, 100%); border: 3px solid var(--gold); }
  .check :global(svg) { flex: none; }
  h2 { font: 800 1.2rem var(--display); }
  p { font-size: 0.84rem; margin: 3px 0 8px; }
</style>
