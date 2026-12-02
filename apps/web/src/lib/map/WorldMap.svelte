<script lang="ts">
  import 'maplibre-gl/dist/maplibre-gl.css';
  import './markers.css';
  import { onMount } from 'svelte';
  import { game } from '../state/game.svelte';
  import { ui } from '../state/ui.svelte';
  import { worldData } from '../state/world.svelte';
  import { MapController } from './controller';

  let { parchment = false }: { parchment?: boolean } = $props();

  let container: HTMLDivElement;
  let controller = $state.raw<MapController | null>(null);
  let broken = $state(false);

  async function start() {
    broken = false;
    try {
      await worldData.start();
      controller = new MapController(container);
    } catch (error) {
      console.error(error);
      broken = true;
    }
  }

  onMount(() => {
    void start();
    return () => controller?.destroy();
  });

  $effect(() => {
    void game.revision;
    void game.self;
    void worldData.revision;
    controller?.refresh();
  });

  $effect(() => {
    controller?.applyRoom(game.room);
  });

  $effect(() => {
    controller?.setProjection(ui.flat);
  });

  $effect(() => {
    controller?.setView(ui.view);
  });

  $effect(() => {
    void worldData.cities;
    controller?.showCities();
  });

  $effect(() => {
    controller?.showHere(ui.here);
  });

  $effect(() => {
    controller?.showPaint(ui.brush?.edits ?? null);
  });

  $effect(() => {
    controller?.select(ui.selected);
  });

  $effect(() => {
    void ui.settle;
    controller?.previewSettle();
  });

  $effect(() => {
    if (ui.flight) controller?.fly(ui.flight.cell, ui.flight.zoom);
  });

  $effect(() => {
    if (ui.globe) controller?.globe();
  });

  $effect(() => {
    controller?.showPins(game.me?.capital ? null : game.landfall);
  });

  let knownCapital: string | null = null;
  $effect(() => {
    const capital = game.me?.capital ?? null;
    if (capital && capital !== knownCapital) controller?.fly(capital);
    knownCapital = capital;
  });

  export function zoom(step: number) {
    controller?.zoomBy(step);
  }

  export function flyToPoint(lat: number, lng: number, zoom?: number) {
    controller?.flyToPoint(lat, lng, zoom);
  }

  export function centre() {
    return controller?.centre() ?? { lat: 20, lng: 10 };
  }
</script>

<div
  class="map"
  class:parchment
  class:flaring={ui.flaring || !!ui.brush}
  data-tour="map"
  bind:this={container}
  role="application"
  aria-label="World map. Arrow keys move, plus and minus zoom, Enter selects the centre cell and again to take it, H goes to your capital."
></div>

{#if !controller}
  <div class="status" role="status">
    {#if broken}
      <p>The map could not load. It needs a browser with WebGL.</p>
      <button class="piece gold" onclick={start}>Try again</button>
    {:else}
      <p>Charting the world…</p>
    {/if}
  </div>
{/if}

<style>
  .map {
    position: fixed;
    inset: 0;
    background:
      radial-gradient(circle at 20% 30%, #fff9 0 1px, transparent 1.5px) 0 0 / 173px 149px,
      radial-gradient(circle at 70% 80%, #fff5 0 1px, transparent 1.5px) 0 0 / 227px 191px,
      #06182a;
  }

  .map.parchment {
    filter: sepia(0.82) saturate(1.15) contrast(1.04);
  }

  .map.flaring :global(canvas) {
    cursor: crosshair;
  }

  .status {
    position: fixed;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    pointer-events: none;
    font: 700 1.1rem var(--display);
  }

  .status button {
    pointer-events: auto;
  }
</style>
