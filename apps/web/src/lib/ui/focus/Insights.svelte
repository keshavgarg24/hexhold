<script lang="ts">
  import type { FocusInsights } from '@hexhold/shared';
  import { api } from '../../state/api';
  import { game } from '../../state/game.svelte';

  let insights = $state.raw<FocusInsights | null>(null);
  void api.insights().then((i) => (insights = i)).catch((e: Error) => game.notify(e.message, 'bad'));

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const peakHour = $derived(Math.max(1, ...(insights?.byHour ?? [])));
  const peakDay = $derived(Math.max(1, ...(insights?.byWeekday ?? [])));

  const facts = $derived(
    insights
      ? [
          ['Sessions finished', percent(insights.finishedShare)],
          ['Goals reached', percent(insights.goalsReachedShare)],
          ['Average session', `${insights.averageMinutes} min`],
          ['Distractions per hour', String(insights.distractionsPerHour)],
          ['Presence checks answered', insights.checksAnsweredShare === null ? 'None yet' : percent(insights.checksAnsweredShare)],
          ['Time verified', percent(insights.verifiedShare)],
          ['Focus rating', insights.averageRating === null ? 'Not rated' : `${insights.averageRating} of 5`],
          ['Best hour', insights.bestHour === null ? 'Not enough yet' : hour(insights.bestHour)],
        ]
      : [],
  );
</script>

<h3>Insights, last 90 days</h3>
{#if !insights}
  <p class="muted">Working them out</p>
{:else if !insights.sessions}
  <p class="muted">Finish a session and your patterns will show here. Only you can see them.</p>
{:else}
  <dl>
    {#each facts as [label, value] (label)}<div><dt>{label}</dt><dd>{value}</dd></div>{/each}
  </dl>
  <p class="muted">Minutes by hour of the day</p>
  <div class="bars" role="img" aria-label="Minutes focused at each hour. Best at {insights.bestHour === null ? 'no hour yet' : hour(insights.bestHour)}.">
    {#each insights.byHour as minutes, h (h)}<i style:height="{(minutes / peakHour) * 100}%" title="{hour(h)}: {minutes} min"></i>{/each}
  </div>
  <p class="axis"><span>00:00</span><span>12:00</span><span>23:00</span></p>
  <p class="muted">Minutes by weekday</p>
  <ul>
    {#each insights.byWeekday as minutes, d (d)}
      <li><span>{DAYS[d]}</span><i style:width="{(minutes / peakDay) * 100}%"></i><small>{minutes}</small></li>
    {/each}
  </ul>
  <button class="piece" onclick={() => api.focusExport().catch((e: Error) => game.notify(e.message, 'bad'))}>Download my history (CSV)</button>
{/if}

<style>
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  dl div { background: var(--panel-raised); border-radius: 10px; padding: 7px 9px; }
  dt { font-size: 0.7rem; color: var(--mist); }
  dd { font: 800 1.1rem var(--display); color: var(--gold); }
  .bars { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; height: 70px; align-items: end; }
  .bars i { background: var(--good); border-radius: 2px 2px 0 0; min-height: 2px; }
  .axis { display: flex; justify-content: space-between; font-size: 0.66rem; color: var(--mist); }
  ul { list-style: none; display: grid; gap: 4px; }
  li { display: grid; grid-template-columns: 34px 1fr 40px; gap: 6px; align-items: center; font-size: 0.76rem; }
  li i { height: 9px; background: var(--gold); border-radius: 4px; min-width: 2px; }
  small { color: var(--mist); text-align: right; }
</style>
