<script lang="ts">
  import { type Account, BANNER_COLORS, MIN_AGE, NAME_MAX, nameProblem } from '@hexhold/shared';
  import { ApiError, api } from '../state/api';
  import { game } from '../state/game.svelte';
  import { token } from '../state/session';
  import { turnedAway } from '../state/support.svelte';
  import { reconnect } from '../state/socket';
  import Turnstile from './Turnstile.svelte';

  let { onaccount, ontour }: { onaccount: (account: Account) => void; ontour: () => void } = $props();

  let mode = $state<'new' | 'return'>('new');
  let name = $state('');
  let color = $state<string>(BANNER_COLORS[Math.floor(Math.random() * 9)] as string);
  let gameId = $state('');
  let recoveryKey = $state('');
  let status = $state<{ name: string; available: boolean; problem: string | null } | null>(null);
  let error = $state('');
  let busy = $state(false);
  let agreed = $state(false);
  let collapsed = $state(false);
  let sitekey = $state<string | null>(null);
  let check = $state('');
  let widget = $state<{ reset: () => void }>();

  api.config().then((c) => (sitekey = c.turnstileSiteKey)).catch(() => {});

  $effect(() => {
    const wanted = name.trim();
    if (!wanted || nameProblem(wanted)) return;
    const timer = setTimeout(async () => {
      try {
        status = { name: wanted, ...(await api.nameStatus(wanted)) };
      } catch {
        status = null;
      }
    }, 350);
    return () => clearTimeout(timer);
  });

  const hint = $derived.by(() => {
    const wanted = name.trim();
    if (!wanted) return null;
    const problem = nameProblem(wanted);
    if (problem) return { good: false, text: problem };
    if (status?.name !== wanted) return null;
    return { good: status.available, text: status.available ? `${wanted} is yours if you want it.` : (status.problem ?? '') };
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      if (mode === 'new') {
        const account = await api.register(name.trim(), color, check || undefined);
        token.set(account.token);
        onaccount(account);
      } else {
        token.set((await api.signIn(gameId, recoveryKey, check || undefined)).token);
      }
      reconnect();
    } catch (failure) {
      error = failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.';
      if (failure instanceof ApiError && failure.status === 503 && /very busy/i.test(failure.message)) {
        turnedAway('signup_busy');
      }
      widget?.reset();
    } finally {
      busy = false;
    }
  }
</script>

<section class="welcome surface" class:collapsed data-tour="welcome" aria-label="Join holdyour.space">
  <header>
    <h2>{game.invite ? 'You were invited to a banner' : game.roomInvite ? 'You were invited to a room' : 'Get real work done, and claim the Earth with it'}</h2>
    <button class="link fold" onclick={() => (collapsed = !collapsed)}>{collapsed ? 'Join' : 'Look around first'}</button>
  </header>
  {#if !collapsed}
    <p class="muted">Focus on your own tasks to earn supplies, then spend them exploring 1.4 billion hexagons of the real world with friends.</p>
    <div class="tabs" role="group" aria-label="Account">
      <button class="piece" aria-pressed={mode === 'new'} onclick={() => ((mode = 'new'), (error = ''))}>New explorer</button>
      <button class="piece" aria-pressed={mode === 'return'} onclick={() => ((mode = 'return'), (error = ''))}>I have a game ID</button>
    </div>
    <form class="stack" onsubmit={submit}>
      {#if mode === 'new'}
        <label class="field">
          Your name, unique to you
          <input bind:value={name} maxlength={NAME_MAX} autocomplete="off" autocapitalize="off" spellcheck="false" required />
        </label>
        {#if hint}<p class={hint.good ? 'good' : 'problem'} role="status">{hint.text}</p>{/if}
        <fieldset>
          <legend>Your colour</legend>
          {#each BANNER_COLORS as option, i (option)}
            <label style:--cloth={option}>
              <input type="radio" name="color" value={option} bind:group={color} />
              <span class="visually-hidden">Colour {i + 1}</span>
            </label>
          {/each}
        </fieldset>
      {:else}
        <label class="field">
          Game ID
          <input bind:value={gameId} placeholder="HX-XXXX-XXXX" autocomplete="username" autocapitalize="characters" required />
        </label>
        <label class="field">
          Recovery key
          <input bind:value={recoveryKey} type="password" autocomplete="current-password" required />
        </label>
      {/if}
      {#if mode === 'new'}
        <label class="agree">
          <input type="checkbox" bind:checked={agreed} required />
          <span>I am {MIN_AGE} or older, and I accept the <a href="/terms" target="_blank">terms</a> and <a href="/privacy" target="_blank">privacy notice</a>.</span>
        </label>
      {/if}
      {#if sitekey}
        {#key mode}<Turnstile bind:this={widget} {sitekey} action={mode === 'new' ? 'register' : 'signin'} bind:token={check} />{/key}
      {/if}
      {#if error}<p class="problem" role="alert">{error}</p>{/if}
      <button class="piece gold" type="submit" disabled={busy || (!!sitekey && !check) || (mode === 'new' && (hint?.good === false || !agreed))}>
        {busy ? 'One moment' : mode === 'new' ? 'Create my explorer' : 'Sign in'}
      </button>
    </form>
    <button class="link" onclick={ontour}>Show me around first</button>
    <p class="by"><a href="https://github.com/keshavgarg24/hexhold/releases/latest" target="_blank" rel="noopener">Get the Android app</a> (coming soon to the Play Store). Made by <a href="https://keshavgarg.com" target="_blank" rel="noopener">keshavgarg.com</a></p>
  {/if}
</section>

<style>
  .by {
    text-align: center;
    font-size: 0.72rem;
    color: var(--mist);
    opacity: 0.75;
  }

  .by a {
    color: inherit;
  }

  .welcome {
    width: 100%;
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 18px;
    display: grid;
    gap: 12px;
    align-content: start;
  }

  header {
    display: grid;
    gap: 4px;
    justify-items: start;
  }

  h2 {
    font: 800 1.55rem/1.1 var(--display);
  }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .agree {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    font-size: 0.82rem;
  }

  .agree input {
    flex: none;
    width: 18px;
    height: 18px;
    margin-top: 1px;
    accent-color: var(--gold);
  }

  .good {
    color: var(--good);
    font-size: 0.84rem;
    font-weight: 600;
  }

  fieldset {
    border: 0;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 7px;
  }

  legend {
    font-size: 0.82rem;
    font-weight: 700;
    margin-bottom: 6px;
  }

  fieldset label {
    position: relative;
    height: 30px;
    border-radius: 7px;
    background: var(--cloth);
    cursor: pointer;
  }

  fieldset input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  fieldset label:has(:checked) {
    box-shadow:
      0 0 0 3px var(--panel),
      0 0 0 6px var(--gold);
  }

  fieldset label:has(:focus-visible) {
    outline: 3px solid var(--bone);
    outline-offset: 5px;
  }

  @media (max-width: 760px) {
    .welcome {
      border-radius: 18px 18px 0 0;
      padding: 16px 16px calc(16px + env(safe-area-inset-bottom));
    }

    .collapsed {
      border-radius: 16px;
    }

    h2 {
      font-size: 1.3rem;
    }
  }
</style>
