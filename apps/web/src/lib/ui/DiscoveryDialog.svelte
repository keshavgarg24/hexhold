<script lang="ts">
  import { game } from '../state/game.svelte';
  import Dialog from './Dialog.svelte';

  const close = () => (game.discovery = null);
</script>

{#if game.discovery}
  <Dialog title={game.discovery.discovery.title} onclose={close}>
    <p>{game.discovery.discovery.text}</p>
    <p class="muted">A hidden place found. {game.discovery.xp} experience earned.</p>
    <button class="piece gold" onclick={close}>Marvellous</button>
  </Dialog>
{/if}
