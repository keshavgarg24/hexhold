<script lang="ts">
  import Loader from '../Loader.svelte';
  import { type Castle, PUBLIC_ROOM_ID } from '@hexhold/shared';
  import { api } from '../../state/api';
  import { game } from '../../state/game.svelte';
  import { currentRoom, enterRoom } from '../../state/socket';
  import { HOME_ZOOM, closePanel, flyTo, ui } from '../../state/ui.svelte';
  import PlaceSearch from '../search/PlaceSearch.svelte';

  let castles = $state.raw<Castle[] | null>(null);
  if (game.self) void api.castles().then((found) => (castles = found)).catch(() => (castles = []));

  function visit(castle: Castle) {
    if (currentRoom() !== castle.roomId) enterRoom(castle.roomId);
    flyTo(castle.cell, HOME_ZOOM);
    closePanel();
  }

  function findMe() {
    closePanel();
    ui.locating = true;
  }
</script>

{#if game.self}
  <h3>My castles</h3>
  <ul class="tile-list">
    {#each castles ?? [] as castle (castle.roomId)}
      <li>
        <strong>{castle.roomId === PUBLIC_ROOM_ID ? 'Public world' : castle.roomName}</strong>
        <small class="muted">{castle.lands} hexagons held</small>
        <button class="piece gold" onclick={() => visit(castle)}>Show on map</button>
      </li>
    {:else}
      <li class="muted">{#if castles}No castle yet. Found one on the map.{:else}<Loader label="Finding your castles" />{/if}</li>
    {/each}
  </ul>
{/if}

<h3>Start where you are</h3>
<p class="muted">Find yourself on the map and claim the land around you, with a choice of how private to be.</p>
<button class="piece gold" onclick={findMe}>Find me on the map</button>

<h3>Or find any place</h3>
<PlaceSearch />
