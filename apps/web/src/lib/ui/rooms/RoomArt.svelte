<script lang="ts">
  import type { PurposeId } from '@hexhold/shared';

  let { purpose, width = 112 }: { purpose: PurposeId; width?: number } = $props();

  const GROUND: Record<PurposeId, [string, string]> = {
    study: ['#2f6b82', '#3f87a0'],
    coding: ['#2b3a55', '#3b4f73'],
    team: ['#2f7256', '#3f8f6c'],
    classroom: ['#8a5a34', '#a66f43'],
    writing: ['#6a4a7c', '#835d99'],
    hackathon: ['#a8442f', '#c4573f'],
    friends: ['#b27a1d', '#cf9230'],
  };
  const ground = $derived(GROUND[purpose]);
  const hex = (x: number, y: number, r: number) =>
    [0, 1, 2, 3, 4, 5].map((k) => `${x + r * Math.sin((k * Math.PI) / 3)},${y - r * Math.cos((k * Math.PI) / 3)}`).join(' ');
</script>

<!-- Each kind of room is a small scene standing on hexagons, so the choices can be told apart at a glance. -->
<svg {width} height={width * 0.64} viewBox="0 0 112 72" aria-hidden="true">
  <rect width="112" height="72" rx="10" fill={ground[0]} />
  {#each [[8, 58], [32, 58], [56, 58], [80, 58], [104, 58], [20, 74], [44, 74], [68, 74], [92, 74]] as [x, y] (`${x}-${y}`)}
    <polygon points={hex(x!, y!, 14)} fill={ground[1]} stroke={ground[0]} stroke-width="2" />
  {/each}
  {#if purpose === 'study'}
    <path d="M26 52q15-9 30 0 15-9 30 0V26q-15-9-30 0-15-9-30 0z" fill="#fbf5e3" />
    <path d="M56 26v26M33 33q8-4 16 0M33 40q8-4 16 0M63 33q8-4 16 0M63 40q8-4 16 0" stroke="#1d6280" stroke-width="2" fill="none" />
    <polygon points={hex(88, 18, 9)} fill="#f5b841" />
  {:else if purpose === 'coding'}
    <rect x="22" y="16" width="68" height="42" rx="6" fill="#0d1830" stroke="#f8f1dc" stroke-width="2.500" />
    <path d="m40 28-10 9 10 9m32-18 10 9-10 9M61 25 51 49" stroke="#7ce38b" stroke-width="3.500" fill="none" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M44 66h24l-4-8H48z" fill="#f8f1dc" />
  {:else if purpose === 'team'}
    {#each [[30, 38, '#f5b841'], [56, 29, '#f8f1dc'], [82, 38, '#ff8fb1']] as [x, y, color] (x)}
      <polygon points={hex(x as number, y as number, 10)} fill={color as string} />
      <path d="M{(x as number) - 15} {(y as number) + 28}q2-15 15-15t15 15z" fill={color as string} />
    {/each}
  {:else if purpose === 'classroom'}
    <rect x="18" y="12" width="76" height="38" rx="4" fill="#1f4a3a" stroke="#e7c48e" stroke-width="3" />
    <path d="M28 24h30M28 33h20M62 40l8-18 8 18M65 34h10" stroke="#f8f1dc" stroke-width="2.600" fill="none" stroke-linecap="round" />
    <path d="m56 54 22 8-22 8-22-8z" fill="#10283b" />
    <path d="M78 62v8" stroke="#f5b841" stroke-width="2.500" />
  {:else if purpose === 'writing'}
    <rect x="30" y="13" width="42" height="52" rx="4" fill="#fbf5e3" />
    <path d="M37 25h28M37 33h28M37 41h20M37 49h24" stroke="#8d6f98" stroke-width="2.400" stroke-linecap="round" />
    <path d="M92 8Q66 18 62 46l-6 14 10-9Q90 40 92 8z" fill="#f5b841" />
    <path d="M62 46 86 16" stroke="#a8741c" stroke-width="2" />
  {:else if purpose === 'hackathon'}
    <path d="M56 6q18 16 12 40H44Q38 22 56 6z" fill="#fbf5e3" />
    <circle cx="56" cy="26" r="7" fill="#3a56e8" stroke="#10283b" stroke-width="2.500" />
    <path d="m45 36-13 18 15-5zm22 0 13 18-15-5z" fill="#10283b" />
    <path d="m49 48 7 18 7-18z" fill="#ffd45c" />
  {:else}
    <path d="M36 60V14M76 60V14" stroke="#f8f1dc" stroke-width="3.500" stroke-linecap="round" />
    <path d="m38 15 24 8-24 9z" fill="#e5383b" />
    <path d="m74 15-24 8 24 9z" fill="#1d6280" />
    <polygon points={hex(56, 48, 12)} fill="#fbf5e3" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
