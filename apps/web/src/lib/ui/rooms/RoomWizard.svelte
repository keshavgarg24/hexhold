<script lang="ts">
  import {
    type MapBase,
    type MapSpec,
    PURPOSES,
    PURPOSE_IDS,
    type PurposeId,
    ROOM_PRESETS,
    type RoomRules,
    type RoomSummary,
    VERIFICATIONS,
    type Verification,
    VISIBILITIES,
    type Visibility,
  } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import { api } from '../../state/api';
  import MapPreview from './MapPreview.svelte';
  import { RULE_FIELDS } from './rules';
  import RoomArt from './RoomArt.svelte';

  let {
    mapCentre,
    oncreated,
  }: { mapCentre: () => { lat: number; lng: number }; oncreated: (room: RoomSummary) => void } = $props();

  const STEPS = ['Who it is for', 'The map', 'Name and rules'];
  let step = $state(0);
  let purpose = $state<PurposeId>('study');
  let rules = $state<RoomRules>({ ...PURPOSES.study.rules });
  let kind = $state<MapBase['kind']>('region');
  let centre = $state(untrack(() => mapCentre()));
  let radius = $state(30);
  let invented = $state({ radiusKm: 15, water: 40, mountains: 40, forests: 50, dryness: 40, seed: 1 + Math.floor(Math.random() * 1_000_000) });
  let name = $state('');
  let description = $state('');
  let visibility = $state<Visibility>('private');
  let verification = $state<Verification>('checked');
  let busy = $state(false);
  let error = $state('');

  const chosen = $derived(PURPOSES[purpose]);
  const base = $derived.by((): MapBase => {
    if (kind === 'earth') return { kind };
    if (kind === 'generated') return { kind, ...invented };
    return { kind, lat: Math.max(-70, Math.min(70, centre.lat)), lng: centre.lng, radiusKm: radius };
  });
  const duration = $derived(rules.durationHours >= 48 ? `${Math.round(rules.durationHours / 24)} days` : `${rules.durationHours} hours`);

  function pick(id: PurposeId) {
    purpose = id;
    rules = { ...PURPOSES[id].rules };
  }

  async function create(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = '';
    try {
      const map: MapSpec = { base, edits: [] };
      oncreated(await api.createRoom({ name, description, visibility, verification, purpose, map, rules: $state.snapshot(rules) }));
    } catch (failure) {
      error = (failure as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<ol class="steps" aria-label="Progress">
  {#each STEPS as label, i (label)}
    <li class:done={i < step} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b>{label}</li>
  {/each}
</ol>

{#if step === 0}
  <div class="cards" role="radiogroup" aria-label="Kind of room">
    {#each PURPOSE_IDS as id (id)}
      <button type="button" role="radio" aria-checked={purpose === id} onclick={() => pick(id)}>
        <RoomArt purpose={id} width={104} />
        <span><strong>{PURPOSES[id].name}</strong><small>{PURPOSES[id].tagline}</small></span>
      </button>
    {/each}
  </div>
  <button class="piece gold" onclick={() => (step = 1)}>Next: the map</button>
{:else if step === 1}
  <MapPreview {base} />
  <div class="row" role="group" aria-label="Kind of map">
    {#each [['region', 'Part of Earth'], ['earth', 'Whole Earth'], ['generated', 'Invented land']] as const as [id, label] (id)}
      <button type="button" class="piece" aria-pressed={kind === id} onclick={() => (kind = id)}>{label}</button>
    {/each}
  </div>
  {#if kind === 'region'}
    <label class="field">Radius: {radius} km<input type="range" min="5" max="500" step="5" bind:value={radius} /></label>
    <button type="button" class="piece" onclick={() => (centre = mapCentre())}>Centre on what my map shows now</button>
  {:else if kind === 'generated'}
    <label class="field">Size: about {invented.radiusKm * 2} km across<input type="range" min="5" max="100" step="1" bind:value={invented.radiusKm} /></label>
    {#each [['water', 'Water'], ['mountains', 'Mountains'], ['forests', 'Forests'], ['dryness', 'Dryness']] as const as [key, label] (key)}
      <label class="field">{label} {invented[key]}<input type="range" min="0" max="100" bind:value={invented[key]} /></label>
    {/each}
    <button type="button" class="piece" onclick={() => (invented.seed = 1 + Math.floor(Math.random() * 1_000_000))}>Roll a new land (seed {invented.seed})</button>
  {/if}
  <p class="muted">After creating the room you can paint over the map until someone settles.</p>
  <div class="row">
    <button class="piece" onclick={() => (step = 0)}>Back</button>
    <button class="piece gold" onclick={() => (step = 2)}>Next: name and rules</button>
  </div>
{:else}
  <form class="stack" onsubmit={create}>
    <div class="summary">
      <RoomArt {purpose} width={96} />
      <p><strong>{chosen.name}</strong><br />{duration}, up to {rules.maxPlayers} people, {rules.refillSeconds ? 'energy refills' : 'energy from focus only'}.</p>
    </div>
    <label class="field">Room name<input bind:value={name} maxlength="40" minlength="3" required placeholder="{chosen.name} for my group" /></label>
    <label class="field">What is it for? (optional)<input bind:value={description} maxlength="240" /></label>
    <fieldset>
      <legend>Who can join</legend>
      {#each Object.entries(VISIBILITIES) as [id, option] (id)}
        <label class="choice"><input type="radio" bind:group={visibility} value={id} /><span><strong>{option.name}</strong><small>{option.about}</small></span></label>
      {/each}
    </fieldset>
    <label class="field">Accountability
      <select bind:value={verification}>{#each Object.entries(VERIFICATIONS) as [id, option] (id)}<option value={id}>{option.name}</option>{/each}</select>
      <small>{VERIFICATIONS[verification].about}</small>
    </label>
    <div class="row" role="group" aria-label="Rule presets">
      <button type="button" class="piece" onclick={() => (rules = { ...chosen.rules })}>Suggested</button>
      {#each ROOM_PRESETS as preset (preset.id)}
        <button type="button" class="piece" onclick={() => (rules = { ...preset.rules })}>{preset.name}</button>
      {/each}
    </div>
    <details>
      <summary>Adjust every rule</summary>
      <div class="stack">
        {#each RULE_FIELDS as [key, label, min, max, increment] (key)}
          <label class="field">{label}<input type="number" {min} {max} step={increment} bind:value={rules[key]} required /></label>
        {/each}
      </div>
    </details>
    {#if error}<p class="problem" role="alert">{error}</p>{/if}
    <div class="row">
      <button type="button" class="piece" onclick={() => (step = 1)}>Back</button>
      <button class="piece gold" disabled={busy || name.trim().length < 3}>{busy ? 'Building' : 'Create room'}</button>
    </div>
  </form>
{/if}

<style>
  .steps { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; font-size: 0.72rem; color: var(--mist); }
  .steps li { border-top: 5px solid var(--field); padding-top: 5px; display: flex; gap: 5px; }
  .steps li.done { border-color: var(--good); }
  .steps li[aria-current] { border-color: var(--gold); color: var(--bone); font-weight: 700; }
  .cards { display: grid; gap: 7px; }
  .cards button { display: flex; gap: 11px; align-items: center; text-align: left; background: var(--panel-raised); border: 2px solid transparent; border-radius: 13px; padding: 7px; cursor: pointer; }
  .cards button[aria-checked='true'] { border-color: var(--gold); }
  .cards span { display: grid; gap: 2px; }
  small { color: var(--mist); font-size: 0.76rem; }
  .summary { display: flex; gap: 11px; align-items: center; background: var(--panel-raised); border-radius: 13px; padding: 8px; }
  fieldset { border: 0; display: grid; gap: 6px; }
  legend { font-weight: 700; margin-bottom: 5px; }
  .choice { display: flex; gap: 9px; align-items: flex-start; background: var(--panel-raised); border-radius: 10px; padding: 8px 10px; cursor: pointer; }
  .choice span { display: grid; }
  summary { cursor: pointer; font-weight: 700; margin-bottom: 8px; }
</style>
