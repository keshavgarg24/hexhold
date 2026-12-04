<script lang="ts">
  // "holdyour." inside a hexagon. The dot takes the player's own colour.
  let { size = 44, flag = '#f5b841' }: { size?: number; flag?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
  <path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="#10283b" stroke="#f5b841" stroke-width="3" stroke-linejoin="round" />
  <g font-family="var(--display)" font-weight="800" font-size="16" letter-spacing="-0.6" text-anchor="middle" fill="#f8f1dc">
    <text x="32" y="30">hold</text>
    <text x="32" y="44">your<tspan fill={flag}>.</tspan></text>
  </g>
</svg>
