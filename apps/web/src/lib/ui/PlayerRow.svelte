<script lang="ts">
  import { type PlayerSummary, titleFor } from '@hexhold/shared';
  import type { Snippet } from 'svelte';
  import Avatar from '../avatar/Avatar.svelte';
  import { openPanel } from '../state/ui.svelte';

  let { player, children }: { player: PlayerSummary; children?: Snippet } = $props();
</script>

<div class="player">
  <button onclick={() => openPanel('profile', player.gameId)}>
    <Avatar avatar={player.avatar} size={36} />
    <span class="who">
      <strong>{player.name}{#if player.online}<i title="Online"></i><span class="visually-hidden">, online</span>{/if}</strong>
      <small>{player.motto || `Level ${player.level} ${titleFor(player.level)}`}</small>
    </span>
  </button>
  {@render children?.()}
</div>

<style>
  .player {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  button:first-child {
    flex: 1;
    min-width: 0;
    display: flex;
    gap: 10px;
    align-items: center;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  small {
    color: var(--mist);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  i {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--good);
    margin-left: 6px;
  }
</style>
