<script lang="ts">
  let { height = 28 }: { height?: number } = $props();
</script>

<!-- The "o" is a hexagon: the one piece of the map that appears in the name. -->
<span class="wordmark" style:font-size="{height}px" role="img" aria-label="holdyour.space">
  <span aria-hidden="true">Hexh</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 20.500 7.400v9.200L12 21.500l-8.500-4.900V7.400z" /></svg><span aria-hidden="true">ld</span>
</span>

<style>
  .wordmark {
    display: inline-flex;
    align-items: baseline;
    font-family: var(--display);
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1;
    white-space: nowrap;
  }

  svg {
    width: 0.62em;
    height: 0.62em;
    margin: 0 0.015em;
    fill: none;
    stroke: var(--gold);
    stroke-width: 5;
    stroke-linejoin: round;
  }
</style>
