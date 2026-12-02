<script lang="ts">
  import { xpForLevel } from '@hexhold/shared';
  import { count } from '../state/format';
  import { game } from '../state/game.svelte';
  import { closePanel, openPanel, ui, type PanelKind } from '../state/ui.svelte';

  const energy = $derived(game.energy);
  const full = $derived(!!energy && energy.value >= energy.max);
  const progress = $derived.by(() => {
    const from = xpForLevel(game.level);
    return ((game.self?.xp ?? 0) - from) / (xpForLevel(game.level + 1) - from);
  });
  const atRisk = $derived(game.network.supply[0]);

  const tabs: { kind: PanelKind; label: string; also: PanelKind[] }[] = [
    { kind: 'focus', label: 'Focus', also: [] },
    { kind: 'places', label: 'Places', also: [] },
    { kind: 'rooms', label: 'Rooms', also: [] },
    { kind: 'lifeline', label: 'Supply', also: [] },
    { kind: 'people', label: 'People', also: ['banner', 'standings'] },
    { kind: 'messages', label: 'Messages', also: ['thread'] },
    { kind: 'profile', label: 'Me', also: ['edit-profile', 'figure'] },
    { kind: 'help', label: 'Help', also: [] },
  ];

  const active = (tab: (typeof tabs)[number]) => {
    const panel = ui.panel;
    if (!panel || (tab.kind === 'profile' && panel.gameId)) return false;
    return panel.kind === tab.kind || tab.also.includes(panel.kind);
  };
</script>

<section class="dock surface" aria-label="Your status and menu">
  {#if energy && game.self}
    <div data-tour="energy">
      <div class="reading">
        <strong>{energy.value}</strong>
        <span>of {energy.max} energy{full ? ', full' : energy.regenMs ? `, +1 in ${((energy.regenMs * (1 - energy.progress)) / 1000).toFixed(0)}s` : ', from focus only'}</span>
        {#if energy.supplies}<span class="supplies" title="Earned by focusing">+{energy.supplies} supplies</span>{/if}
        <span class="level">Level {game.level} {game.title}</span>
      </div>
      <div class="meter" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax={energy.max} aria-valuenow={energy.value}>
        <i style:width="{(energy.value / energy.max) * 100}%"></i>
        <!-- At most 30 notches: any finer and the gaps would hide the bar on a narrow screen. -->
        <span style:--cells={Math.min(energy.max, 30)}></span>
      </div>
      <div class="detail">
        <span>{count(game.self.stats.cells, 'cell')}, {count(game.self.stats.points, 'point')}, {count(game.self.stats.wonders, 'wonder')}</span>
        <span class="experience" title="Experience towards the next level"><i style:width="{progress * 100}%"></i></span>
      </div>
    </div>
  {/if}

  <nav>
    {#each tabs as tab (tab.kind)}
      <button
        data-tour="nav-{tab.kind}"
        aria-pressed={active(tab)}
        onclick={() => (active(tab) ? closePanel() : openPanel(tab.kind))}
      >
        {tab.label}
        {#if tab.kind === 'messages' && game.unread > 0}<b>{game.unread > 99 ? '99+' : game.unread}</b>{/if}
        {#if tab.kind === 'lifeline' && atRisk > 0}<b class="risk">{atRisk}</b>{/if}
      </button>
    {/each}
  </nav>
</section>

<style>
  .dock {
    width: min(660px, 100%);
    padding: 10px 12px;
    display: grid;
    gap: 9px;
  }

  .reading {
    overflow: hidden;
    display: flex;
    align-items: baseline;
    gap: 6px;
    color: var(--mist);
    font-size: 0.78rem;
    white-space: nowrap;
  }

  strong {
    font: 800 1.6rem/1 var(--display);
    color: var(--gold);
    font-variant-numeric: tabular-nums;
  }

  .level {
    margin-left: auto;
    color: var(--bone);
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .supplies {
    color: var(--good);
    font-weight: 800;
  }

  .meter {
    position: relative;
    height: 12px;
    margin-top: 5px;
    border-radius: 4px;
    overflow: hidden;
    background: var(--field);
  }

  .meter i {
    display: block;
    height: 100%;
    background: var(--gold);
    transition: width 0.25s;
  }

  .meter span {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(90deg, transparent 0 calc(100% / var(--cells) - 2px), var(--panel) 0 calc(100% / var(--cells)));
  }

  .detail {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: 5px;
    font-size: 0.74rem;
    color: var(--mist);
  }

  .experience {
    width: 90px;
    height: 5px;
    border-radius: 3px;
    background: var(--field);
    overflow: hidden;
  }

  .experience i {
    display: block;
    height: 100%;
    background: var(--good);
  }

  nav {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(56px, 1fr));
    gap: 5px;
  }

  nav button {
    position: relative;
    min-height: 38px;
    border: 0;
    border-radius: 9px;
    background: #2b5874;
    font-weight: 700;
    font-size: 0.8rem;
    cursor: pointer;
  }

  nav button[aria-pressed='true'] {
    background: var(--gold);
    color: var(--deep);
  }

  b {
    position: absolute;
    top: -7px;
    right: -3px;
    min-width: 19px;
    padding: 0 5px;
    border-radius: 99px;
    background: var(--danger);
    color: #26070a;
    font-size: 0.68rem;
    line-height: 19px;
  }

  .risk {
    background: #ff9d4d;
  }

  @media (max-width: 760px) {
    .dock {
      width: 100%;
      border-radius: 16px 16px 0 0;
      padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
      gap: 7px;
    }

    nav {
      grid-template-columns: repeat(4, 1fr);
      gap: 3px;
    }

    nav button {
      min-height: 40px;
      font-size: 0.76rem;
      padding: 0 1px;
    }
  }
</style>
