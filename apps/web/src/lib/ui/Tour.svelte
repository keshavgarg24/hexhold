<script lang="ts">
  import { untrack } from 'svelte';
  import Pip from '../brand/Pip.svelte';
  import { tour } from '../state/tour.svelte';
  import { ui } from '../state/ui.svelte';

  const GAP = 14;

  let box = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let card = $state<HTMLElement>();
  let place = $state({ left: 0, top: 0 });
  let wasDone = false;
  let typed = $state(0);

  // Pip's words arrive as if spoken. Anyone who prefers stillness gets them at once.
  $effect(() => {
    const body = tour.step?.body;
    if (!body) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      typed = body.length;
      return;
    }
    typed = 0;
    const timer = setInterval(() => {
      typed += 3;
      if (typed >= body.length) clearInterval(timer);
    }, 22);
    return () => clearInterval(timer);
  });

  // A step that the player completes moves on by itself.
  $effect(() => {
    const step = tour.step;
    if (!step) return;
    wasDone = untrack(() => !!step.done?.());
  });

  $effect(() => {
    const step = tour.step;
    if (!step?.done?.() || wasDone) return;
    const timer = setTimeout(() => tour.next(), 900);
    return () => clearTimeout(timer);
  });

  function measure() {
    const target = tour.step?.target;
    const element = target ? document.querySelector(`[data-tour="${target}"]`) : null;
    const rect = element?.getBoundingClientRect();
    box = rect && rect.width > 0 ? { x: rect.left - 6, y: rect.top - 6, w: rect.width + 12, h: rect.height + 12 } : null;
    if (!card) return;
    const { offsetWidth: width, offsetHeight: height } = card;
    const fit = (value: number, size: number, limit: number) => Math.min(Math.max(10, value), limit - size - 10);
    let left = (innerWidth - width) / 2;
    let top = (innerHeight - height) / 2.6;
    if (box) {
      const above = box.y - height - GAP;
      const below = box.y + box.h + GAP;
      if (above >= 10) [left, top] = [box.x + box.w / 2 - width / 2, above];
      else if (below + height <= innerHeight - 10) [left, top] = [box.x + box.w / 2 - width / 2, below];
      else {
        const leftSide = box.x - width - GAP;
        left = leftSide >= 10 ? leftSide : box.x + box.w + GAP;
        top = box.y;
      }
    }
    place = { left: fit(left, width, innerWidth), top: fit(top, height, innerHeight) };
  }

  $effect(() => {
    if (!tour.step) return;
    void ui.panel;
    const frame = requestAnimationFrame(measure);
    const timer = setInterval(measure, 300);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && tour.step && tour.finish()} />

{#if tour.step}
  {@const step = tour.step}
  {#if !box}<div class="shade" aria-hidden="true"></div>{/if}
  {#if box}
    <div class="spot" style="left:{box.x}px;top:{box.y}px;width:{box.w}px;height:{box.h}px" aria-hidden="true"></div>
  {/if}
  <div
    bind:this={card}
    class="card"
    style="left:{place.left}px;top:{place.top}px"
    role="dialog"
    aria-label="Guided tour with Pip"
  >
    <div class="guide">
      {#key step.id}<Pip mood={step.mood} size={104} />{/key}
    </div>
    <div class="bubble">
      <h2>{step.title}</h2>
      <!-- The full text is always present for screen readers; the rest is hidden until spoken. -->
      <p aria-label={step.body}>
        <span aria-hidden="true">{step.body.slice(0, typed)}<span class="unspoken">{step.body.slice(typed)}</span></span>
      </p>
      <div class="trail" aria-label="Step {tour.position.at} of {tour.position.of}" role="img">
        {#each { length: tour.position.of }, i}<i class:past={i < tour.position.at - 1} class:now={i === tour.position.at - 1}></i>{/each}
      </div>
      <div class="row">
        <button class="piece gold" onclick={() => tour.next()}>{step.action ?? (step.done ? 'Next' : 'Got it')}</button>
        {#if tour.canGoBack}<button class="link" onclick={() => tour.back()}>Back</button>{/if}
        {#if tour.position.at < tour.position.of}<button class="link skip" onclick={() => tour.finish()}>Skip tour</button>{/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .shade {
    position: fixed;
    inset: 0;
    background: rgb(4 18 29 / 0.62);
    z-index: 9;
  }

  .spot {
    position: fixed;
    border-radius: 16px;
    border: 3px solid var(--gold);
    box-shadow:
      0 0 0 4px rgb(245 184 65 / 0.28),
      0 0 0 200vmax rgb(4 18 29 / 0.62);
    pointer-events: none;
    z-index: 9;
  }

  .card {
    position: fixed;
    width: min(440px, calc(100vw - 20px));
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: end;
    gap: 6px;
    z-index: 10;
    transition:
      left 0.25s,
      top 0.25s;
  }

  .guide {
    filter: drop-shadow(0 8px 14px rgb(3 20 32 / 0.5));
    line-height: 0;
  }

  .bubble {
    position: relative;
    background: var(--bone);
    color: var(--deep);
    border-radius: 18px;
    box-shadow:
      0 5px 0 #b9ad8d,
      0 20px 50px rgb(3 20 32 / 0.5);
    padding: 15px 16px 12px;
    display: grid;
    gap: 8px;
  }

  /* The tail of the speech bubble points back at Pip. */
  .bubble::before {
    content: '';
    position: absolute;
    left: -11px;
    bottom: 24px;
    border: 9px solid transparent;
    border-right: 13px solid var(--bone);
    border-left: 0;
  }

  h2 {
    font: 800 1.22rem/1.15 var(--display);
  }

  p {
    min-height: 4.4em;
    font-size: 0.92rem;
  }

  .unspoken {
    opacity: 0;
  }

  .trail {
    display: flex;
    gap: 4px;
  }

  .trail i {
    width: 11px;
    height: 12px;
    background: #d6caa8;
    clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  }

  .trail .past {
    background: #1d6280;
  }

  .trail .now {
    background: #e08a12;
  }

  .link {
    color: #19506b;
    margin-left: 6px;
  }

  .skip {
    margin-left: auto;
  }

  @media (max-width: 560px) {
    .card {
      grid-template-columns: 1fr;
    }

    .guide {
      justify-self: start;
      margin-bottom: -14px;
    }

    .guide :global(svg) {
      width: 72px;
      height: 74px;
    }

    .bubble::before {
      left: 28px;
      bottom: auto;
      top: -11px;
      border: 9px solid transparent;
      border-bottom: 13px solid var(--bone);
      border-top: 0;
    }
  }
</style>
