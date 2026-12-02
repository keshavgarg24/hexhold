<script lang="ts">
  import { GENERATED_CENTRE, type MapBase, TERRAIN, cellAt, makeAtlas } from '@hexhold/shared';
  import { worldData } from '../../state/world.svelte';

  const WIDTH = 330;
  const HEIGHT = 190;
  const STEP = 3;
  const SEA = '#175272';

  let { base }: { base: MapBase } = $props();
  let canvas = $state<HTMLCanvasElement>();

  /** An invented land is drawn from the very generator the game will use. */
  function drawInvented(ctx: CanvasRenderingContext2D, spec: Extract<MapBase, { kind: 'generated' }>) {
    const atlas = makeAtlas(worldData.earth, { base: spec, edits: [] });
    const perPixel = (spec.radiusKm * 2.15) / HEIGHT;
    const shrink = Math.cos((GENERATED_CENTRE.lat * Math.PI) / 180);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let y = 0; y < HEIGHT; y += STEP) {
      for (let x = 0; x < WIDTH; x += STEP) {
        const lat = GENERATED_CENTRE.lat - ((y - HEIGHT / 2) * perPixel) / 111;
        const lng = GENERATED_CENTRE.lng + ((x - WIDTH / 2) * perPixel) / (111 * shrink);
        const land = atlas.get(cellAt(lat, lng));
        if (!land) continue;
        ctx.fillStyle = TERRAIN[land.terrain].color;
        ctx.fillRect(x, y, STEP, STEP);
      }
    }
  }

  const tile = (z: number, x: number, y: number) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = `/world/tiles/${z}/${x}/${y}.webp`;
    });

  /** The real Earth is cut from the painted relief the map itself uses. */
  async function drawEarth(ctx: CanvasRenderingContext2D, spec: MapBase, stale: () => boolean) {
    const region = spec.kind === 'region' ? spec : null;
    const circleKm = region ? region.radiusKm : 0;
    const spanDegrees = region ? (circleKm * 2.4) / 111 / Math.max(0.35, Math.cos((region.lat * Math.PI) / 180)) : 360;
    const z = Math.max(0, Math.min(6, Math.floor(Math.log2((360 / spanDegrees) * (WIDTH / 256)))));
    const size = 256 * 2 ** z;
    const lat = region?.lat ?? 20;
    const lng = region?.lng ?? 10;
    const phi = (lat * Math.PI) / 180;
    const centreX = ((lng + 180) / 360) * size;
    const centreY = (0.5 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / (2 * Math.PI)) * size;
    const left = centreX - WIDTH / 2;
    const top = centreY - HEIGHT / 2;
    const parts: { image: HTMLImageElement; x: number; y: number }[] = [];
    const wanted: Promise<void>[] = [];
    for (let tx = Math.floor(left / 256); tx * 256 < left + WIDTH; tx++) {
      for (let ty = Math.max(0, Math.floor(top / 256)); ty * 256 < top + HEIGHT && ty < 2 ** z; ty++) {
        const wrapped = ((tx % 2 ** z) + 2 ** z) % 2 ** z;
        wanted.push(tile(z, wrapped, ty).then((image) => void parts.push({ image, x: tx * 256 - left, y: ty * 256 - top })));
      }
    }
    await Promise.all(wanted);
    if (stale()) return;
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const part of parts) ctx.drawImage(part.image, part.x, part.y);
    if (!region) return;
    const kmPerPixel = (40_075 * Math.cos(phi)) / size;
    const radius = circleKm / kmPerPixel;
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.arc(WIDTH / 2, HEIGHT / 2, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(6, 24, 42, 0.62)';
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, radius, 0, Math.PI * 2);
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#ffd45c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  $effect(() => {
    const spec = { ...base };
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    // Waits a moment, so dragging a slider does not redraw at every step.
    const timer = setTimeout(() => {
      if (spec.kind === 'generated') drawInvented(ctx, spec);
      else drawEarth(ctx, spec, () => cancelled).catch(() => {});
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });
</script>

<canvas bind:this={canvas} width={WIDTH} height={HEIGHT} aria-label="Preview of the room's map"></canvas>

<style>
  canvas {
    width: 100%;
    border-radius: 12px;
    background: #175272;
    box-shadow: inset 0 0 0 2px var(--rim);
  }
</style>
