<script lang="ts">
  import { PROOF_NOTE_MAX, PROOF_NOTE_MIN } from '@hexhold/shared';
  import { focusState } from '../state/focus.svelte';
  import { game } from '../state/game.svelte';

  let note = $state('');
  let link = $state('');
  let rating = $state<number | null>(null);
  let busy = $state(false);

  const needsEvidence = $derived(game.room?.verification === 'evidence');
  const hasEvidence = $derived(note.trim().length >= PROOF_NOTE_MIN || link.trim() !== '');

  async function finish(reached: 'yes' | 'partly' | 'no') {
    busy = true;
    try {
      await focusState.finish({ reached, note: note.trim(), link: link.trim(), rating });
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }
</script>

<form class="stack" onsubmit={(e) => e.preventDefault()}>
  <label class="field">What did you get done? {needsEvidence ? '(this room asks for it)' : '(optional evidence)'}
    <textarea bind:value={note} maxlength={PROOF_NOTE_MAX} rows="2" placeholder="For example: finished sections 2 and 3, fixed the login bug"></textarea>
  </label>
  <label class="field">Link to the work (optional, https only)
    <input bind:value={link} type="url" maxlength="300" placeholder="https://" />
  </label>
  <div class="rate" role="radiogroup" aria-label="How focused were you?">
    <span>How focused were you?</span>
    {#each [1, 2, 3, 4, 5] as value (value)}
      <button type="button" role="radio" aria-checked={rating === value} onclick={() => (rating = rating === value ? null : value)}>{value}</button>
    {/each}
  </div>
  {#if needsEvidence && !hasEvidence}<p class="warn">Without a note of {PROOF_NOTE_MIN} characters or a link, at most a quarter of the supplies are paid.</p>{/if}
  <p><strong>Did you reach your goal?</strong></p>
  <div class="row">
    <button type="button" class="piece gold" disabled={busy} onclick={() => finish('yes')}>Yes, done</button>
    <button type="button" class="piece" disabled={busy} onclick={() => finish('partly')}>Partly</button>
    <button type="button" class="piece" disabled={busy} onclick={() => finish('no')}>Not this time</button>
  </div>
</form>

<style>
  form { width: 100%; text-align: left; }
  .rate { display: flex; align-items: center; gap: 5px; font-size: 0.8rem; flex-wrap: wrap; }
  .rate span { margin-right: 4px; }
  .rate button { width: 30px; height: 30px; border-radius: 8px; border: 2px solid transparent; background: var(--field); cursor: pointer; }
  .rate button[aria-checked='true'] { border-color: var(--gold); color: var(--gold); font-weight: 800; }
  .warn { color: var(--gold); font-size: 0.78rem; }
  textarea { resize: vertical; }
</style>
