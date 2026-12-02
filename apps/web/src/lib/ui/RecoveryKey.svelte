<script lang="ts">
  import type { Account } from '@hexhold/shared';
  import Dialog from './Dialog.svelte';

  let { account, onclose }: { account: Account; onclose: () => void } = $props();
  let saved = $state(false);
  let copied = $state(false);

  const details = $derived(`holdyour.space game ID: ${account.gameId}\nRecovery key: ${account.recoveryKey}`);

  async function copy() {
    try {
      await navigator.clipboard.writeText(details);
      copied = true;
    } catch {
      copied = false;
    }
  }

  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`${details}\n`], { type: 'text/plain' }));
    link.download = `hexhold-${account.gameId}.txt`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
</script>

<Dialog title="Save your recovery key" onclose={() => saved && onclose()}>
  <p>This is the only way back into your explorer on another device or after clearing this browser. It is shown once.</p>
  <dl>
    <dt>Game ID</dt>
    <dd>{account.gameId}</dd>
    <dt>Recovery key</dt>
    <dd>{account.recoveryKey}</dd>
  </dl>
  <div class="row">
    <button class="piece" onclick={copy}>{copied ? 'Copied' : 'Copy both'}</button>
    <button class="piece" onclick={download}>Save as a file</button>
  </div>
  <label class="row"><input type="checkbox" bind:checked={saved} /> I have saved my recovery key</label>
  <button class="piece gold" disabled={!saved} onclick={onclose}>Continue</button>
</Dialog>

<style>
  dl {
    background: var(--field);
    border-radius: 12px;
    padding: 12px;
  }

  dt {
    color: var(--mist);
    font-size: 0.76rem;
  }

  dd {
    font: 800 1.05rem var(--display);
    letter-spacing: 0.05em;
    margin-bottom: 8px;
    user-select: all;
    overflow-wrap: anywhere;
  }
</style>
