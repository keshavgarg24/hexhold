<script lang="ts">
  import Loader from '../Loader.svelte';
  import {
    CHECK_MIN_MINUTES,
    FLAG_NAMES,
    FOCUS_DAILY_REWARDED_MINUTES,
    FOCUS_PARTIAL_MINUTES,
    
    LEVEL_NAMES,
    dayKey,
  } from '@hexhold/shared';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { count, duration } from '../../state/format';
  import { focusState } from '../../state/focus.svelte';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';
  import { presence } from '../../state/presence.svelte';
  import FinishForm from '../FinishForm.svelte';
  import Buddies from '../focus/Buddies.svelte';
  import Insights from '../focus/Insights.svelte';
  import SprintBoard from '../SprintBoard.svelte';

  const WEEKS = 18;
  const offset = -new Date().getTimezoneOffset();

  let minutes = $state(25);
  const MODES = [
    { name: 'Warm up', minutes: 15, icon: '🌱', about: 'get moving' },
    { name: 'Pomodoro', minutes: 25, icon: '🍅', about: 'one clear task' },
    { name: 'Deep work', minutes: 50, icon: '🧠', about: 'hard problems' },
    { name: 'Expedition', minutes: 90, icon: '🏔️', about: 'long haul' },
  ];
  let goal = $state('');
  let taskId = $state('');
  let shareGoal = $state(false);
  let newTask = $state('');
  let busy = $state(false);
  let stopping = $state(false);
  let tab = $state<'timer' | 'insights' | 'buddies'>('timer');
  let estimate = $state(0);
  let planToday = $state(true);

  void focusState.load();

  const data = $derived(focusState.data);
  const session = $derived(focusState.current);
  const rate = $derived(game.rules.suppliesPerFocusMinute);
  const openTasks = $derived(data?.tasks.filter((t) => !t.doneAt) ?? []);
  const today = dayKey(Date.now(), offset);
  const planned = $derived(data?.tasks.filter((t) => t.plannedDay === today) ?? []);
  const plannedDone = $derived(planned.filter((t) => t.doneAt).length);
  const sorted = $derived(
    [...(data?.tasks ?? [])].sort(
      (a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || Number(b.plannedDay === today) - Number(a.plannedDay === today),
    ),
  );
  const checking = $derived(game.room?.verification !== 'open');
  const goalShare = $derived(data?.stats.dailyGoal ? Math.min(1, data.stats.todayMinutes / data.stats.dailyGoal) : 0);

  /** Columns of weeks ending today, each cell a day. */
  const calendar = $derived.by(() => {
    const totals = new Map(data?.stats.days ?? []);
    const today = new Date(Date.now() + offset * 60_000);
    const total = (WEEKS - 1) * 7 + today.getUTCDay() + 1;
    return Array.from({ length: total }, (_, i) => {
      const day = dayKey(Date.now() - (total - 1 - i) * 86_400_000, offset);
      const done = totals.get(day) ?? 0;
      return { day, done, level: done === 0 ? 0 : done < 25 ? 1 : done < 60 ? 2 : done < 120 ? 3 : 4 };
    });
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

  function pickTask(id: string) {
    taskId = id;
    const task = openTasks.find((t) => t.id === id);
    if (task) goal = task.title.slice(0, 120);
  }

  const start = (event: SubmitEvent) => {
    event.preventDefault();
    void run(async () => {
      await focusState.start({ minutes, goal, taskId: taskId || null, shareGoal });
      goal = '';
      taskId = '';
    });
  };
</script>

{#if focusState.error}<p class="problem" role="alert">{focusState.error}</p>{/if}

<div class="row" role="group" aria-label="Focus sections">
  {#each [['timer', 'Timer and tasks'], ['insights', 'Insights'], ['buddies', 'Buddies']] as const as [id, label] (id)}
    <button class="piece" aria-pressed={tab === id} onclick={() => (tab = id)}>{label}</button>
  {/each}
</div>

{#if tab === 'insights'}
  <Insights />
{:else if tab === 'buddies'}
  <Buddies />
{:else}

{#if !game.isPublic}
  <SprintBoard />
  <h3>Your own timer</h3>
{/if}

{#if focusState.result}
  {@const result = focusState.result}
  <div class="result">
    {#if result.status === 'abandoned'}
      <strong>Stopped early</strong>
      <p>Sessions count after {FOCUS_PARTIAL_MINUTES} minutes. Try a shorter one next time.</p>
    {:else}
      <strong>{result.focused} focused minutes. Well done.</strong>
      <p>You earned {result.supplies} supplies and {result.xp} experience{result.status === 'partial' ? ', at half rate for stopping early' : ''}.</p>
      <p><span class="chip">{LEVEL_NAMES[result.level]}</span>{#if result.checksAsked} {result.checksAnswered} of {result.checksAsked} presence checks answered.{/if}</p>
      {#if result.flags.length}<p class="muted">Noted: {result.flags.map((f) => FLAG_NAMES[f]).join('. ')}.</p>{/if}
      <p class="muted">Take a short break before the next one.</p>
    {/if}
    <button class="piece" onclick={() => (focusState.result = null)}>Close</button>
  </div>
{/if}

{#if session}
  <div class="result">
    <strong>{session.goal}</strong>
    <p>{focusState.remaining ? `${duration(focusState.remaining)} left` : 'Time is up. Say how it went.'}</p>
    {#if focusState.remaining && stopping}
      <p>Stop now? Under {FOCUS_PARTIAL_MINUTES} minutes earns nothing; after that you get half rate.</p>
      <div class="row">
        <button class="piece danger" disabled={busy} onclick={() => run(() => focusState.finish({ reached: 'partly' }))}>Stop session</button>
        <button class="piece" onclick={() => (stopping = false)}>Keep going</button>
      </div>
    {:else if focusState.remaining}
      <button class="link" onclick={() => (stopping = true)}>End early</button>
    {:else}
      <FinishForm />
    {/if}
  </div>
{:else}
  <form class="stack" onsubmit={start}>
    <label class="field">What will you get done?
      <input bind:value={goal} maxlength="120" placeholder="One clear outcome, for example: finish the report intro" required />
    </label>
    {#if openTasks.length}
      <label class="field">Count it towards a task
        <select value={taskId} onchange={(e) => pickTask(e.currentTarget.value)}>
          <option value="">No task</option>
          {#each openTasks as task (task.id)}<option value={task.id}>{task.title}</option>{/each}
        </select>
      </label>
    {/if}
    <div class="modes" role="group" aria-label="Session length">
      {#each MODES as mode (mode.minutes)}
        <button type="button" class="mode" aria-pressed={minutes === mode.minutes} onclick={() => (minutes = mode.minutes)}>
          <span aria-hidden="true">{mode.icon}</span><b>{mode.name}</b><small>{mode.minutes} min · {mode.about}</small>
        </button>
      {/each}
    </div>
    <label class="field">Or choose your own length (minutes)<input type="number" min="5" max="180" bind:value={minutes} /></label>
    <label class="check"><input type="checkbox" bind:checked={shareGoal} />Let others in this room read my goal</label>
    <label class="check"><input type="checkbox" checked={focusState.sound} onchange={(e) => focusState.setSound(e.currentTarget.checked)} />Chime and notify me when time is up</label>
    {#if presence.canDetect}
      <label class="check"><input type="checkbox" checked={presence.auto} onchange={(e) => presence.setAuto(e.currentTarget.checked)} />Answer presence checks automatically while my computer is in use</label>
    {/if}
    <p class="muted">
      Earns up to {Math.round((Number(minutes) || 0) * rate)} supplies for {game.room?.name ?? 'this room'}.
      Moves pause while the timer runs. Rewards stop after {FOCUS_DAILY_REWARDED_MINUTES / 60} hours a day.
      {#if checking}
        {Number(minutes) >= CHECK_MIN_MINUTES ? 'At moments only the server knows, you will be asked to confirm you are there; supplies follow the share you answer.' : `Under ${CHECK_MIN_MINUTES} minutes there are no checks, so it earns half.`}
      {/if}
    </p>
    <button class="piece gold start" disabled={busy || !goal.trim() || !(minutes >= 5 && minutes <= 180)}>{goal.trim() ? `Start ${minutes} minutes` : 'Name your goal to start'}</button>
  </form>
{/if}

{#if data}
  <div class="trust">
    <b>{data.stats.trust.score ?? 'New'}</b>
    <p><strong>{data.stats.trust.score === null ? 'Trust score builds after three sessions' : `Trust: ${data.stats.trust.label}`}</strong><br />
      <span class="muted">From the last 30 days: presence checks answered, evidence you added, reviews from teammates, and unusual patterns.</span></p>
  </div>
  <div class="numbers">
    <div><b>{data.stats.streak}</b><span>day streak</span></div>
    <div><b>{data.stats.todayMinutes}</b><span>minutes today</span></div>
    <div><b>{data.stats.weekMinutes}</b><span>this week</span></div>
    <div><b>{data.stats.bestStreak}</b><span>best streak</span></div>
  </div>
  <label class="field">Daily goal: {data.stats.dailyGoal ? `${data.stats.dailyGoal} minutes` : 'off'}
    <input type="range" min="0" max="480" step="5" value={data.stats.dailyGoal}
      onchange={(e) => run(async () => { await api.dailyGoal(Number(e.currentTarget.value)); await focusState.load(); })} />
  </label>
  {#if data.stats.dailyGoal}
    <div class="track" role="progressbar" aria-label="Daily goal" aria-valuenow={Math.round(goalShare * 100)} aria-valuemin="0" aria-valuemax="100"><i style:width="{goalShare * 100}%"></i></div>
  {/if}

  <label class="field">Weekly goal: {data.stats.weeklyGoal ? `${data.stats.weekMinutes} of ${data.stats.weeklyGoal} minutes` : 'off'}
    <input type="range" min="0" max="2400" step="60" value={data.stats.weeklyGoal}
      onchange={(e) => run(async () => { await api.goals({ weeklyMinutes: Number(e.currentTarget.value) }); await focusState.load(); })} />
  </label>

  <h3>Your focus calendar</h3>
  <div class="calendar" role="img" aria-label="{count(data.stats.sessions, 'session')}, {data.stats.totalMinutes} minutes in total">
    {#each calendar as cell (cell.day)}<i class="l{cell.level}" title="{cell.day}: {cell.done} minutes"></i>{/each}
  </div>
  <p class="muted">{count(data.stats.sessions, 'session')}, {Math.round(data.stats.totalMinutes / 6) / 10} hours in total.</p>

  <h3>Tasks{planned.length ? `: ${plannedDone} of ${planned.length} planned for today done` : ''}</h3>
  <form class="add" onsubmit={(e) => { e.preventDefault(); void run(async () => { await api.addTask({ title: newTask, estimate: Number(estimate) || 0, plannedDay: planToday ? today : '' }); newTask = ''; estimate = 0; await focusState.load(); }); }}>
    <input bind:value={newTask} maxlength="140" placeholder="Add something you want to finish" aria-label="New task" />
    <input class="custom" type="number" min="0" max="6000" step="5" bind:value={estimate} aria-label="Expected minutes, 0 for no guess" title="Expected minutes" />
    <button class="piece" disabled={busy || !newTask.trim()}>Add</button>
  </form>
  <label class="check"><input type="checkbox" bind:checked={planToday} />Plan new tasks for today</label>
  <ul class="tile-list">
    {#each sorted as task (task.id)}
      <li class="task">
        <label>
          <input type="checkbox" checked={!!task.doneAt} onchange={(e) => run(async () => { await api.updateTask(task.id, { done: e.currentTarget.checked }); await focusState.load(); })} />
          <span class:done={task.doneAt}>{task.title}</span>
        </label>
        {#if task.focusMinutes || task.estimate}<small title="Focused time, and your estimate">{task.focusMinutes}{task.estimate ? `/${task.estimate}` : ''} min</small>{/if}
        {#if !task.doneAt}
          <button class="today" aria-pressed={task.plannedDay === today} onclick={() => run(async () => { await api.updateTask(task.id, { plannedDay: task.plannedDay === today ? '' : today }); await focusState.load(); })}>Today</button>
        {/if}
        <button class="remove" aria-label="Delete task {task.title}" onclick={() => run(async () => { await api.deleteTask(task.id); await focusState.load(); })}>×</button>
      </li>
    {:else}
      <li class="muted">No tasks yet. Break your work into pieces you could finish in a session or two.</li>
    {/each}
  </ul>

  <h3>Focusing now in {game.room?.name ?? 'this room'}</h3>
  <ul class="tile-list">
    {#each game.focusing.filter((p) => p.endsAt > game.now) as peer (peer.gameId)}
      <li class="peer">
        <Avatar avatar={peer.avatar} size={36} />
        <button class="link" onclick={() => openPanel('profile', peer.gameId)}>{peer.name}</button>
        <small>{peer.goal ?? 'Working quietly'} · {duration(peer.endsAt - game.now)} left</small>
      </li>
    {:else}
      <li class="muted">Nobody right now. Rooms make good study halls: start one and invite friends.</li>
    {/each}
  </ul>

  {#if data.recent.length}
    <h3>Recent sessions</h3>
    <ul class="tile-list">
      {#each data.recent.slice(0, 8) as past (past.id)}
        <li>
          <strong>{past.goal}</strong>
          <p class="muted">{past.focused} of {past.minutes} min, {past.status}{past.reached === 'yes' ? ', goal reached' : ''}, {LEVEL_NAMES[past.level].toLowerCase()}, {new Date(past.startedAt).toLocaleDateString()}</p>
        </li>
      {/each}
    </ul>
  {/if}
{:else if !focusState.error}
  <Loader label="Counting your focus" />
{/if}
{/if}

<style>
  .modes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .mode { display: grid; gap: 1px; text-align: left; padding: 10px 12px; border: 2px solid var(--rim); border-radius: 14px; background: var(--panel-raised); cursor: pointer; }
  .mode span { font-size: 1.3rem; }
  .mode small { color: var(--mist); font-size: 0.7rem; }
  .mode[aria-pressed='true'] { border-color: var(--gold); box-shadow: 0 4px 0 var(--gold-deep); }
  .start { padding-block: 13px; font-size: 1rem; }
  .result { background: var(--panel-raised); border-radius: 12px; padding: 12px; display: grid; gap: 6px; }
  .custom { width: 84px !important; }
  .trust { display: flex; gap: 12px; align-items: center; background: var(--panel-raised); border-radius: 12px; padding: 10px 12px; font-size: 0.8rem; }
  .trust b { font: 800 1.5rem var(--display); color: var(--gold); min-width: 56px; text-align: center; }
  .today { border: 1px solid var(--rim); background: none; border-radius: 99px; font-size: 0.68rem; padding: 2px 8px; cursor: pointer; color: var(--mist); }
  .today[aria-pressed='true'] { background: var(--gold); color: var(--deep); border-color: var(--gold); }
  .check { display: flex; gap: 9px; align-items: center; }
  .numbers { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .numbers div { background: var(--panel-raised); border-radius: 10px; padding: 8px 4px; display: grid; text-align: center; }
  .numbers b { font: 800 1.35rem var(--display); color: var(--gold); }
  .numbers span { font-size: 0.68rem; color: var(--mist); }
  .track { height: 8px; border-radius: 4px; background: var(--field); overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--good); }
  .calendar { display: grid; grid-template-rows: repeat(7, 13px); grid-auto-flow: column; grid-auto-columns: 1fr; gap: 3px; }
  .calendar i { border-radius: 3px; background: var(--field); }
  .calendar .l1 { background: #2f6b52; }
  .calendar .l2 { background: #3f9a62; }
  .calendar .l3 { background: #6fc96f; }
  .calendar .l4 { background: var(--gold); }
  .add { display: flex; gap: 7px; }
  .task { display: flex; gap: 8px; align-items: center; }
  .task label { flex: 1; display: flex; gap: 9px; align-items: center; min-width: 0; overflow-wrap: anywhere; }
  .done { text-decoration: line-through; color: var(--mist); }
  .remove { border: 0; background: none; font-size: 1.3rem; cursor: pointer; }
  small { color: var(--mist); }
  .peer { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; justify-items: start; align-items: center; }
  .peer :global(span) { grid-row: span 2; }
</style>
