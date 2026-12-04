<script lang="ts">
  import { type Avatar as Look, randomAvatar } from '@hexhold/shared';
  import Avatar from '../avatar/Avatar.svelte';
  import Pip from '../brand/Pip.svelte';
  import { api } from '../state/api';
  import { openPanel } from '../state/ui.svelte';
  import Dialog from './Dialog.svelte';

  let { onclose }: { onclose: () => void } = $props();

  const USES = [
    { id: 'study', label: 'Studying', goal: 100 },
    { id: 'code', label: 'Coding', goal: 150 },
    { id: 'work', label: 'Work', goal: 120 },
    { id: 'teach', label: 'Teaching', goal: 50 },
    { id: 'write', label: 'Writing', goal: 50 },
    { id: 'play', label: 'Mostly the game', goal: 25 },
  ];

  const roll = (): Look[] => Array.from({ length: 6 }, () => randomAvatar((max) => Math.floor(Math.random() * max)));

  let step = $state(0);
  let choices = $state(roll());
  let look = $state<Look | null>(null);
  let use = $state('study');
  let daily = $state(100);
  let busy = $state(false);
  let error = $state('');

  async function saveLook(then: () => void) {
    error = '';
    if (!look) return then();
    busy = true;
    try {
      await api.saveAvatar($state.snapshot(look));
      then();
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }

  async function finish(next: 'focus' | 'rooms' | null) {
    busy = true;
    try {
      await api.dailyGoal(daily);
    } catch {
      // The goal can be set later from the Focus panel.
    }
    onclose();
    if (next) openPanel(next);
  }
</script>

<Dialog title={['Choose your figure', 'What brings you here?', 'Set a daily focus goal'][step] ?? ''} onclose={onclose}>
  {#if step === 0}
    <p class="muted">This figure is yours alone: nobody else can wear exactly the same one. It powers your emotes too.</p>
    <div class="figures" role="radiogroup" aria-label="Figures">
      {#each choices as option, i (i)}
        <button role="radio" aria-checked={look === option} aria-label="Figure {i + 1}" onclick={() => (look = option)}><Avatar avatar={option} size={96} /></button>
      {/each}
    </div>
    {#if error}<p class="problem">{error}</p>{/if}
    <div class="row">
      <button class="piece" onclick={() => ((choices = roll()), (look = null))}>Show six others</button>
      <button class="piece gold" disabled={busy} onclick={() => saveLook(() => (step = 1))}>{look ? 'Wear this one' : 'Keep my first figure'}</button>
    </div>
    <p class="muted">You can change every detail later under Me.</p>
  {:else if step === 1}
    <div class="uses" role="radiogroup" aria-label="What you will use holdyour.space for">
      {#each USES as option (option.id)}
        <button role="radio" aria-checked={use === option.id} class="piece" onclick={() => ((use = option.id), (daily = option.goal))}>{option.label}</button>
      {/each}
    </div>
    <button class="piece gold" onclick={() => (step = 2)}>Next</button>
  {:else}
    <div class="goal"><Pip mood="focus" size={92} /><p><b>{daily}</b> minutes a day<br /><span class="muted">About {Math.max(1, Math.round(daily / 25))} blocks of 25 minutes.</span></p></div>
    <input type="range" min="0" max="360" step="5" bind:value={daily} aria-label="Daily focus goal in minutes" />
    <div class="row">
      <button class="piece gold" disabled={busy} onclick={() => finish(null)}>Show me the map</button>
      {#if use !== 'play'}<button class="piece" disabled={busy} onclick={() => finish('rooms')}>Set up a room for my group</button>{/if}
    </div>
  {/if}
</Dialog>

<style>
  .figures { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; justify-items: center; }
  .figures button { border: 3px solid transparent; border-radius: 18px; background: var(--panel-raised); padding: 6px; cursor: pointer; line-height: 0; }
  .figures button[aria-checked='true'] { border-color: var(--gold); }
  .figures button { min-width: 0; max-width: 100%; }
  .figures :global(svg) { max-width: 100%; height: auto; }
  .uses { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .uses button[aria-checked='true'] { background: var(--gold); color: var(--deep); }
  .goal { display: flex; gap: 14px; align-items: center; }
  b { font: 800 2rem var(--display); color: var(--gold); }
</style>
