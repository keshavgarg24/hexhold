<script lang="ts">
  // A keep standing inside a hexagon, with a hexagonal door and the player's own colour on the flag.
  let { size = 44, flag = '#f5b841' }: { size?: number; flag?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
  <path d="M32 2 58 17v30L32 62 6 47V17z" fill="#10283b" stroke="#f5b841" stroke-width="3.500" stroke-linejoin="round" />
  <path d="M18 49V27h5v5h5v-5h8v5h5v-5h5v22L32 55z" fill="#f8f1dc" />
  <path d="M32 55V32h4v-5h5v5h0v-5h5v22z" fill="#d9cdae" />
  <path d="m32 35.500 5.200 3v6l-5.200 3-5.200-3v-6z" fill="#10283b" />
  <path d="M32 27V10" stroke="#f8f1dc" stroke-width="2.400" stroke-linecap="round" />
  <path d="m33 10 13 5-13 5z" fill={flag} />
</svg>
