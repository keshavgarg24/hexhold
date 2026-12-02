<script lang="ts">
  import { DEPOT_REFUSAL_TEXT, REFUSAL_TEXT, SUPPLY_LABELS, TERRAIN, cellPoints, placeKind, wonderAt } from '@hexhold/shared';
  import { cellToLatLng } from 'h3-js';
  import { act, buildDepot, depotCheck, flare, sweep } from '../state/actions';
  import { duration } from '../state/format';
  import { game } from '../state/game.svelte';
  import { openPanel, ui } from '../state/ui.svelte';
  import { worldData } from '../state/world.svelte';

  const view = $derived.by(() => {
    void game.revision;
    void worldData.revision;
    const cell = ui.selected;
    const atlas = game.atlas;
    const land = cell ? atlas.get(cell) : undefined;
    if (!cell || !land) return null;
    const record = game.cells.get(cell);
    const owner = record ? game.players.get(record.owner) : undefined;
    const wonder = wonderAt(cell);
    const [lat, lng] = cellToLatLng(cell);
    return {
      cell,
      land,
      record,
      owner,
      wonder,
      named: game.room?.map.base.kind === 'generated' ? undefined : worldData.placeAt(cell),
      rule: TERRAIN[land.terrain],
      points: cellPoints(atlas, cell, game.rules),
      isCapital: !!game.capitalOwner(cell),
      place: `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(1)}° ${lng >= 0 ? 'E' : 'W'}`,
    };
  });

  // A search can open the card from further out than the map draws single hexagons, so the card
  // asks for the ground it needs itself.
  $effect(() => {
    const cell = ui.selected;
    if (cell && !game.atlas.get(cell)) worldData.need([], [cell]).catch(() => {});
  });

  const move = $derived.by(() => {
    void game.revision;
    return view ? game.preview(view.cell) : null;
  });
  const depot = $derived.by(() => {
    void game.revision;
    return view?.record && view.record.owner === game.self?.id ? depotCheck(view.cell) : null;
  });
  const energy = $derived(game.energy?.spendable ?? 0);
  const cluster = $derived.by(() => {
    void game.revision;
    return view && move?.ok && move.kind === 'claim' ? game.previewSweep(view.cell) : null;
  });
  const VERBS = { found: 'Found capital here', claim: 'Claim', voyage: 'Sail and claim', capture: 'Capture', fortify: 'Raise wall' };
</script>

{#if view}
  <section class="card surface" aria-label="Selected place" aria-live="polite">
    <header>
      <div>
        <h2>{view.wonder?.name ?? view.named?.name ?? view.rule.label}</h2>
        <p class="muted">{#if view.named}{placeKind(view.named.kind).name}{view.named.population ? `, ${view.named.population.toLocaleString()} people` : ''}.{' '}{/if}{view.place}, {view.land.elevation.toLocaleString()} m</p>
      </div>
      <button class="close" onclick={() => (ui.selected = null)} aria-label="Close">×</button>
    </header>

    {#if view.wonder}<p>{view.wonder.lore} Holding it supplied raises your energy limit.</p>{/if}

    <div class="row">
      {#if view.wonder || view.named}<span class="chip">{view.rule.label}</span>{/if}
      <span class="chip">{view.points} points</span>
      {#if view.land.river}<span class="chip">River</span>{/if}
      {#if view.land.coast}<span class="chip">Coast</span>{/if}
      {#if view.rule.defense}<span class="chip">Defence +{view.rule.defense}</span>{/if}
      <span class="chip">{view.rule.friction >= 2.4 ? 'Hard to supply' : view.rule.friction <= 1.3 ? 'Easy to supply' : 'Slow to supply'}</span>
    </div>

    {#if view.record && view.owner}
      <p>
        Held by
        <button class="link" onclick={() => view.owner && openPanel('profile', view.owner.gameId)}>{view.owner.name}</button>
        {#if view.owner.bannerName}of {view.owner.bannerName}{/if}{view.isCapital ? ', their capital' : ''}.
        {SUPPLY_LABELS[view.record.supply]}{view.record.wall ? `, wall ${view.record.wall} of ${game.rules.maxWall}` : ''}{view.record.depot ? ', depot' : ''}.
        {#if view.isCapital && view.owner.shieldUntil > game.now}
          Shielded for {duration(view.owner.shieldUntil - game.now)}.
        {/if}
      </p>
    {/if}

    {#if game.self && game.myFocus}
      <p class="muted">You are focusing. The map opens again when your timer ends.</p>
    {:else if game.self}
      {#if move?.ok}
        <button class="piece gold primary" disabled={energy < move.cost} onclick={() => view && act(view.cell)}>
          {VERBS[move.kind]}{move.cost ? ` for ${move.cost} energy` : ''}
        </button>
        {#if cluster}
          <button class="piece" disabled={energy < cluster.cost} onclick={() => view && sweep(view.cell)}>
            Sweep {cluster.cells.length} hexagons for {cluster.cost}
          </button>
        {/if}
        {#if energy < move.cost}
          <p class="muted">You have {energy}. A focus session earns supplies{game.rules.regenMs ? ', and energy refills slowly' : ''}.</p>
        {/if}
      {:else if move}
        <p class="problem">{REFUSAL_TEXT[move.reason]}</p>
      {/if}
      <div class="row">
        {#if depot}
          <button class="piece" disabled={!depot.ok || energy < depot.cost} onclick={() => view && buildDepot(view.cell)}>
            Build depot ({game.rules.depotCost})
          </button>
        {/if}
        <button class="piece" onclick={() => view && flare(view.cell)}>Signal here</button>
      </div>
      {#if depot && !depot.ok && depot.reason !== 'has_depot' && depot.reason !== 'capital'}
        <p class="muted">{DEPOT_REFUSAL_TEXT[depot.reason]}</p>
      {/if}
    {/if}
  </section>
{/if}

<style>
  .card {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px;
    display: grid;
    gap: 9px;
    align-content: start;
    font-size: 0.88rem;
  }

  header {
    display: flex;
    justify-content: space-between;
    gap: 10px;
  }

  h2 {
    font: 800 1.35rem/1.1 var(--display);
  }

  .close {
    align-self: start;
    border: 0;
    background: none;
    font-size: 1.6rem;
    line-height: 1;
    cursor: pointer;
  }

  .primary {
    padding-block: 12px;
    font-size: 0.95rem;
  }
</style>
