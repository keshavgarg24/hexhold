<script lang="ts">
  import type { RoomSummary } from '@hexhold/shared';
  import { closePanel, ui } from '../state/ui.svelte';

  let { room }: { room: RoomSummary } = $props();

  function begin() {
    ui.brush = { terrain: 'mountain', size: 2, edits: new Map(room.map.edits) };
    ui.selected = null;
    closePanel();
  }
</script>

{#if !ui.brush}
  <button class="piece" onclick={begin}>Paint this map</button>
{/if}
