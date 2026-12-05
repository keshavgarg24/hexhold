<script lang="ts">
  // Three hexagons being claimed in turn: the wait looks like the game.
  let { label = 'Loading', size = 44 }: { label?: string; size?: number } = $props();
</script>

<span class="loader" role="status">
  <svg width={size} height={size} viewBox="0 0 48 46" aria-hidden="true">
    <path style="animation-delay: 0s" d="M13 2l11 6v11l-11 6L2 19V8z" />
    <path style="animation-delay: 0.2s" d="M35 2l11 6v11l-11 6-11-6V8z" />
    <path style="animation-delay: 0.4s" d="M24 21l11 6v11l-11 6-11-6V27z" />
  </svg>
  <span>{label}</span>
</span>

<style>
  .loader { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px; color: var(--mist); font-size: 0.78rem; }
  path { fill: var(--gold); opacity: 0.18; transform-box: fill-box; transform-origin: center; animation: claim 1.2s ease-in-out infinite; }
  @keyframes claim {
    30% { opacity: 1; transform: scale(1.08); }
    70% { opacity: 0.18; transform: scale(1); }
  }
  @media (prefers-reduced-motion: reduce) { path { animation: none; opacity: 0.7; } }
</style>
