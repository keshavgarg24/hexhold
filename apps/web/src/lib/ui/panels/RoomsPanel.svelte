<script lang="ts">
  import Loader from '../Loader.svelte';
  import {
    DIRECTORY_SORTS,
    type DirectorySort,
    PUBLIC_ROOM_ID,
    PURPOSES,
    PURPOSE_IDS,
    type RoomPage,
    type RoomSummary,
    VERIFICATIONS,
    VISIBILITIES,
    inviteLink,
    roomLink,
  } from '@hexhold/shared';
  import RoomArt from '../rooms/RoomArt.svelte';
  import RoomWizard from '../rooms/RoomWizard.svelte';
  import { api } from '../../state/api';
  import { chatState } from '../../state/chat.svelte';
  import { count } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { currentRoom, enterRoom } from '../../state/socket';
  import { closePanel, openPanel, ui } from '../../state/ui.svelte';
  import PaintTools from '../PaintTools.svelte';

  let { mapCentre }: { mapCentre: () => { lat: number; lng: number } } = $props();

  const SORT_NAMES: Record<DirectorySort, string> = { active: 'Most active', new: 'Newest', members: 'Largest' };

  let view = $state<'mine' | 'browse' | 'create'>('mine');
  /** The room a shared link points to. */
  let linked = $state.raw<RoomSummary | null>(null);
  /** What the player came to do, for suggesting rooms. */
  let doing = $state('');
  let suggested = $state.raw<RoomSummary[] | null>(null);
  let mine = $state.raw<RoomSummary[] | null>(null);
  let directory = $state.raw<RoomPage | null>(null);
  let search = $state({ q: '', purpose: '', sort: 'active' as DirectorySort });
  let page = $state(0);
  let code = $state(game.roomInvite ?? '');
  let note = $state('');
  /** The room whose join request is being written. */
  let asking = $state<string | null>(null);
  let error = $state('');
  let busy = $state(false);
  let confirming = $state<string | null>(null);

  const here = $derived(game.room?.id ?? PUBLIC_ROOM_ID);
  if (!game.self) view = 'browse';

  async function load() {
    if (!game.self) return;
    try {
      mine = (await api.rooms()).mine;
    } catch (failure) {
      error = (failure as Error).message;
    }
  }
  void load();

  const wanted = game.roomLink;
  if (wanted) {
    api
      .roomPreview(wanted)
      .then((room) => (linked = room))
      .catch((failure: Error) => (error = failure.message));
  }

  async function suggest(purpose: string) {
    doing = purpose;
    suggested = null;
    await run(async () => {
      const found = await api.directory({ q: '', purpose, sort: 'active', page: 0 });
      const open = found.rooms.filter((r) => !r.isMember && r.members < r.rules.maxPlayers);
      // The busiest of each kind: ones to walk into, and ones to ask to join.
      suggested = [
        ...open.filter((r) => r.visibility === 'public').slice(0, 2),
        ...open.filter((r) => r.visibility === 'request').slice(0, 2),
      ];
    });
  }

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      game.notify(done, 'good');
    } catch {
      game.notify(`Copying is blocked here: ${text}`, 'info');
    }
  }

  // Waits for a pause in typing before searching.
  $effect(() => {
    if (view !== 'browse') return;
    const query = { ...search, q: search.q.trim(), page };
    let stale = false;
    const timer = setTimeout(() => {
      api
        .directory(query)
        .then((found) => {
          if (stale) return;
          directory = query.page && directory ? { rooms: [...directory.rooms, ...found.rooms], more: found.more } : found;
        })
        .catch((failure: Error) => !stale && (error = failure.message));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });

  async function run(work: () => Promise<unknown>) {
    busy = true;
    error = '';
    try {
      await work();
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }

  function go(id: string) {
    game.roomInvite = null;
    ui.brush = null;
    enterRoom(id);
    closePanel();
  }

  async function join(room: RoomSummary) {
    const result = await api.joinListed(room.id, note);
    if (result.isMember) return go(result.id);
    asking = null;
    note = '';
    game.notify('Your request is waiting for the owner.', 'good');
    if (directory) directory = { ...directory, rooms: directory.rooms.map((r) => (r.id === result.id ? result : r)) };
    if (linked?.id === result.id) linked = result;
    if (suggested) suggested = suggested.map((r) => (r.id === result.id ? result : r));
  }

  const describeMap = (room: RoomSummary) => {
    const base = room.map.base;
    const painted = room.map.edits.length ? ', hand painted' : '';
    if (base.kind === 'earth') return `Whole Earth${painted}`;
    if (base.kind === 'region') return `A ${base.radiusKm} km slice of Earth${painted}`;
    return `Invented land, ${base.radiusKm} km${painted}`;
  };
</script>

<div class="row" role="group" aria-label="Rooms">
  <button class="piece" aria-pressed={view === 'mine'} onclick={() => (view = 'mine')} disabled={!game.self}>My rooms</button>
  <button class="piece" aria-pressed={view === 'browse'} onclick={() => (view = 'browse')}>Find rooms</button>
  <button class="piece" aria-pressed={view === 'create'} onclick={() => (view = 'create')} disabled={!game.self}>Create</button>
</div>
{#if error}<p class="problem" role="alert">{error}</p>{/if}

{#snippet card(room: RoomSummary)}
  <div class="head">
    <RoomArt purpose={room.purpose} width={72} />
    <span><strong>{room.name}</strong><small>{PURPOSES[room.purpose].name}. {VISIBILITIES[room.visibility].name}{room.archived ? ', archived' : ''}</small></span>
  </div>
  <p class="muted">{describeMap(room)}. {count(room.members, 'member')}, {room.online} online. {VERIFICATIONS[room.verification].name}.{room.owner && !room.isOwner ? ` Run by ${room.owner.name}.` : ''}</p>
  {#if room.description}<p>{room.description}</p>{/if}
{/snippet}

{#snippet entry(room: RoomSummary)}
  <div class="row">
    {#if room.isMember}
      <button class="piece gold" disabled={here === room.id} onclick={() => go(room.id)}>{here === room.id ? 'You are here' : 'Enter'}</button>
    {:else if room.requested}
      <span class="chip">Waiting for approval</span>
    {:else if room.members >= room.rules.maxPlayers}
      <span class="chip">Full</span>
    {:else if room.visibility === 'request' && asking !== room.id}
      <button class="piece" disabled={!game.self} onclick={() => ((asking = room.id), (note = ''))}>Ask to join</button>
    {:else if room.visibility === 'public'}
      <button class="piece gold" disabled={!game.self || busy} onclick={() => run(() => join(room))}>Join</button>
    {/if}
  </div>
  {#if asking === room.id}
    <form class="join" onsubmit={(e) => { e.preventDefault(); void run(() => join(room)); }}>
      <input bind:value={note} maxlength="200" placeholder="A word to the owner (optional)" aria-label="Message to the owner" />
      <button class="piece gold" disabled={busy}>Send</button>
    </form>
  {/if}
{/snippet}

{#if linked}
  <ul class="tile-list">
    <li class="linked">
      <small>Opened from a link</small>
      {@render card(linked)}
      {@render entry(linked)}
    </li>
  </ul>
{/if}

{#if view === 'mine'}
  {#if currentRoom() !== PUBLIC_ROOM_ID}
    <button class="piece gold" onclick={() => go(PUBLIC_ROOM_ID)}>Back to the public world</button>
  {/if}

  <form class="join" onsubmit={(e) => { e.preventDefault(); void run(async () => go((await api.joinRoom(code.trim().toUpperCase())).id)); }}>
    <input bind:value={code} maxlength="8" placeholder="8-letter invite code" aria-label="Room invite code" autocapitalize="characters" />
    <button class="piece gold" disabled={busy || code.trim().length !== 8}>Join</button>
  </form>

  <ul class="tile-list">
    {#each mine ?? [] as room (room.id)}
      <li>
        {@render card(room)}
        {#if room.announcement}<p class="announcement">{room.announcement}</p>{/if}
        <div class="row">
          <button class="piece gold" disabled={here === room.id} onclick={() => go(room.id)}>{here === room.id ? 'You are here' : 'Enter'}</button>
          <button class="piece" onclick={() => (closePanel(), chatState.show(`room:${room.id}`))}>Chat</button>
          {#if room.role === 'owner' || room.role === 'moderator'}<button class="piece" onclick={() => openPanel('manage', room.id)}>Manage</button>{/if}
          {#if room.code}<button class="piece" onclick={() => copy(inviteLink(room.code!), 'Invite link copied.')}>Invite ({room.code})</button>{/if}
          {#if room.visibility !== 'private'}<button class="piece" onclick={() => copy(roomLink(room.id), 'Room link copied.')}>Copy link</button>{/if}
          {#if !room.isOwner}
            {#if confirming === room.id}
              <button class="piece danger" disabled={busy} onclick={() => run(async () => { await api.leaveRoom(room.id); confirming = null; if (here === room.id) go(PUBLIC_ROOM_ID); else await load(); })}>Really leave</button>
              <button class="link" onclick={() => (confirming = null)}>Cancel</button>
            {:else}
              <button class="link" onclick={() => (confirming = room.id)}>Leave</button>
            {/if}
          {/if}
        </div>
        {#if room.isOwner && here === room.id}<PaintTools {room} />{/if}
      </li>
    {:else}
      <li class="muted">{#if mine}No rooms yet. Browse the public ones, or create your own.{:else}<Loader label="Finding your rooms" />{/if}</li>
    {/each}
  </ul>
{:else if view === 'browse'}
  <p class="muted">What are you here to do? Pip will point you to a busy room.</p>
  <div class="chips">
    {#each PURPOSE_IDS as id (id)}<button class="piece" aria-pressed={doing === id} onclick={() => suggest(id)}>{PURPOSES[id].name}</button>{/each}
  </div>
  {#if doing}
    <ul class="tile-list">
      {#each suggested ?? [] as room (room.id)}
        <li>{@render card(room)}{@render entry(room)}</li>
      {:else}
        <li class="muted">{#if suggested}No room for that yet. Create the first one.{:else}<Loader label="Pip is looking" />{/if}</li>
      {/each}
    </ul>
  {/if}
  <h3>All rooms</h3>
  <input bind:value={search.q} oninput={() => (page = 0)} maxlength="40" placeholder="Search public and private rooms" aria-label="Search public and private rooms" />
  <div class="filters">
    <select bind:value={search.purpose} onchange={() => (page = 0)} aria-label="Kind of room">
      <option value="">Every kind</option>
      {#each PURPOSE_IDS as id (id)}<option value={id}>{PURPOSES[id].name}</option>{/each}
    </select>
    <select bind:value={search.sort} onchange={() => (page = 0)} aria-label="Order">
      {#each DIRECTORY_SORTS as sort (sort)}<option value={sort}>{SORT_NAMES[sort]}</option>{/each}
    </select>
  </div>
  {#if !game.self}<p class="muted">Create your explorer to join a room.</p>{/if}
  <ul class="tile-list">
    {#each directory?.rooms ?? [] as room (room.id)}
      <li>
        {@render card(room)}
        {@render entry(room)}
      </li>
    {:else}
      <li class="muted">{#if directory}{search.q || search.purpose ? 'No public room matches. Try another word, or create it.' : 'No public rooms yet. Yours could be the first.'}{:else}<Loader label="Searching rooms" />{/if}</li>
    {/each}
  </ul>
  {#if directory?.more}<button class="piece" onclick={() => page++}>Show more</button>{/if}
{:else}
  <RoomWizard
    {mapCentre}
    oncreated={(room) => {
      go(room.id);
      game.notify(`Your room is ready. Invite code: ${room.code}`, 'good');
    }}
  />
{/if}

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .linked { border: 2px solid var(--gold); }
  .head { display: flex; gap: 10px; align-items: center; margin-bottom: 4px; }
  .head span { display: grid; }
  .head small { color: var(--mist); }
  .join { display: flex; gap: 7px; }
  .filters { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
  .announcement { border-left: 3px solid var(--gold); padding-left: 8px; font-size: 0.8rem; }
</style>
