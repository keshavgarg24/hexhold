<script lang="ts">
  import { PURPOSES } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import { duration } from '../state/format';
  import { game } from '../state/game.svelte';
  import { sprintState } from '../state/sprint.svelte';
  import { openPanel, ui } from '../state/ui.svelte';

  $effect(() => {
    void game.sprintSignal;
    void game.room?.id;
    void game.self?.id;
    untrack(() => void sprintState.load());
  });
</script>

{#if sprintState.current && !sprintState.joined && !ui.panel}
  <button class="surface" onclick={() => openPanel('focus')}>
    <span>{PURPOSES[game.room?.purpose ?? 'friends'].block}: <strong>{sprintState.current.title}</strong></span>
    <b>{duration(sprintState.current.endsAt - game.now)} left</b>
    <u>Join</u>
  </button>
{/if}

<style>
  button { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 10px; align-items: center; border: 2px solid var(--gold); padding: 8px 14px; cursor: pointer; max-width: 100%; }
  span { overflow-wrap: anywhere; }
  b { color: var(--gold); font-variant-numeric: tabular-nums; }
  u { font-weight: 800; }
  @media (max-width: 760px) { button { font-size: 0.8rem; } }
</style>
