<script lang="ts">
  import { FLAG_NAMES, LEVEL_NAMES, PURPOSES, type Sprint, sprintReport } from '@hexhold/shared';
  import { api } from '../state/api';
  import { untrack } from 'svelte';
  import Avatar from '../avatar/Avatar.svelte';
  import { count, duration } from '../state/format';
  import { game } from '../state/game.svelte';
  import { sprintState } from '../state/sprint.svelte';

  const purpose = $derived(PURPOSES[game.room?.purpose ?? 'friends']);
  let title = $state('');
  let minutes = $state(0);
  let goal = $state('');
  let busy = $state(false);

  const current = $derived(sprintState.current);
  const length = $derived(minutes || (purpose.lengths[0] as number));

  $effect(() => {
    void game.sprintSignal;
    void game.room?.id;
    untrack(() => void sprintState.load());
  });

  async function run(work: () => Promise<unknown>) {
    busy = true;
    try {
      await work();
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }

  async function copy(sprint: Sprint) {
    try {
      await navigator.clipboard.writeText(sprintReport(sprint));
      game.notify('Report copied.', 'good');
    } catch {
      game.notify('Copying is blocked in this browser.', 'bad');
    }
  }

  const mark = { yes: 'Done', partly: 'Partly', no: 'Not done' } as const;

  /** Reviews are open to everyone in the room, on finished work its owner chose to show. */
  const review = (sessionId: string, verdict: 'vouch' | 'question') =>
    run(async () => {
      await api.review(sessionId, verdict);
      await sprintState.load();
    });
</script>

<section aria-label="{purpose.block} board">
  <h3>{purpose.block} board</h3>
  {#if sprintState.error}<p class="problem">{sprintState.error}</p>{/if}

  {#if current}
    <div class="now">
      <strong>{current.title}</strong>
      <b role="timer">{duration(current.endsAt - game.now)}</b>
      <small>Started by {current.host.name}</small>
      {#if !sprintState.joined}
        <form onsubmit={(e) => { e.preventDefault(); void run(async () => { await sprintState.join(goal); goal = ''; }); }}>
          <input bind:value={goal} maxlength="120" placeholder={purpose.goalPrompt} aria-label={purpose.goalPrompt} required />
          <button class="piece gold" disabled={busy || !goal.trim()}>Join</button>
        </form>
      {/if}
      <ul>
        {#each current.members as member (member.gameId)}
          <li>
            <Avatar avatar={member.avatar} size={32} />
            <span><strong>{member.name}</strong>{member.goal}</span>
            <em class={member.reached ?? member.status}>{member.reached ? mark[member.reached] : member.status === 'running' ? 'Working' : 'Stopped'}</em>
          </li>
        {:else}
          <li class="muted">Nobody has joined yet.</li>
        {/each}
      </ul>
      {#if current.canEnd}
        <button class="link" disabled={busy} onclick={() => run(() => sprintState.end())}>Close the shared timer</button>
        <small>Anyone still working keeps their own timer.</small>
      {/if}
    </div>
  {:else}
    <form class="stack" onsubmit={(e) => { e.preventDefault(); void run(async () => { await sprintState.start(title.trim() || `${purpose.block} ${(sprintState.board?.past.length ?? 0) + 1}`, length); title = ''; }); }}>
      <input bind:value={title} maxlength="80" placeholder="Name this {purpose.block.toLowerCase()} (optional)" aria-label="Name" />
      <div class="row" role="group" aria-label="Length">
        {#each purpose.lengths as option (option)}
          <button type="button" class="piece" aria-pressed={length === option} onclick={() => (minutes = option)}>{option} min</button>
        {/each}
      </div>
      <button class="piece gold" disabled={busy}>Start for everyone</button>
    </form>
  {/if}

  {#if sprintState.board?.past.length}
    <h3>Reports</h3>
    <ul class="tile-list">
      {#each sprintState.board.past as past (past.id)}
        <li>
          <details>
            <summary>{past.title}: {past.members.filter((m) => m.reached === 'yes').length} of {count(past.members.length, 'goal')} reached</summary>
            <ul class="proof">
              {#each past.members as member (member.sessionId)}
                <li>
                  <p><strong>{member.name}</strong> <span class="chip">{LEVEL_NAMES[member.level]}</span> {member.focused} min</p>
                  <p>{member.goal}</p>
                  {#if member.note}<p class="muted">{member.note}</p>{/if}
                  {#if member.link}<a href={member.link} target="_blank" rel="noopener noreferrer nofollow ugc">{member.link}</a>{/if}
                  {#if member.flags.length}<p class="muted">{member.flags.map((f) => FLAG_NAMES[f]).join('. ')}</p>{/if}
                  {#if member.gameId !== game.self?.gameId && member.status !== 'running'}
                    <div class="row">
                      <button class="piece" aria-pressed={member.myReview === 'vouch'} disabled={busy} onclick={() => review(member.sessionId, 'vouch')}>Vouch ({member.vouches})</button>
                      <button class="piece" aria-pressed={member.myReview === 'question'} disabled={busy} onclick={() => review(member.sessionId, 'question')}>Question ({member.questions})</button>
                    </div>
                  {:else if member.vouches || member.questions}
                    <p class="muted">{member.vouches} vouched, {member.questions} questioned</p>
                  {/if}
                </li>
              {/each}
            </ul>
            <pre>{sprintReport(past)}</pre>
            <button class="piece" onclick={() => copy(past)}>Copy report</button>
          </details>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { display: grid; gap: 9px; }
  .now { background: var(--panel-raised); border-radius: 13px; padding: 12px; display: grid; gap: 7px; justify-items: start; }
  b { font: 800 2.1rem/1 var(--display); color: var(--gold); font-variant-numeric: tabular-nums; }
  small { color: var(--mist); }
  .now form { display: flex; gap: 7px; width: 100%; }
  .now ul { list-style: none; width: 100%; display: grid; gap: 6px; }
  .now li { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; }
  .now li span { display: grid; min-width: 0; overflow-wrap: anywhere; font-size: 0.82rem; }
  em { font-style: normal; font-size: 0.72rem; font-weight: 800; border-radius: 99px; padding: 2px 9px; background: var(--field); }
  em.yes { background: var(--good); color: #08301a; }
  em.partly { background: var(--gold); color: var(--deep); }
  em.running { color: var(--gold); }
  .proof { list-style: none; display: grid; gap: 7px; margin-top: 7px; font-size: 0.8rem; overflow-wrap: anywhere; }
  .proof li { background: var(--field); border-radius: 9px; padding: 8px; display: grid; gap: 4px; }
  .proof a { color: var(--gold); }
  pre { white-space: pre-wrap; font: 0.78rem/1.5 ui-monospace, monospace; background: var(--field); border-radius: 8px; padding: 9px; margin: 7px 0; user-select: all; }
  summary { cursor: pointer; font-weight: 700; }
</style>
