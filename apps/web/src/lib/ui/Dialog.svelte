<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

  const openModal = (node: HTMLDialogElement) => {
    node.showModal();
    return () => node.close();
  };
</script>

<dialog
  {@attach openModal}
  aria-label={title}
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
  onclick={(e) => e.target === e.currentTarget && onclose()}
>
  <div class="sheet">
    <header>
      <h2>{title}</h2>
      <button onclick={onclose} aria-label="Close">×</button>
    </header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    margin: auto;
    border: 0;
    padding: 0;
    background: var(--panel);
    color: var(--bone);
    width: min(460px, calc(100% - 24px));
    max-height: calc(100dvh - 32px);
    border-radius: 20px;
    overflow-x: hidden;
    box-shadow: var(--extrude);
  }

  dialog::backdrop {
    background: rgb(5 26 40 / 0.65);
  }

  .sheet {
    padding: 20px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }

  h2 {
    font: 800 1.45rem/1.15 var(--display);
  }

  header button {
    border: 0;
    background: none;
    color: var(--bone);
    font-size: 1.7rem;
    line-height: 1;
    cursor: pointer;
  }
</style>
