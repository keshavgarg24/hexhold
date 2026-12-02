<script lang="ts">
  import {
    BANNER_COLORS,
    EMPTY_PROFILE,
    LOOKING_FOR,
    MESSAGE_POLICIES,
    PLAY_STYLES,
    type Profile,
    type Avatar as Look,
    SOCIALS,
    SOCIAL_IDS,
    profileSchema,
  } from '@hexhold/shared';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { game } from '../../state/game.svelte';
  import { openPanel } from '../../state/ui.svelte';

  const zones = Intl.supportedValuesOf('timeZone');

  let form = $state<Profile | null>(null);
  let color = $state('');
  let look = $state.raw<Look | null>(null);
  let myName = $state('');
  let originalColor = '';
  let playStyle = $state('');
  let error = $state('');
  let invalid = $state(new Set<string>());
  let busy = $state(false);

  api
    .me()
    .then((me) => {
      form = { ...EMPTY_PROFILE, ...me.profile, socials: { ...me.profile.socials } };
      playStyle = me.profile.playStyle ?? '';
      color = originalColor = me.color;
      look = me.avatar;
      myName = me.name;
    })
    .catch((failure: Error) => (error = failure.message));

  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (!form) return;
    const candidate = { ...$state.snapshot(form), playStyle: playStyle || null };
    const checked = profileSchema.safeParse(candidate);
    if (!checked.success) {
      invalid = new Set(checked.error.issues.map((i) => String(i.path.at(-1))));
      error = `Check: ${[...invalid].join(', ')}.`;
      return;
    }
    invalid = new Set();
    busy = true;
    try {
      await api.saveProfile(candidate as Profile);
      if (color !== originalColor) await api.settings({ color });
      game.notify('Profile saved.', 'good');
      openPanel('profile');
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

{#if !form}
  <p class={error ? 'problem' : 'muted'}>{error || 'Loading…'}</p>
{:else}
  <div class="preview" style:--cloth={color} aria-label="How others see your profile">
    {#if look}<Avatar avatar={look} size={72} />{/if}
    <span>
      <strong>{myName}</strong>
      <em>{form.motto || 'Your motto appears here'}</em>
      <small>{[form.pronouns, form.homeBase, playStyle ? PLAY_STYLES[playStyle as keyof typeof PLAY_STYLES] : ''].filter(Boolean).join(', ')}</small>
    </span>
    <div class="row">
      {#each form.lookingFor as wish (wish)}<span class="chip">{LOOKING_FOR[wish]}</span>{/each}
    </div>
  </div>
  <button class="piece" type="button" onclick={() => openPanel('figure')}>Change my figure</button>

  <form class="stack" onsubmit={save} novalidate>
    <label class="field">Motto<input bind:value={form.motto} maxlength="80" placeholder="One line about you" /></label>
    <label class="field">About<textarea bind:value={form.about} maxlength="600" rows="5"></textarea></label>
    <label class="field">Pronouns<input bind:value={form.pronouns} maxlength="24" /></label>
    <label class="field">Home base<input bind:value={form.homeBase} maxlength="40" placeholder="Anywhere you like. Keep it general." /></label>
    <label class="field">Languages<input bind:value={form.languages} maxlength="80" /></label>
    <label class="field">Time zone
      <select bind:value={form.timeZone}>
        <option value="">Do not show</option>
        {#each zones as zone (zone)}<option value={zone}>{zone}</option>{/each}
        {#if form.timeZone && !zones.includes(form.timeZone)}<option value={form.timeZone}>{form.timeZone}</option>{/if}
      </select>
    </label>
    <label class="field">Play style
      <select bind:value={playStyle}>
        <option value="">Not saying</option>
        {#each Object.entries(PLAY_STYLES) as [value, label] (value)}<option {value}>{label}</option>{/each}
      </select>
    </label>

    <fieldset>
      <legend>Looking for</legend>
      {#each Object.entries(LOOKING_FOR) as [value, label] (value)}
        <label class="check"><input type="checkbox" {value} bind:group={form.lookingFor} />{label}</label>
      {/each}
    </fieldset>

    <h3>Where else to find you</h3>
    <p class="muted">Add a username or paste your profile link. Everyone can see these.</p>
    {#each SOCIAL_IDS as id (id)}
      <label class="field">{SOCIALS[id].label}
        <input bind:value={form.socials[id]} maxlength="200" autocapitalize="off" spellcheck="false" aria-invalid={invalid.has(id)} />
      </label>
    {/each}
    <label class="field">Website<input bind:value={form.socials.website} maxlength="200" placeholder="https://" aria-invalid={invalid.has('website')} /></label>

    <h3>Privacy</h3>
    <label class="field">Who can message you
      <select bind:value={form.messagePolicy}>
        {#each Object.entries(MESSAGE_POLICIES) as [value, label] (value)}<option {value}>{label}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={form.showOnline} />Show when I am online</label>

    <fieldset class="colours">
      <legend>Your colour</legend>
      {#each BANNER_COLORS as option, i (option)}
        <label style:--cloth={option}>
          <input type="radio" name="edit-color" value={option} bind:group={color} />
          <span class="visually-hidden">Colour {i + 1}</span>
        </label>
      {/each}
    </fieldset>

    {#if error}<p class="problem" role="alert">{error}</p>{/if}
    <div class="row">
      <button class="piece gold" disabled={busy}>{busy ? 'Saving' : 'Save profile'}</button>
      <button class="piece" type="button" onclick={() => openPanel('profile')}>Cancel</button>
    </div>
  </form>
{/if}

<style>
  .preview { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; align-items: center; background: var(--panel-raised); border-top: 10px solid var(--cloth); border-radius: 14px; padding: 12px; }
  .preview > span { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .preview strong { font: 800 1.3rem var(--display); }
  .preview em { font-style: normal; }
  .preview small { color: var(--mist); }
  .preview .row { grid-column: 1 / -1; }

  fieldset {
    border: 0;
    display: grid;
    gap: 5px;
  }

  legend {
    font-size: 0.82rem;
    font-weight: 700;
    margin-bottom: 5px;
  }

  .check {
    display: flex;
    gap: 9px;
    align-items: center;
  }

  .colours {
    grid-template-columns: repeat(6, 1fr);
  }

  .colours label {
    position: relative;
    height: 30px;
    border-radius: 7px;
    background: var(--cloth);
  }

  .colours input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .colours label:has(:checked) {
    box-shadow:
      0 0 0 3px var(--panel),
      0 0 0 6px var(--gold);
  }

  [aria-invalid='true'] {
    border-color: var(--danger) !important;
  }
</style>
