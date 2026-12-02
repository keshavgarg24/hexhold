<script lang="ts">
  import { MAX_MAP_EDITS, TERRAIN, TERRAIN_ORDER, type Terrain } from '@hexhold/shared';
  import { api } from '../state/api';
  import { game } from '../state/game.svelte';
  import { ui } from '../state/ui.svelte';

  let busy = $state(false);
  const label = (t: Terrain) => (t === 'ocean' ? 'Sea' : t === 'lake' ? 'Lake' : TERRAIN[t].label);

  async function save() {
    if (!ui.brush || !game.room) return;
    busy = true;
    try {
      await api.paintRoom(game.room.id, [...ui.brush.edits] as [string, Terrain][]);
      ui.brush = null;
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }
</script>

{#if ui.brush}
  <section class="surface" aria-label="Map painter">
    <label class="field">Brush
      <select value={ui.brush.terrain} onchange={(e) => ui.brush && (ui.brush = { ...ui.brush, terrain: e.currentTarget.value })}>
        {#each TERRAIN_ORDER as terrain (terrain)}<option value={terrain}>{label(terrain)}</option>{/each}
      </select>
    </label>
    <label class="field">Brush
      <select value={ui.brush.size} onchange={(e) => ui.brush && (ui.brush = { ...ui.brush, size: Number(e.currentTarget.value) })}>
        {#each [[1, 'Small (7 hexagons)'], [2, 'Medium (19)'], [4, 'Large (61)'], [8, 'Huge (217)']] as const as [size, label] (size)}
          <option value={size}>{label}</option>
        {/each}
      </select>
    </label>
    <p class="muted">Zoom in and tap to paint. {ui.brush.edits.size.toLocaleString()} of {MAX_MAP_EDITS.toLocaleString()} painted.</p>
    <div class="row">
      <button class="piece gold" disabled={busy || ui.brush.edits.size > MAX_MAP_EDITS} onclick={save}>Save map</button>
      <button class="piece" onclick={() => ui.brush && (ui.brush = { ...ui.brush, edits: new Map() })}>Clear all</button>
      <button class="link" onclick={() => (ui.brush = null)}>Cancel</button>
    </div>
  </section>
{/if}

<style>
  section {
    overflow-y: auto;
    padding: 12px;
    display: grid;
    gap: 8px;
    align-content: start;
  }
</style>
