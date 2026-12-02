<script lang="ts">
  import { CELL_AREA_KM2, CELL_SPACING_KM, TERRAIN, distance, startingLand } from '@hexhold/shared';
  import { cellToLatLng } from 'h3-js';
  import { onMount } from 'svelte';
  import { act, flare } from '../state/actions';
  import { count } from '../state/format';
  import { game } from '../state/game.svelte';
  import { LocateError, nearestCity, nearestLand, position, privateSpot } from '../state/locate';
  import { send } from '../state/socket';
  import { flyTo, openPanel, ui } from '../state/ui.svelte';
  import { worldData } from '../state/world.svelte';

  let stage = $state<'ask' | 'finding' | 'found'>(ui.here ? 'found' : 'ask');
  let problem = $state('');
  let accuracy = $state(0);
  let privacy = $state<'private' | 'exact'>('private');
  let spot = $state<string | null>(null);
  let confirming = $state(false);

  const here = $derived(ui.here);
  const nearby = $derived(here ? nearestCity(here.lat, here.lng) : null);
  const hasCapital = $derived(!!game.me?.capital);
  const toCapital = $derived(
    here && game.me?.capital ? Math.round(distance(here.cell, game.me.capital) * CELL_SPACING_KM) : 0,
  );
  const startSize = $derived.by(() => {
    void game.revision;
    void worldData.revision;
    return spot ? startingLand(game.atlas, spot, game.rules, (c) => game.cells.has(c) && !game.isMine(c)).length : 0;
  });

  async function find() {
    stage = 'finding';
    problem = '';
    try {
      const coords = await position();
      const cell = await nearestLand(coords.latitude, coords.longitude);
      if (!cell) throw new LocateError('There is no land on this map near you. Search for a place instead.');
      accuracy = Math.round(coords.accuracy);
      const [lat, lng] = cellToLatLng(cell);
      ui.here = { lat, lng, cell };
      stage = 'found';
      await choose(privacy);
    } catch (failure) {
      stage = 'ask';
      problem = failure instanceof LocateError ? failure.message : 'The map around you did not load. Please try again.';
    }
  }

  /** Picks the hexagon a capital would go on, and shows the land it would claim. */
  async function choose(next: 'private' | 'exact') {
    privacy = next;
    confirming = false;
    if (!ui.here) return;
    spot = next === 'exact' ? ui.here.cell : await privateSpot(ui.here.cell);
    ui.settle = spot;
    flyTo(spot, 11);
  }

  function settle() {
    if (!spot) return;
    if (hasCapital) {
      if (send({ type: 'resettle', cell: spot })) close();
    } else {
      act(spot);
      close();
    }
  }

  function close() {
    ui.locating = false;
    ui.settle = null;
  }

  onMount(() => {
    ui.selected = null;
    ui.panel = null;
    if (ui.here) void choose(privacy);
    return () => (ui.settle = null);
  });
</script>

<section class="surface" aria-label="Find me on the map">
  <header>
    <h2>{stage === 'found' ? 'You are here' : 'Find yourself'}</h2>
    <button class="close" onclick={close} aria-label="Close">×</button>
  </header>

  {#if stage !== 'found'}
    <p>See your own corner of the world and claim the land around you.</p>
    <p class="muted">
      Your browser asks first. Your position stays on this device. Only the hexagon you choose to claim is ever sent.
    </p>
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <button class="piece gold" disabled={stage === 'finding'} onclick={find}>
      {stage === 'finding' ? 'Finding you' : 'Use my location'}
    </button>
    <button class="link" onclick={() => (close(), openPanel('places'))}>Search for a town instead</button>
  {:else if here}
    <p>
      {game.atlas.get(here.cell) ? TERRAIN[game.atlas.get(here.cell)!.terrain].label : 'Land'}{nearby
        ? `, ${nearby.km < 3 ? 'in' : `${nearby.km} km from`} ${nearby.city.name}`
        : ''}.
      {#if accuracy}<span class="muted">Accurate to about {accuracy.toLocaleString()} m.</span>{/if}
    </p>

    {#if !game.self}
      <p>Create your explorer to claim the land here.</p>
      <button class="piece gold" onclick={close}>Create my explorer</button>
    {:else}
      <fieldset>
        <legend>{hasCapital ? 'Move my capital to' : 'Put my capital'}</legend>
        <label>
          <input type="radio" name="privacy" checked={privacy === 'private'} onchange={() => choose('private')} />
          <span><strong>Near me, not on me</strong><small>A random spot about 5 to 12 km away. Others cannot tell where you are.</small></span>
        </label>
        <label>
          <input type="radio" name="privacy" checked={privacy === 'exact'} onchange={() => choose('exact')} />
          <span><strong>My exact hexagon</strong><small>Everyone can see it, to within about {CELL_SPACING_KM} km.</small></span>
        </label>
      </fieldset>
      <p>
        You would start with <strong>{count(startSize, 'hexagon')}</strong>, about
        {Math.round(startSize * CELL_AREA_KM2)} km², outlined in gold.
      </p>
      {#if !hasCapital}
        <button class="piece gold" disabled={!spot || !!game.myFocus} onclick={settle}>Claim this territory</button>
      {:else}
        <p class="muted">Your capital is about {toCapital.toLocaleString()} km from here.</p>
        {#if confirming}
          <p class="problem">
            This gives up all {count(game.self.stats.cells, 'hexagon')} you hold now. You can move once every 24 hours.
          </p>
          <div class="row">
            <button class="piece danger" onclick={settle}>Move my capital</button>
            <button class="link" onclick={() => (confirming = false)}>Keep my land</button>
          </div>
        {:else}
          <button class="piece gold" disabled={!spot || !!game.myFocus} onclick={() => (confirming = true)}>Move here</button>
        {/if}
        <button class="piece" onclick={() => here && flare(here.cell)}>Signal this place to others</button>
      {/if}
    {/if}
    <button class="link" onclick={() => ((ui.here = null), (spot = null), (ui.settle = null), (stage = 'ask'))}>
      Forget my location
    </button>
  {/if}
</section>

<style>
  section {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px;
    display: grid;
    gap: 10px;
    align-content: start;
    justify-items: stretch;
    font-size: 0.88rem;
  }

  header { display: flex; justify-content: space-between; align-items: center; }
  h2 { font: 800 1.35rem var(--display); }
  .close { border: 0; background: none; font-size: 1.6rem; line-height: 1; cursor: pointer; }
  fieldset { border: 0; display: grid; gap: 6px; }
  legend { font-weight: 700; margin-bottom: 6px; }
  fieldset label { display: flex; gap: 9px; background: var(--panel-raised); border-radius: 10px; padding: 8px 10px; cursor: pointer; }
  fieldset label:has(:checked) { box-shadow: inset 0 0 0 2px var(--gold); }
  fieldset span { display: grid; }
  small { color: var(--mist); font-size: 0.75rem; }
</style>
