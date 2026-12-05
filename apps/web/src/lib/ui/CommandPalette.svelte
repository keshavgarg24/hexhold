<script lang="ts">
  // Jump anywhere from the keyboard: Ctrl K, or Cmd K on a Mac.
  import { type RoomSummary, PUBLIC_ROOM_ID } from '@hexhold/shared';
  import { tick } from 'svelte';
  import { api } from '../state/api';
  import { chatState } from '../state/chat.svelte';
  import { companions } from '../state/companions.svelte';
  import { game } from '../state/game.svelte';
  import { enterRoom } from '../state/socket';
  import { type PanelKind, closePanel, openPanel } from '../state/ui.svelte';

  let open = $state(false);
  let query = $state('');
  let at = $state(0);
  let rooms = $state.raw<RoomSummary[]>([]);
  let input = $state<HTMLInputElement>();

  const PANELS: [PanelKind, string][] = [
    ['focus', 'Start focusing'],
    ['rooms', 'Rooms'],
    ['places', 'Places and my castles'],
    ['messages', 'Direct messages'],
    ['people', 'Players'],
    ['standings', 'Leaderboard'],
    ['lifeline', 'Supply lines'],
    ['profile', 'My profile'],
    ['help', 'Help'],
  ];

  const all = $derived([
    ...PANELS.map(([kind, name]) => ({ name, hint: 'Screen', run: () => openPanel(kind) })),
    { name: 'Music and ambient sounds', hint: 'Action', run: () => (companions.open = 'music') },
    { name: 'Ask Pip', hint: 'Action', run: () => (companions.open = 'ask') },
    ...rooms.flatMap((room) => [
      { name: `Go to ${room.name}`, hint: 'Room', run: () => (enterRoom(room.id), closePanel()) },
      { name: `Chat in ${room.name}`, hint: 'Chat', run: () => ((chatState.open = true), void chatState.show(`room:${room.id}`)) },
    ]),
    { name: 'Go to the public world', hint: 'Room', run: () => (enterRoom(PUBLIC_ROOM_ID), closePanel()) },
  ]);
  const found = $derived(all.filter((c) => query.toLowerCase().split(/\s+/).every((word) => c.name.toLowerCase().includes(word))));

  async function show() {
    open = true;
    query = '';
    at = 0;
    if (game.self) api.rooms().then((r) => (rooms = r.mine)).catch(() => {});
    await tick();
    input?.focus();
  }

  function choose(index: number) {
    const command = found[index];
    if (!command) return;
    open = false;
    command.run();
  }

  function keys(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (open) open = false;
      else void show();
      return;
    }
    if (!open) return;
    if (event.key === 'Escape') open = false;
    else if (event.key === 'ArrowDown') at = Math.min(at + 1, found.length - 1);
    else if (event.key === 'ArrowUp') at = Math.max(at - 1, 0);
    else if (event.key === 'Enter') choose(at);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<svelte:window onkeydowncapture={keys} />

{#if open}
  <button class="scrim" aria-label="Close" onclick={() => (open = false)}></button>
  <div class="palette surface" role="dialog" aria-label="Quick jump">
    <input bind:this={input} bind:value={query} oninput={() => (at = 0)} placeholder="Where to? Type a screen, room or action" aria-label="Quick jump" />
    <ul>
      {#each found as command, i (command.name)}
        <li><button class:on={i === at} onclick={() => choose(i)} onpointerenter={() => (at = i)}><span>{command.name}</span><small>{command.hint}</small></button></li>
      {:else}
        <li class="muted">Nothing by that name.</li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .scrim { position: fixed; inset: 0; z-index: 39; border: 0; background: rgb(4 18 29 / 0.55); }
  .palette { position: fixed; z-index: 40; top: 14dvh; left: 50%; translate: -50% 0; width: min(520px, calc(100vw - 24px)); max-height: 60dvh; display: flex; flex-direction: column; gap: 8px; padding: 10px; }
  ul { list-style: none; overflow-y: auto; min-height: 0; }
  li button { width: 100%; display: flex; justify-content: space-between; gap: 10px; border: 0; background: none; border-radius: 10px; padding: 9px 11px; cursor: pointer; text-align: left; }
  li button.on { background: var(--panel-raised); }
  small { color: var(--mist); }
</style>
