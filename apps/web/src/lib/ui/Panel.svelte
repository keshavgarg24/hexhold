<script lang="ts">
  import Loader from './Loader.svelte';
  import type { Account } from '@hexhold/shared';
  import { game } from '../state/game.svelte';
  import { closePanel, ui } from '../state/ui.svelte';
  import type { Component } from 'svelte';
  import type { PanelKind } from '../state/ui.svelte';

  // Each panel is downloaded the first time it is opened, so the first visit carries only the map.
  type LoadView = () => Promise<{ default: Component<any> }>;
  const VIEWS: Record<PanelKind, LoadView> = {
    profile: () => import('./panels/ProfilePanel.svelte'),
    'edit-profile': () => import('./panels/EditProfilePanel.svelte'),
    people: () => import('./panels/PeoplePanel.svelte'),
    messages: () => import('./panels/MessagesPanel.svelte'),
    thread: () => import('./panels/ThreadPanel.svelte'),
    banner: () => import('./panels/BannerPanel.svelte'),
    standings: () => import('./panels/StandingsPanel.svelte'),
    lifeline: () => import('./panels/LifelinePanel.svelte'),
    help: () => import('./panels/HelpPanel.svelte'),
    focus: () => import('./panels/FocusPanel.svelte'),
    rooms: () => import('./panels/RoomsPanel.svelte'),
    manage: () => import('./panels/ManagePanel.svelte'),
    places: () => import('./panels/PlacesPanel.svelte'),
    figure: () => import('./panels/FigurePanel.svelte'),
  };

  let {
    ontour,
    onaccount,
    mapCentre,
  }: { ontour: () => void; onaccount: (account: Account) => void; mapCentre: () => { lat: number; lng: number } } = $props();

  const TITLES = {
    profile: 'Explorer',
    'edit-profile': 'Edit your profile',
    people: 'Players',
    messages: 'Messages',
    thread: 'Conversation',
    banner: 'Banner',
    standings: 'Standings',
    lifeline: 'Lifeline',
    help: 'Help',
    focus: 'Focus',
    rooms: 'Rooms',
    manage: 'Manage room',
    places: 'Places',
    figure: 'Figure and emotes',
  } as const;

  const PRIVATE = new Set(['edit-profile', 'messages', 'thread', 'banner', 'lifeline', 'focus', 'figure', 'manage']);
  const locked = $derived(!game.self && !!ui.panel && (PRIVATE.has(ui.panel.kind) || (ui.panel.kind === 'profile' && !ui.panel.gameId)));
</script>

{#if ui.panel}
  <aside class="surface" aria-label={TITLES[ui.panel.kind]}>
    <header>
      <h2>{TITLES[ui.panel.kind]}</h2>
      <button onclick={closePanel} aria-label="Close panel">×</button>
    </header>
    <div class="body">
      {#if locked}
        <p>Create your explorer or sign in to use this.</p>
        <button class="piece gold" onclick={closePanel}>Back to joining</button>
      {:else}
        {#key `${ui.panel.kind}:${ui.panel.gameId ?? ''}:${game.self?.id ?? ''}`}
          {@const { kind, gameId } = ui.panel}
          {#await VIEWS[kind]()}
            <Loader label="Unrolling the map" />
          {:then view}
            <view.default
              {...kind === 'profile' ? { gameId: gameId ?? game.self?.gameId ?? '' } : {}}
              {...kind === 'thread' ? { gameId: gameId ?? '' } : {}}
              {...kind === 'rooms' ? { mapCentre } : {}}
              {...kind === 'manage' ? { roomId: gameId ?? '' } : {}}
              {...kind === 'help' ? { ontour, onaccount } : {}}
            />
          {:catch}
            <!-- Usually a new release replaced the files this tab was built from. -->
            <p class="problem" role="alert">This part of the app could not be downloaded. Check your connection, then reload.</p>
            <button class="piece gold" onclick={() => location.reload()}>Reload</button>
          {/await}
        {/key}
      {/if}
    </div>
  </aside>
{/if}

<style>
  aside {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    overflow: hidden;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 14px 16px 10px;
    border-bottom: 3px solid #0d2a3d;
  }

  h2 {
    font: 800 1.35rem var(--display);
  }

  header button {
    border: 0;
    background: none;
    font-size: 1.7rem;
    line-height: 1;
    padding: 0 4px;
    cursor: pointer;
  }

  .body {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px 16px 24px;
    display: grid;
    gap: 12px;
    align-content: start;
    font-size: 0.9rem;
  }

  @media (max-width: 760px) {
    aside {
      border-radius: 0 0 0 0;
    }
  }
</style>
