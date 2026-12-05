<script lang="ts">
  import { type Account, CELL_SPACING_KM, type Discovery } from '@hexhold/shared';
  import { api } from '../../state/api';
  import { game } from '../../state/game.svelte';
  import { token } from '../../state/session';
  import { reconnect } from '../../state/socket';
  import { askForHelp } from '../../state/support.svelte';
  import { closePanel } from '../../state/ui.svelte';

  let { ontour, onaccount }: { ontour: () => void; onaccount: (account: Account) => void } = $props();

  let discoveries = $state<Discovery[]>([]);
  let confirming = $state<'key' | 'out' | 'erase' | null>(null);
  let eraseKey = $state('');
  let erasing = $state(false);
  let eraseError = $state('');

  async function erase(event: SubmitEvent) {
    event.preventDefault();
    erasing = true;
    eraseError = '';
    try {
      await api.eraseMe(eraseKey);
      // The server has already said so in a notice.
      signOut();
    } catch (failure) {
      eraseError = (failure as Error).message;
    } finally {
      erasing = false;
    }
  }

  async function takeData() {
    try {
      await api.exportMyData();
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    }
  }

  if (game.self) api.me().then((me) => (discoveries = me.discoveries)).catch(() => {});

  async function newKey() {
    try {
      const account = await api.newRecoveryKey();
      token.set(account.token);
      onaccount(account);
      reconnect();
      closePanel();
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    }
  }

  function signOut() {
    token.set(null);
    game.signOut();
    reconnect();
    closePanel();
  }
</script>

<button class="piece gold" onclick={ontour}>Take the guided tour</button>
<a class="piece" href="/guide" target="_blank" rel="noopener">Open the full guide</a>
<button class="piece" onclick={() => askForHelp('problem')}>Report a problem or abuse</button>
<p class="muted"><a href="/privacy" target="_blank">Privacy notice</a> and <a href="/terms" target="_blank">terms</a></p>

<h3>Focus powers your expedition</h3>
<ul class="rules">
  <li>Start a focus session with one clear goal. The map rests while the timer runs.</li>
  <li>Finishing earns <b>supplies</b> and experience. Supplies are spent after your energy.</li>
  <li>Time is counted by the server, so only minutes that really pass are rewarded.</li>
  <li><b>Presence checks</b> arrive at random moments. In most rooms you earn for the share you answer. Notes, links and teammates’ reviews build your trust score.</li>
</ul>

<h3>How a season works</h3>
<ul class="rules">
  <li><b>Found</b> one capital on wild land. It can never be taken.</li>
  <li><b>Expand</b> from your borders. From a coast you can sail about {Math.round(game.rules.voyageRange * CELL_SPACING_KM)} km, or {Math.round(game.rules.harbourRange * CELL_SPACING_KM)} km from a harbour (a depot on the coast). A <b>sweep</b> claims a cluster at once.</li>
  <li><b>Energy</b> pays for every move{game.rules.regenMs ? ` and refills by one every ${game.rules.regenMs / 1000}s` : '. This room has no refill, so focus is the only source'}.</li>
  <li><b>Supply</b> must reach your land. Cut it off and a rival takes it cheaply, or it returns to the wild after {Math.round(game.rules.witherMs / 360_000) / 10} hours.</li>
  <li><b>Walls</b> make a cell costlier to take, up to level {game.rules.maxWall}.</li>
  <li><b>Newcomers</b> are shielded near their capital for {game.rules.shieldMs / 60_000} minutes, until they attack someone.</li>
  <li><b>Wonders</b> are worth {game.rules.wonderPoints} points and feed your energy while supplied.</li>
  <li><b>Seasons</b> end with a hall of fame. The map turns wild again; your level, profile and friends stay.</li>
</ul>

<h3>Controls</h3>
<ul class="rules">
  <li>Drag to move. Scroll or pinch to zoom.</li>
  <li>Tap a cell to inspect it, and tap it again to take it.</li>
  <li>Right-click, or use the flag button, to signal a place.</li>
  <li>Keyboard: arrows move, + and − zoom, Enter selects and takes the centre cell, H goes home, F signals.</li>
</ul>

{#if game.self}
  <h3>Secrets found</h3>
  <p class="muted">{discoveries.length} so far. Others are hidden on land, at sea, and somewhere personal to you.</p>
  <ul class="tile-list">
    {#each discoveries as found (found.id)}
      <li><strong>{found.title}</strong><p>{found.text}</p></li>
    {/each}
  </ul>

  <h3>Your account</h3>
  <p class="muted">Game ID {game.self.gameId}</p>
  {#if confirming === 'key'}
    <p>A new key replaces the old one and signs out your other devices.</p>
    <div class="row">
      <button class="piece gold" onclick={newKey}>Make a new key</button>
      <button class="piece" onclick={() => (confirming = null)}>Cancel</button>
    </div>
  {:else if confirming === 'out'}
    <p>You need your game ID and recovery key to get back in. Sign out?</p>
    <div class="row">
      <button class="piece danger" onclick={signOut}>Sign out</button>
      <button class="piece" onclick={() => (confirming = null)}>Cancel</button>
    </div>
  {:else if confirming === 'erase'}
    <form class="stack" onsubmit={erase}>
      <p class="problem">
        This cannot be undone. Your land, focus history, messages and every room you run are deleted. To keep a room,
        hand it to someone else first. Copies in backups are gone within 30 days.
      </p>
      <label class="field">
        Type your recovery key to confirm
        <input bind:value={eraseKey} type="password" autocomplete="current-password" required />
      </label>
      {#if eraseError}<p class="problem" role="alert">{eraseError}</p>{/if}
      <div class="row">
        <button class="piece danger" disabled={erasing || !eraseKey}>{erasing ? 'Deleting' : 'Delete my account'}</button>
        <button class="piece" type="button" onclick={() => ((confirming = null), (eraseKey = ''))}>Keep my account</button>
      </div>
    </form>
  {:else}
    <div class="row">
      <button class="piece" onclick={() => (confirming = 'key')}>New recovery key</button>
      <button class="piece" onclick={() => (confirming = 'out')}>Sign out</button>
      <button class="piece" onclick={takeData}>Download my data</button>
      <button class="link" onclick={() => (confirming = 'erase')}>Delete my account</button>
    </div>
  {/if}
{/if}

<h3>Map data</h3>
<p class="muted">
  Land cover: Copernicus Global Land Service, Land Cover 100m 2019 (CC BY 4.0). Place names: GeoNames (CC BY 4.0).
  Coasts, lakes, rivers and ice: Natural Earth (public domain). Elevation: Mapzen Terrain Tiles on AWS Open Data, built
  from SRTM, GMTED2010, ETOPO1 and other public sources. Climate zones: Beck et al. 2018, Köppen-Geiger maps, CC BY 4.0.
  Hexagons: H3.
</p>

<p class="muted">Made by <a href="https://keshavgarg.com" target="_blank" rel="noopener">keshavgarg.com</a></p>


<details class="credits">
  <summary>Map credits</summary>
  <p class="muted">Copernicus Global Land Cover 100 m and <a href="https://www.geonames.org/" rel="noreferrer" target="_blank">GeoNames</a> (both CC BY 4.0), Natural Earth, Mapzen terrain tiles on AWS, and the climate map of Beck et al. 2018 (CC BY 4.0). Drawn with MapLibre.</p>
  <p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/guide">Guide</a></p>
</details>

<style>
  a.piece {
    text-align: center;
    text-decoration: none;
  }

  .rules {
    display: grid;
    gap: 6px;
    padding-left: 18px;
  }
</style>
