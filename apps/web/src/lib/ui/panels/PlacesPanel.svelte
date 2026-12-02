<script lang="ts">
  import { closePanel, ui } from '../../state/ui.svelte';
  import PlaceSearch from '../search/PlaceSearch.svelte';

  function findMe() {
    closePanel();
    ui.locating = true;
  }
</script>

<h3>Start where you are</h3>
<p class="muted">Find yourself on the map and claim the land around you, with a choice of how private to be.</p>
<button class="piece gold" onclick={findMe}>Find me on the map</button>

<h3>Or find any place</h3>
<PlaceSearch />
