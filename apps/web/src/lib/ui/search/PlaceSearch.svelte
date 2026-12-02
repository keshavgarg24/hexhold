<script lang="ts">
  import { type FoundPlace, cellAt, parseCoordinates, placeKind } from '@hexhold/shared';
  import { countryName } from '../../state/countries';
  import { stored } from '../../state/session';
  import { flyTo, ui } from '../../state/ui.svelte';
  import { type Place, worldData } from '../../state/world.svelte';

  /** `floating` is the box on the map; the other sits inside the Places panel. */
  let { floating = false }: { floating?: boolean } = $props();

  type Entry = Pick<FoundPlace, 'name' | 'kind' | 'lat' | 'lng' | 'population' | 'country'> & Partial<FoundPlace>;

  const RECENT_KEY = 'hexhold.searches';
  const RECENT_KEPT = 5;
  const PAUSE_MS = 90;
  const uid = $props.id();

  let query = $state('');
  let found = $state.raw<FoundPlace[]>([]);
  let nearby = $state.raw<Place[]>([]);
  let picked = $state.raw<Entry | null>(null);
  let recent = $state.raw<Entry[]>(readRecent());
  let progress = $state<'idle' | 'searching' | 'done' | 'failed'>('idle');
  let open = $state(false);
  let active = $state(0);
  let attempt = $state(0);
  let input = $state<HTMLInputElement>();
  let root = $state<HTMLElement>();

  const coordinates = $derived(parseCoordinates(query));

  function readRecent(): Entry[] {
    try {
      const saved = JSON.parse(stored.get(RECENT_KEY) ?? '[]');
      return Array.isArray(saved) ? saved.slice(0, RECENT_KEPT) : [];
    } catch {
      return [];
    }
  }

  $effect(() => {
    const wanted = query.trim();
    void attempt;
    active = 0;
    if (wanted.length < 2 || parseCoordinates(wanted)) {
      found = [];
      progress = 'idle';
      return;
    }
    progress = 'searching';
    let stale = false;
    const timer = setTimeout(() => {
      worldData
        .search(wanted)
        .then((places) => !stale && ((found = places), (progress = 'done')))
        .catch(() => !stale && ((found = []), (progress = 'failed')));
    }, PAUSE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });

  /** What the list is showing now, so the arrow keys and Enter act on what is seen. */
  const listed = $derived.by((): Entry[] => {
    if (query.trim().length >= 2) return found;
    return picked ? nearby.map((p) => ({ ...p, country: '' })) : recent;
  });

  const zoomFor = (kind: number) => {
    const id = placeKind(kind).id;
    return id === 'country' ? 4.6 : id === 'region' ? 6.4 : id === 'capital' || id === 'city' ? 11 : 12.8;
  };

  const detail = (entry: Entry) =>
    [
      placeKind(entry.kind).name,
      countryName(entry.country),
      entry.population ? `${entry.population.toLocaleString()} people` : '',
    ]
      .filter(Boolean)
      .join(', ');

  function pick(entry: Entry) {
    const cell = cellAt(entry.lat, entry.lng);
    flyTo(cell, zoomFor(entry.kind));
    // A whole country has no one hexagon worth showing.
    // On the map the place's card opens; in the panel the suggestions stay in view instead.
    if (floating) {
      ui.selected = placeKind(entry.kind).group === 'region' ? null : cell;
      close();
    }
    const { name, kind, lat, lng, population, country } = entry;
    recent = [
      { name, kind, lat, lng, population, country },
      ...recent.filter((r) => r.name !== name || r.lat !== lat),
    ].slice(0, RECENT_KEPT);
    stored.set(RECENT_KEY, JSON.stringify(recent));
    picked = entry;
    nearby = [];
    query = '';
    if (placeKind(kind).group !== 'region') {
      void worldData.nearby(entry).then((places) => picked === entry && (nearby = places));
    }
  }

  function go(point: { lat: number; lng: number }) {
    flyTo(cellAt(point.lat, point.lng), 12.8);
    close();
  }

  function close() {
    open = false;
    input?.blur();
  }

  function clear() {
    query = '';
    picked = null;
    nearby = [];
    input?.focus();
  }

  function keys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (listed.length) active = (active + (event.key === 'ArrowDown' ? 1 : -1) + listed.length) % listed.length;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (coordinates) go(coordinates);
      else if (listed[active]) pick(listed[active] as Entry);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      if (query) query = '';
      else close();
    }
  }

  /** "/" jumps to the search box from anywhere that is not already being typed in. */
  function shortcut(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (!floating || event.key !== '/' || event.ctrlKey || event.metaKey) return;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    input?.focus();
  }

  function outside(event: PointerEvent) {
    if (floating && open && !root?.contains(event.target as Node)) open = false;
  }
</script>

<svelte:window onkeydown={shortcut} onpointerdown={outside} />

