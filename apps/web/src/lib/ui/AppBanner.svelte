<script lang="ts">
  // The Android app, announced across the top. The map's controls start below it.
  const installed = matchMedia('(display-mode: standalone)').matches;
  let shown = $state(!installed);

  $effect(() => {
    document.documentElement.style.setProperty('--banner', shown ? '42px' : '0px');
  });
</script>

{#if shown}
  <aside aria-label="Android app">
    <span><b>space for Android</b> <i>Coming soon to the Play Store.</i></span>
    <a href="https://github.com/keshavgarg24/hexhold/releases/latest" target="_blank" rel="noopener">Download</a>
    <button aria-label="Hide for now" onclick={() => (shown = false)}>×</button>
  </aside>
{/if}

<style>
  aside {
    position: fixed;
    inset: 0 0 auto;
    z-index: 15;
    height: calc(42px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) 10px 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: linear-gradient(90deg, #f5b841, #ffd479);
    color: #25180a;
    font-size: 0.82rem;
    white-space: nowrap;
  }
  span { overflow: hidden; text-overflow: ellipsis; }
  i { font-style: normal; opacity: 0.75; }
  a { background: #10283b; color: #f8f1dc; border-radius: 99px; padding: 4px 14px; text-decoration: none; font-weight: 800; }
  button { border: 0; background: none; color: inherit; font-size: 1.3rem; cursor: pointer; padding: 0 4px; }
  @media (max-width: 520px) { i { display: none; } }
</style>
