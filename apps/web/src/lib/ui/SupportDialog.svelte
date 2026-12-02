<script lang="ts">
  import { SUPPORT_MESSAGE_MAX, SUPPORT_REASONS, type SupportReason } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import Pip from '../brand/Pip.svelte';
  import { ApiError, api } from '../state/api';
  import { stored } from '../state/session';
  import { closeSupport, support } from '../state/support.svelte';
  import Dialog from './Dialog.svelte';
  import Turnstile from './Turnstile.svelte';

  // What has been typed is kept on this device until it is sent, in case the page is reloaded.
  const DRAFT_KEY = 'hexhold.support';

  const opened = untrack(() => support.open);
  const full = opened?.reason === 'server_full';
  const saved = readDraft();

  let reason = $state<SupportReason>(opened?.reason ?? 'problem');
  let email = $state(saved.email);
  let message = $state(saved.message);
  let consent = $state(false);
  let sitekey = $state<string | null>(null);
  let check = $state('');
  let widget = $state<{ reset: () => void }>();
  let sending = $state(false);
  let sent = $state(false);
  let error = $state('');

  api.config().then((c) => (sitekey = c.turnstileSiteKey)).catch(() => {});

  function readDraft(): { email: string; message: string } {
    try {
      const draft = JSON.parse(stored.get(DRAFT_KEY) ?? '{}');
      return { email: String(draft.email ?? ''), message: String(draft.message ?? '') };
    } catch {
      return { email: '', message: '' };
    }
  }

  $effect(() => {
    if (!sent) stored.set(DRAFT_KEY, JSON.stringify({ email, message }));
  });

  async function send(event: SubmitEvent) {
    event.preventDefault();
    sending = true;
    error = '';
    try {
      await api.support({
        reason,
        email: email.trim(),
        message: message.trim(),
        consent: true,
        turnstile: check || undefined,
        context: { cause: opened?.cause ?? 'manual', page: location.pathname },
      });
      sent = true;
      stored.set(DRAFT_KEY, null);
    } catch (failure) {
      error =
        failure instanceof ApiError && failure.status > 0 && failure.status < 500
          ? failure.message
          : 'We could not take your report just now. Your words are saved on this device; try again in a few minutes.';
      widget?.reset();
    } finally {
      sending = false;
    }
  }
</script>

<Dialog title={full ? 'holdyour.space is full right now' : 'Report a problem'} onclose={closeSupport}>
  {#if full}
    <div class="notice">
      <Pip mood="think" size={72} />
      {#if support.full}
        <p role="status">
          We have reached the number of players this server can hold. Keep this tab open: we keep trying, and you will
          get in as soon as there is room.
        </p>
      {:else}
        <p role="status"><strong>There is room now, and you are in.</strong> You can close this.</p>
      {/if}
    </div>
  {/if}

  {#if sent}
    <p role="status" class="done">Thank you. Your report is saved, and we will write to {email.trim()} if we need to.</p>
    <button class="piece gold" onclick={closeSupport}>Close</button>
  {:else}
    <form class="stack" onsubmit={send}>
      <label class="field">
        What is this about?
        <select bind:value={reason}>
          {#each Object.entries(SUPPORT_REASONS) as [value, label] (value)}<option {value}>{label}</option>{/each}
        </select>
      </label>
      <label class="field">
        Your email
        <input bind:value={email} type="email" maxlength="254" autocomplete="email" required />
      </label>
      <label class="field">
        {full ? 'Anything you want us to know (optional)' : 'What happened?'}
        <textarea bind:value={message} maxlength={SUPPORT_MESSAGE_MAX} rows="3" required={!full}></textarea>
      </label>
      <label class="agree">
        <input type="checkbox" bind:checked={consent} required />
        <span>You may email me about this. See the <a href="/privacy" target="_blank">privacy notice</a>.</span>
      </label>
      {#if sitekey}<Turnstile bind:this={widget} {sitekey} action="support" bind:token={check} />{/if}
      {#if error}<p class="problem" role="alert">{error}</p>{/if}
      <button class="piece gold" disabled={sending || !consent || (!!sitekey && !check)}>
        {sending ? 'Sending' : 'Send'}
      </button>
    </form>
  {/if}
</Dialog>

<style>
  .notice { display: flex; gap: 12px; align-items: center; background: var(--panel-raised); border-radius: 14px; padding: 12px; font-size: 0.9rem; }
  .notice :global(svg) { flex: none; }
  .done { overflow-wrap: anywhere; }
  .agree { display: flex; gap: 9px; align-items: flex-start; font-size: 0.84rem; }
  .agree input { flex: none; width: 18px; height: 18px; margin-top: 2px; accent-color: var(--gold); }
</style>
