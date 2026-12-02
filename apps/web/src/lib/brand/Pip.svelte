<script lang="ts">
  // Pip, the owl who keeps the hold, and shows newcomers round it.
  export type Mood = 'wave' | 'point' | 'think' | 'cheer' | 'focus' | 'hello';

  let { mood = 'hello', size = 120 }: { mood?: Mood; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 120 124" role="img" aria-label="Pip the owl" class={mood}>
  <ellipse cx="60" cy="116" rx="34" ry="5" fill="#000" opacity="0.22" />
  <g class="body">
    <!-- feet -->
    <path d="M45 108q-2 7-7 8m7-8q1 6 0 9m0-9q4 5 7 7M75 108q2 7 7 8m-7-8q-1 6 0 9m0-9q-4 5-7 7" stroke="#f5a623" stroke-width="3.500" stroke-linecap="round" fill="none" />
    <!-- wings behind -->
    <g class="wing left">
      {#if mood === 'cheer'}<path d="M31 62Q6 50 9 24q9 12 18 11 0 8 10 13z" fill="#7a5233" />
      {:else}<path d="M31 56Q12 68 17 96q10-8 18-8z" fill="#7a5233" />{/if}
    </g>
    <g class="wing right">
      {#if mood === 'wave' || mood === 'cheer' || mood === 'hello'}<path d="M89 62q25-12 22-38-9 12-18 11 0 8-10 13z" fill="#7a5233" />
      {:else if mood === 'point'}<path d="M87 58q22 2 31 14-13-1-16 3-6-4-13-1z" fill="#7a5233" />
      {:else if mood === 'think'}<path d="M89 62q12 22-14 28 6-12-1-22z" fill="#7a5233" />
      {:else}<path d="M89 56q19 12 14 40-10-8-18-8z" fill="#7a5233" />{/if}
    </g>
    <!-- body -->
    <path d="M60 24c26 0 34 22 34 46 0 26-14 40-34 40S26 96 26 70c0-24 8-46 34-46z" fill="#96673f" />
    <path d="M60 62c16 0 22 11 22 24 0 14-9 22-22 22s-22-8-22-22c0-13 6-24 22-24z" fill="#f3e3bf" />
    <path d="m49 76 5 5 6-5 6 5 5-5M45 89l5 5 5-5 5 5 5-5 5 5 5-5" fill="none" stroke="#c9a56b" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" />
    <!-- ear tufts -->
    <path d="M34 42 28 17l22 14zM86 42l6-25-22 14z" fill="#96673f" />
    <!-- face discs and eyes -->
    <circle cx="46" cy="52" r="16" fill="#f8f1dc" />
    <circle cx="74" cy="52" r="16" fill="#f8f1dc" />
    {#if mood === 'cheer'}
      <path d="M38 54q8-11 16 0M66 54q8-11 16 0" fill="none" stroke="#231a12" stroke-width="3.600" stroke-linecap="round" />
    {:else if mood === 'focus'}
      <path d="M38 54h16M66 54h16" stroke="#231a12" stroke-width="3.600" stroke-linecap="round" />
    {:else}
      <g class="eyes">
        <circle cx={mood === 'think' ? 49 : mood === 'point' ? 50 : 47} cy={mood === 'think' ? 48 : 53} r="8" fill="#231a12" />
        <circle cx={mood === 'think' ? 77 : mood === 'point' ? 78 : 73} cy={mood === 'think' ? 48 : 53} r="8" fill="#231a12" />
        <circle cx={mood === 'think' ? 52 : mood === 'point' ? 53 : 50} cy={mood === 'think' ? 45 : 50} r="2.600" fill="#fff" />
        <circle cx={mood === 'think' ? 80 : mood === 'point' ? 81 : 76} cy={mood === 'think' ? 45 : 50} r="2.600" fill="#fff" />
      </g>
    {/if}
    <path d="m60 60-6 5 6 9 6-9z" fill="#f5a623" />
    <!-- the keeper's hexagon cap -->
    <path d="M60 6 76 15v12H44V15z" fill="#1d6280" stroke="#f5b841" stroke-width="2.600" stroke-linejoin="round" />
    <path d="m60 12 5 3v6l-5 3-5-3v-6z" fill="#f5b841" />
    <!-- scarf -->
    <path d="M36 74q24 14 48 0l2 7q-26 16-52 0z" fill="#e5383b" />
    <path d="m74 82 9 20-9-2-5-15z" fill="#b9262a" />
    {#if mood === 'focus'}
      <path d="M44 96q16-9 32 0v14q-16-9-32 0z" fill="#fbf5e3" stroke="#1d6280" stroke-width="2" />
      <path d="M60 91v14" stroke="#1d6280" stroke-width="1.600" />
    {/if}
  </g>
</svg>

<style>
  .body {
    animation: breathe 3.2s ease-in-out infinite;
    transform-origin: 60px 110px;
  }

  .eyes {
    animation: blink 4.6s infinite;
    transform-origin: 60px 53px;
  }

  .wave .wing.right,
  .hello .wing.right {
    animation: flap 0.7s ease-in-out 5 alternate;
    transform-origin: 90px 60px;
  }

  .cheer .body {
    animation: hop 0.55s ease-in-out 6 alternate;
  }

  @keyframes breathe {
    50% {
      transform: scale(1.015, 0.985);
    }
  }

  @keyframes blink {
    0%,
    92%,
    100% {
      transform: scaleY(1);
    }
    95% {
      transform: scaleY(0.08);
    }
  }

  @keyframes flap {
    to {
      transform: rotate(-16deg);
    }
  }

  @keyframes hop {
    to {
      transform: translateY(-7px);
    }
  }
</style>
