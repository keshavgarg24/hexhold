<script lang="ts">
  import { type Buddy, MAX_BUDDIES } from '@hexhold/shared';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { duration } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';

  let buddies = $state.raw<Buddy[] | null>(null);
  let gameId = $state('');
  let busy = $state(false);

  const load = () => api.buddies().then((list) => (buddies = list)).catch((e: Error) => game.notify(e.message, 'bad'));
  void load();

  async function change(id: string, on: boolean) {
    busy = true;
    try {
      await api.buddy(id, on);
      await load();
      gameId = '';
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }
</script>

<h3>Accountability buddies</h3>
<p class="muted">Pair with up to {MAX_BUDDIES} people. Each of you sees the other’s minutes today and this week, streak and trust. Nothing is shared until both agree.</p>
<ul class="tile-list">
  {#each buddies ?? [] as buddy (buddy.gameId)}
    <li class="buddy">
      <Avatar avatar={buddy.avatar} size={38} />
      <div>
        <button class="link" onclick={() => openPanel('profile', buddy.gameId)}>{buddy.name}</button>
        {#if buddy.state === 'paired'}
          <small>
            {buddy.focusingUntil && buddy.focusingUntil > game.now ? `Focusing now, ${duration(buddy.focusingUntil - game.now)} left. ` : ''}
            Today {buddy.todayMinutes} min. Week {buddy.weekMinutes}{buddy.weeklyGoal ? ` of ${buddy.weeklyGoal}` : ''} min. Streak {buddy.streak}.
            {buddy.trust?.score != null ? `Trust ${buddy.trust.score} (${buddy.trust.label}).` : ''}
          </small>
          {#if buddy.weeklyGoal}<span class="track"><i style:width="{Math.min(100, (buddy.weekMinutes / buddy.weeklyGoal) * 100)}%"></i></span>{/if}
        {:else}
          <small>{buddy.state === 'invited' ? 'Waiting for their answer.' : 'Wants to be your buddy.'}</small>
        {/if}
      </div>
      <span class="actions">
        {#if buddy.state === 'invites_you'}<button class="piece gold" disabled={busy} onclick={() => change(buddy.gameId, true)}>Accept</button>{/if}
        <button class="link" disabled={busy} onclick={() => change(buddy.gameId, false)}>{buddy.state === 'paired' ? 'End' : 'Remove'}</button>
      </span>
    </li>
  {:else}
    <li class="muted">{buddies ? 'No buddies yet. Ask a friend for their game ID.' : 'Loading'}</li>
  {/each}
</ul>
<form onsubmit={(e) => { e.preventDefault(); void change(gameId.trim(), true); }}>
  <input bind:value={gameId} maxlength="40" placeholder="Their game ID, like HX-XXXX-XXXX" aria-label="Buddy's game ID" />
  <button class="piece" disabled={busy || !gameId.trim()}>Invite</button>
</form>

<style>
  .buddy { display: grid; grid-template-columns: auto 1fr auto; gap: 9px; align-items: center; }
  .buddy div { display: grid; min-width: 0; justify-items: start; }
  small { color: var(--mist); }
  .actions { display: flex; gap: 6px; align-items: center; }
  .track { width: 100%; height: 6px; border-radius: 3px; background: var(--field); overflow: hidden; margin-top: 4px; }
  .track i { display: block; height: 100%; background: var(--good); }
  form { display: flex; gap: 7px; }
</style>
