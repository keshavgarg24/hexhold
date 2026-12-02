<script lang="ts">
  import { type MapView, rememberView, ui } from '../state/ui.svelte';

  const VIEWS: { id: MapView; label: string; about: string; low?: string; high?: string }[] = [
    { id: 'atlas', label: 'Atlas', about: 'The living land: terrain, rivers and cities.' },
    { id: 'control', label: 'Territory heat', about: 'Which player holds each area, brighter where they hold more.', low: 'Held land', high: 'in the leader’s colour' },
    { id: 'density', label: 'Settlement heat', about: 'How much of each area players have claimed.', low: 'Little', high: 'Much' },
    { id: 'battles', label: 'Battle heat', about: 'Where land has been captured lately. Marks fade within hours.', low: 'Skirmish', high: 'War' },
    { id: 'focus', label: 'Focus heat', about: 'Where players focused this week, blurred to wide areas.', low: 'Some', high: 'Lots' },
    { id: 'elevation', label: 'Elevation', about: 'Height above the sea, and depth below it.', low: 'Sea level', high: '7,000 m' },
  ];

  let open = $state(false);
  const current = $derived(VIEWS.find((v) => v.id === ui.view) ?? VIEWS[0]!);

  function choose(view: MapView) {
    ui.view = view;
    rememberView();
  }

  function projection(flat: boolean) {
    ui.flat = flat;
    rememberView();
  }
</script>

<div class="views" data-tour="views">
  <button class="piece" aria-expanded={open} onclick={() => (open = !open)}>
    {ui.flat ? 'Flat map' : 'Globe'}: {current.label}
  </button>
  {#if open}
    <div class="surface menu" role="group" aria-label="Map views">
      <div class="pair">
        <button class="piece" aria-pressed={!ui.flat} onclick={() => projection(false)}>Globe</button>
        <button class="piece" aria-pressed={ui.flat} onclick={() => projection(true)}>Flat map</button>
      </div>
      {#each VIEWS as view (view.id)}
        <button class="option" aria-pressed={ui.view === view.id} onclick={() => choose(view.id)}>
          <strong>{view.label}</strong><small>{view.about}</small>
        </button>
      {/each}
      <button class="link" onclick={() => (open = false)}>Close</button>
    </div>
  {/if}
  {#if current.low && !open}
    <div class="legend surface" class:height={ui.view === 'elevation'} class:plain={ui.view === 'control'}>
      <span>{current.low}</span>{#if ui.view !== 'control'}<i></i>{/if}<span>{current.high}</span>
    </div>
  {/if}
</div>

<style>
  .views {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    min-height: 0;
    max-height: 100%;
  }

  .menu {
    width: min(290px, 100%);
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 10px;
    display: grid;
    gap: 6px;
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .option {
    display: grid;
    text-align: left;
    border: 2px solid transparent;
    border-radius: 10px;
    background: var(--panel-raised);
    padding: 6px 10px;
    cursor: pointer;
  }

  .option[aria-pressed='true'] {
    border-color: var(--gold);
  }

  small {
    color: var(--mist);
    font-size: 0.74rem;
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 10px;
    font-size: 0.7rem;
    border-radius: 10px;
  }

  .legend i {
    width: 90px;
    height: 8px;
    border-radius: 4px;
    background: linear-gradient(90deg, #41a0dc, #6edcbe, #fae05a, #f77f00, #e5383b);
  }

  .legend.height i {
    background: linear-gradient(90deg, #2f7d5b, #c3c261, #e0a74a, #9a4a3c, #ffffff);
  }

  @media (max-width: 760px) {
    .views > .piece {
      padding: 7px 10px;
      font-size: 0.76rem;
    }
  }
</style>