<div class="search" class:floating class:open={floating && open} bind:this={root}>
  <div class="box" class:surface={floating}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.500 15.500 5 5" /></svg>
    <input
      bind:this={input}
      bind:value={query}
      onfocus={() => ((open = true), worldData.warmSearch())}
      oninput={() => (open = true)}
      onkeydown={keys}
      type="text"
      inputmode="search"
      enterkeyhint="search"
      maxlength="80"
      placeholder={floating ? 'Search any place' : 'City, village, mountain, landmark'}
      aria-label="Search places"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={!floating || open}
      aria-controls="{uid}-results"
      aria-activedescendant={listed[active] ? `${uid}-${active}` : undefined}
      autocomplete="off"
      spellcheck="false"
    />
    {#if query || picked}<button class="clear" onclick={clear} aria-label="Clear search">×</button>{/if}
  </div>

  {#if floating && !open && picked && nearby.length}
    <div class="also surface" role="group" aria-label="Places near {picked.name}">
      <span>Also near {picked.name}</span>
      {#each nearby.slice(0, 4) as place (`${place.name}|${place.lat}|${place.lng}`)}
        <button class="chip" title={placeKind(place.kind).name} onclick={() => pick({ ...place, country: picked?.country ?? '' })}>{place.name}</button>
      {/each}
      <button class="dismiss" onclick={() => (picked = null)} aria-label="Hide suggestions">×</button>
    </div>
  {/if}

  {#if !floating || open}
    <div class="results" class:surface={floating}>
      {#if coordinates}
        <button class="option go" onclick={() => coordinates && go(coordinates)}>
          <strong>Go to {coordinates.lat}, {coordinates.lng}</strong>
        </button>
      {:else}
        {#if query.trim().length < 2}
          {#if picked && nearby.length}<h3>Near {picked.name}</h3>
          {:else if !picked && recent.length}<h3>Recent</h3>
          {:else if !picked}<p class="note">Try a city, a mountain or a landmark. Add a country after a comma, as in “London, Canada”.</p>{/if}
        {:else if progress === 'done' && found[0]?.similar}
          <h3>No exact match. Similar names</h3>
        {/if}
        <ul id="{uid}-results" role="listbox" aria-label="Places">
          {#each listed as entry, i (`${entry.name}|${entry.lat}|${entry.lng}|${entry.kind}`)}
            <li id="{uid}-{i}" role="option" aria-selected={i === active}>
              <button class="option" class:active={i === active} tabindex="-1" onclick={() => pick(entry)} onpointermove={() => (active = i)}>
                <strong>{entry.name}</strong>
                <small>{entry.alias ? `Also called ${entry.alias}. ` : ''}{detail(entry)}</small>
              </button>
            </li>
          {/each}
        </ul>
        {#if progress === 'failed'}
          <p class="note problem" role="alert">Search could not load. <button class="link" onclick={() => attempt++}>Try again</button></p>
        {:else if progress === 'searching' && !found.length}
          <p class="note" role="status">Searching</p>
        {:else if progress === 'done' && !found.length}
          <p class="note" role="status">Nothing found. Try fewer letters or another spelling.</p>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .search { display: flex; flex-direction: column; gap: 6px; min-height: 0; width: 100%; }
  .search.floating { max-height: 100%; }
  .box { display: flex; align-items: center; gap: 8px; flex: none; }
  .floating .box { padding: 4px 6px 4px 12px; border-radius: 12px; }
  svg { flex: none; width: 18px; height: 18px; fill: none; stroke: var(--mist); stroke-width: 2.200; stroke-linecap: round; }
  .box input { flex: 1; min-width: 0; }
  .floating .box input { background: transparent; border: 0; padding: 7px 0; }
  .floating .box:focus-within { outline: 3px solid var(--gold); outline-offset: 1px; }
  .floating .box input:focus-visible { outline: none; }
  .clear { flex: none; border: 0; background: none; font-size: 1.4rem; line-height: 1; cursor: pointer; padding: 2px 6px; }
  .results { display: flex; flex-direction: column; gap: 4px; }
  /* Scrolls inside its own space, so it never runs over what is around it. */
  .floating .results { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px; }
  ul { list-style: none; display: grid; gap: 2px; }
  .option { display: grid; width: 100%; text-align: left; background: none; border: 0; border-radius: 9px; padding: 7px 9px; cursor: pointer; }
  .option.active, .option.go:hover { background: var(--panel-raised); box-shadow: inset 0 0 0 2px var(--rim); }
  strong { overflow-wrap: anywhere; font-size: 0.9rem; }
  small { color: var(--mist); font-size: 0.75rem; }
  .also { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; padding: 7px 30px 7px 10px; position: relative; border-radius: 12px; max-height: 92px; overflow-y: auto; }
  .also span { width: 100%; color: var(--mist); font-size: 0.74rem; }
  .also .chip { border: 0; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .also .chip:hover { box-shadow: inset 0 0 0 2px var(--gold); }
  .dismiss { position: absolute; top: 3px; right: 5px; border: 0; background: none; font-size: 1.2rem; line-height: 1; cursor: pointer; }
  @media (max-height: 599px) { .also { display: none; } }
  h3 { font: 700 0.78rem "Figtree Variable", system-ui, sans-serif; color: var(--mist); padding: 4px 9px 0; }
  .note { color: var(--mist); font-size: 0.8rem; padding: 6px 9px; }
  .note.problem { color: #ffb3a6; }
</style>
