<script lang="ts">
  import type { Account } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import WorldMap from './lib/map/WorldMap.svelte';
  import { focusState } from './lib/state/focus.svelte';
  import { game } from './lib/state/game.svelte';
  import { token } from './lib/state/session';
  import { askForHelp, support } from './lib/state/support.svelte';
  import SupportDialog from './lib/ui/SupportDialog.svelte';
  import { tour } from './lib/state/tour.svelte';
  import { closePanel, openPanel, ui } from './lib/state/ui.svelte';
  import './lib/ui/hud.css';
  import PlaceSearch from './lib/ui/search/PlaceSearch.svelte';
  import AwayDialog from './lib/ui/AwayDialog.svelte';
  import Brand from './lib/ui/Brand.svelte';
  import DiscoveryDialog from './lib/ui/DiscoveryDialog.svelte';
  import Dock from './lib/ui/Dock.svelte';
  import FocusBar from './lib/ui/FocusBar.svelte';
  import PaintBar from './lib/ui/PaintBar.svelte';
  import SideBar from './lib/ui/SideBar.svelte';
  import Eggs from './lib/ui/Eggs.svelte';
  import ChatDock from './lib/ui/chat/ChatDock.svelte';
  import CheckInPrompt from './lib/ui/CheckInPrompt.svelte';
  import LandfallBar from './lib/ui/LandfallBar.svelte';
  import LocateCard from './lib/ui/LocateCard.svelte';
  import MapTools from './lib/ui/MapTools.svelte';
  import Notices from './lib/ui/Notices.svelte';
  import Panel from './lib/ui/Panel.svelte';
  import Pennants from './lib/ui/Pennants.svelte';
  import RecoveryKey from './lib/ui/RecoveryKey.svelte';
  import SprintChip from './lib/ui/SprintChip.svelte';
  import TileCard from './lib/ui/TileCard.svelte';
  import Tour from './lib/ui/Tour.svelte';
  import Welcome from './lib/ui/Welcome.svelte';
  import Companions from './lib/ui/Companions.svelte';
  import AppBanner from './lib/ui/AppBanner.svelte';
  import CommandPalette from './lib/ui/CommandPalette.svelte';

  let map = $state<ReturnType<typeof WorldMap>>();
  let account = $state<Account | null>(null);
  /** Set for a brand new explorer, who is walked through making their profile. */
  let onboarding = $state(false);
  let parchment = $state(false);
  let crestTaps = $state(0);
  // Someone with a saved session should not see the joining card flash up while it resumes.
  let hasSession = $state(token.get() !== null);

  // A session can be running from before this page was opened, so ask on every sign-in.
  const signedInAs = $derived(game.self?.id ?? null);
  $effect(() => {
    const id = signedInAs;
    untrack(() => {
      if (!id) return focusState.reset();
      void focusState.load();
      if (game.roomInvite || game.roomLink) openPanel('rooms');
    });
  });

  $effect(() => {
    if (game.self) {
      hasSession = true;
      untrack(() => void tour.syncWithAccount());
    } else if (game.status === 'online') hasSession = token.get() !== null;
  });

  // Someone without an account can still see the room a link points to.
  if (game.roomLink) openPanel('rooms');

  // The privacy and terms pages link straight to the report form.
  const asked = new URL(location.href);
  const topic = asked.searchParams.get('report');
  if (topic !== null) {
    askForHelp(topic === 'privacy' || topic === 'abuse' ? topic : 'problem', 'link');
    asked.searchParams.delete('report');
    history.replaceState(null, '', asked);
  }

  // Picking a place on the map puts its card where the open panel was.
  $effect(() => {
    if (ui.selected) untrack(() => ui.panel && closePanel());
  });

  // The tour never opens over the joining card; there it is offered by a button instead.
  $effect(() => {
    if (game.self) untrack(() => tour.autoStart());
  });
</script>

<main>
  <WorldMap bind:this={map} {parchment} />

  <div class="hud" class:with-panel={!!ui.panel}>
    <div class="hud-col hud-start">
      <div class="hud-brand"><Brand oncrest={() => crestTaps++} /></div>
      <div class="hud-left">
        {#if game.self}
          <ChatDock />
        {:else if !hasSession && !ui.panel}
          <Welcome onaccount={(created) => ((account = created), (onboarding = true))} ontour={() => tour.restart()} />
        {/if}
      </div>
    </div>

    <div class="hud-col hud-middle">
      <div class="hud-top">
        {#if !ui.panel}<Pennants />{/if}
        {#if game.self}
          <CheckInPrompt />
          <SprintChip />
        {/if}
        <Notices />
      </div>
      <div class="hud-centre">
        {#if game.self}<FocusBar />{/if}
      </div>
    </div>

    {#if !ui.panel}
      <div class="hud-col hud-end">
        <div class="hud-search"><PlaceSearch floating /></div>
        <div class="hud-side"><SideBar /></div>
        <div class="hud-corner">
          <div class="hud-card">
            {#if ui.brush}
              <PaintBar />
            {:else if ui.locating}
              <LocateCard />
            {:else if ui.selected}
              <TileCard />
            {:else if game.me && !game.me.capital && !game.myFocus}
              <LandfallBar />
            {/if}
          </div>
          <div class="hud-tools"><MapTools onzoom={(step) => map?.zoom(step)} /></div>
        </div>
      </div>
    {:else}
      <div class="hud-panel">
        <Panel
          ontour={() => tour.restart()}
          onaccount={(created) => (account = created)}
          mapCentre={() => map?.centre() ?? { lat: 20, lng: 10 }}
        />
      </div>
    {/if}

    {#if game.self}
      <div class="hud-dock"><Dock /></div>
    {/if}
  </div>

  {#if account}
    <RecoveryKey {account} onclose={() => (account = null)} />
  {:else if onboarding && game.self}
    {#await import('./lib/ui/Onboarding.svelte') then view}
      <view.default onclose={() => (onboarding = false)} />
    {/await}
  {:else}
    <Tour />
    {#if game.discovery}<DiscoveryDialog />{:else}<AwayDialog />{/if}
  {/if}

  {#if support.open}<SupportDialog />{/if}

  <Companions />
  <AppBanner />
  <CommandPalette />

  <Eggs bind:parchment taps={crestTaps} />
</main>
