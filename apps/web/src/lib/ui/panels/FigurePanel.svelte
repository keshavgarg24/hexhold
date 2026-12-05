<script lang="ts">
  import Loader from '../Loader.svelte';
  import {
    AVATAR_COMBINATIONS, AVATAR_PARTS, type Avatar as Look, type AvatarPart, BUILT_IN_EMOTES, COATS, EYES, type Emote,
    MAX_CUSTOM_EMOTES, MOTIONS, MOUTHS, PROPS, SKIES, randomAvatar,
  } from '@hexhold/shared';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { game } from '../../state/game.svelte';
  import { send } from '../../state/socket';

  const LABELS: Record<AvatarPart, string> = {
    figure: 'Figure', coat: 'Coat', eyes: 'Eyes', mouth: 'Mouth', hat: 'Headgear', outfit: 'Outfit', extra: 'Extra',
    backdrop: 'Frame', scene: 'Scene', sky: 'Sky',
  };

  let tab = $state<'figure' | 'emotes'>('figure');
  let look = $state<Look | null>(null);
  let saved = $state('');
  let part = $state<AvatarPart>('figure');
  let emotes = $state<Emote[]>([]);
  let draft = $state<Emote>({ name: 'My emote', eyes: 1, mouth: 1, prop: 1, motion: 0 });
  let error = $state('');
  let busy = $state(false);

  api.me().then((me) => {
    look = { ...me.avatar };
    saved = JSON.stringify(me.avatar);
    emotes = me.emotes;
  }).catch((failure: Error) => (error = failure.message));

  const dirty = $derived(!!look && JSON.stringify(look) !== saved);
  const swatches = $derived(part === 'coat' ? COATS : part === 'sky' ? SKIES : null);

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

  const saveLook = () => run(async () => {
    if (!look) return;
    const me = await api.saveAvatar($state.snapshot(look));
    saved = JSON.stringify(me.avatar);
    game.notify('Your figure is saved, and it is yours alone.', 'good');
  });

  const saveEmotes = (next: Emote[]) => run(async () => { emotes = (await api.saveEmotes(next)).emotes; });

  function perform(emote: Emote) {
    if (send({ type: 'emote', emote: $state.snapshot(emote), channel: game.me?.capital ? 'local' : 'banner' })) {
      game.notify(`You performed “${emote.name}”.`, 'info');
    }
  }
</script>

<div class="row">
  <button class="piece" aria-pressed={tab === 'figure'} onclick={() => (tab = 'figure')}>My figure</button>
  <button class="piece" aria-pressed={tab === 'emotes'} onclick={() => (tab = 'emotes')}>My emotes</button>
</div>
{#if error}<p class="problem" role="alert">{error}</p>{/if}

{#if !look}
  <Loader label="Dressing your figure" />
{:else if tab === 'figure'}
  <div class="preview">
    <Avatar avatar={look} size={150} />
    <div class="row">
      <button class="piece" onclick={() => (look = randomAvatar((max) => Math.floor(Math.random() * max)))}>Surprise me</button>
      <button class="piece gold" disabled={!dirty || busy} onclick={saveLook}>{dirty ? 'Make it mine' : 'Saved'}</button>
    </div>
    <p class="muted">{AVATAR_COMBINATIONS.toLocaleString()} possible figures. No two explorers can wear the same one.</p>
  </div>
  <div class="row parts" role="group" aria-label="Part to change">
    {#each Object.keys(AVATAR_PARTS) as key (key)}
      <button class="chip" aria-pressed={part === key} onclick={() => (part = key as AvatarPart)}>{LABELS[key as AvatarPart]}</button>
    {/each}
  </div>
  <div class="choices" role="group" aria-label={LABELS[part]}>
    {#each AVATAR_PARTS[part] as option, i (i)}
      <button class="choice" aria-pressed={look[part] === i} aria-label="{LABELS[part]} {swatches ? i + 1 : option}" title={swatches ? `${LABELS[part]} ${i + 1}` : String(option)} onclick={() => look && (look = { ...look, [part]: i })}>
        {#if swatches}<span class="swatch" style:background={swatches[i]}></span>{:else}<Avatar avatar={{ ...look, [part]: i }} size={54} />{/if}
      </button>
    {/each}
  </div>
{:else}
  <h3>Perform</h3>
  <div class="choices">
    {#each [...BUILT_IN_EMOTES, ...emotes] as emote, i (i)}
      <button class="choice tall" onclick={() => perform(emote)}>
        <Avatar avatar={look} {emote} size={54} /><small>{emote.name}</small>
      </button>
    {/each}
  </div>

  <h3>Make your own</h3>
  <div class="preview"><Avatar avatar={look} emote={draft} size={120} /></div>
  <form class="stack" onsubmit={(e) => { e.preventDefault(); void saveEmotes([...$state.snapshot(emotes), $state.snapshot(draft)]); }}>
    <label class="field">Name<input bind:value={draft.name} maxlength="18" required /></label>
    <label class="field">Eyes<select bind:value={draft.eyes}>{#each EYES as name, i (name)}<option value={i}>{name}</option>{/each}</select></label>
    <label class="field">Mouth<select bind:value={draft.mouth}>{#each MOUTHS as name, i (name)}<option value={i}>{name}</option>{/each}</select></label>
    <label class="field">Prop<select bind:value={draft.prop}>{#each PROPS as name, i (name)}<option value={i}>{name}</option>{/each}</select></label>
    <label class="field">Movement<select bind:value={draft.motion}>{#each MOTIONS as name, i (name)}<option value={i}>{name}</option>{/each}</select></label>
    <button class="piece gold" disabled={busy || emotes.length >= MAX_CUSTOM_EMOTES || !draft.name.trim()}>
      Save emote ({emotes.length} of {MAX_CUSTOM_EMOTES})
    </button>
  </form>
  {#if emotes.length}
    <ul class="tile-list">
      {#each emotes as emote, i (i)}
        <li class="mine"><span>{emote.name}</span><button class="link" onclick={() => saveEmotes(emotes.filter((_, k) => k !== i))}>Delete</button></li>
      {/each}
    </ul>
  {/if}
{/if}

<style>
  .preview { display: grid; justify-items: center; gap: 8px; text-align: center; }
  .parts .chip { border: 0; cursor: pointer; }
  .parts .chip[aria-pressed='true'] { background: var(--gold); color: var(--deep); }
  .choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(66px, 1fr)); gap: 6px; }
  .choice { border: 2px solid transparent; background: var(--panel-raised); border-radius: 12px; padding: 4px; cursor: pointer; display: grid; place-items: center; min-height: 62px; }
  .choice[aria-pressed='true'] { border-color: var(--gold); }
  .tall small { font-size: 0.66rem; }
  .swatch { width: 40px; height: 40px; border-radius: 10px; }
  .mine { display: flex; justify-content: space-between; }
</style>
