<script lang="ts">
  import { game, type Notice } from '../state/game.svelte';
  import { flyTo, openPanel } from '../state/ui.svelte';

  function follow(notice: Notice) {
    if (notice.cell) flyTo(notice.cell);
    else if (notice.gameId) openPanel(notice.text.startsWith('New message') ? 'thread' : 'profile', notice.gameId);
    game.dismiss(notice.id);
  }
</script>

<div aria-live="polite">
  {#each game.notices as notice (notice.id)}
    <button class={notice.tone} onclick={() => follow(notice)}>
      {notice.text}{#if notice.cell}<u>Show</u>{:else if notice.gameId}<u>Open</u>{/if}
    </button>
  {/each}
</div>

<style>
  div {
    width: min(440px, 100%);
    display: grid;
    justify-items: center;
    gap: 7px;
    min-height: 0;
    overflow: hidden;
    pointer-events: none !important;
  }

  button {
    pointer-events: auto;
    border: 0;
    background: var(--panel);
    color: var(--bone);
    border-radius: 10px;
    padding: 9px 14px;
    font-size: 0.88rem;
    font-weight: 600;
    box-shadow: 0 6px 18px rgb(3 20 32 / 0.4);
    cursor: pointer;
  }

  u {
    margin-left: 10px;
    font-weight: 800;
  }

  .bad {
    background: #8f2f1e;
  }

  .good {
    background: var(--gold);
    color: var(--deep);
  }
</style>
