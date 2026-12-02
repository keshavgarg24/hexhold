<script lang="ts">
  import { untrack } from 'svelte';
  import Avatar from '../avatar/Avatar.svelte';
  import { api } from '../state/api';
  import FinishForm from './FinishForm.svelte';
  import { focusState } from '../state/focus.svelte';
  import { game } from '../state/game.svelte';
  import { openPanel, ui } from '../state/ui.svelte';

  let distractions = $state(0);

  $effect(() => {
    void game.now;
    untrack(() => focusState.tick());
  });

  const session = $derived(focusState.current);
  const over = $derived(!!session && focusState.remaining <= 0);
  const clock = $derived.by(() => {
    const left = Math.ceil(focusState.remaining / 1000);
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  });
  const progress = $derived(session ? 1 - focusState.remaining / (session.minutes * 60_000) : 0);
  const others = $derived(game.focusing.filter((p) => p.gameId !== game.self?.gameId && p.endsAt > game.now));

  $effect(() => {
    distractions = session?.distractions ?? 0;
  });

  async function noteDistraction() {
    try {
      distractions = (await api.distraction()).distractions;
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    }
  }
</script>

{#if session && ui.panel?.kind !== 'focus'}
  {#if !over}
    <!-- Quiet mode: the game dims until the timer ends. -->
    <div class="veil" aria-hidden="true"></div>
  {/if}
  <section class="bar surface" aria-label="Focus session">
    <p class="goal">{session.goal}</p>
    {#if over}
      <strong>Time is up</strong>
      <FinishForm />
    {:else}
      <strong class="clock" role="timer">{clock}</strong>
      <div class="track"><i style:width="{progress * 100}%"></i></div>
      <p class="quiet">The map rests while you work. Switch to your task; this tab keeps count. Now and then a presence check will ask whether you are still there.</p>
      <button class="piece" onclick={noteDistraction}>I got distracted{distractions ? ` (${distractions})` : ''}</button>
      {#if others.length}
        <div class="peers">
          {#each others.slice(0, 8) as peer (peer.gameId)}
            <span title="{peer.name}{peer.goal ? `: ${peer.goal}` : ''}"><Avatar avatar={peer.avatar} size={30} /></span>
          {/each}
          <small>{others.length} focusing with you</small>
        </div>
      {/if}
      <button class="link" onclick={() => openPanel('focus')}>Tasks and options</button>
    {/if}
  </section>
{/if}

<style>
  .veil {
    position: fixed;
    inset: 0;
    background: rgb(4 18 29 / 0.62);
    pointer-events: none !important;
    z-index: -1;
  }

  .bar {
    width: min(400px, 100%);
    min-height: 0;
    max-height: 100%;
    overflow-y: auto;
    padding: 18px;
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 10px;
    text-align: center;
  }

  .goal {
    font: 700 1.15rem/1.3 var(--display);
    overflow-wrap: anywhere;
  }

  strong {
    font: 800 1.5rem var(--display);
  }

  .clock {
    font-size: 3.8rem;
    line-height: 1;
    color: var(--gold);
    font-variant-numeric: tabular-nums;
  }

  .track {
    width: 100%;
    height: 8px;
    border-radius: 4px;
    background: var(--field);
    overflow: hidden;
  }

  .track i {
    display: block;
    height: 100%;
    background: var(--good);
  }

  .quiet {
    color: var(--mist);
    font-size: 0.82rem;
  }

  .peers {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 4px;
  }

  small {
    width: 100%;
    color: var(--mist);
  }
</style>
