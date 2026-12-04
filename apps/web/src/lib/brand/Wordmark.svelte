<script lang="ts">
  let { height = 28 }: { height?: number } = $props();
</script>

<span class="wordmark" style:font-size="{height}px">holdyour<span>.</span></span>

<style>
  .wordmark {
    display: inline-block;
    font-family: var(--display);
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 1.1;
    white-space: nowrap;
  }

  span span {
    color: var(--gold);
  }
</style>
