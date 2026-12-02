<script lang="ts">
  import { ago, count } from '../state/format';
  import { game } from '../state/game.svelte';
  import { openPanel } from '../state/ui.svelte';
  import Dialog from './Dialog.svelte';

  const close = () => (game.away = null);
</script>

{#if game.away}
  {@const report = game.away}
  <Dialog title="While you were away" onclose={close}>
    <p class="muted">Since {ago(report.since, game.now)}.</p>
    <ul class="tile-list">
      {#each report.losses as loss (loss.name)}
        <li>{loss.name} took {count(loss.cells, 'cell')} from you.</li>
      {/each}
      {#if report.withered}
        <li>{count(report.withered, 'cut-off cell')} returned to the wild.</li>
      {/if}
    </ul>
    <div class="row">
      <button class="piece gold" onclick={close}>Back to the map</button>
      <button class="piece" onclick={() => (close(), openPanel('lifeline'))}>Check my supply</button>
    </div>
  </Dialog>
{/if}
