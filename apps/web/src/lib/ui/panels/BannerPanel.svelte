<script lang="ts">
  import { LIMITS } from '@hexhold/shared';
  import { game } from '../../state/game.svelte';
  import { send } from '../../state/socket';
  import { flyTo } from '../../state/ui.svelte';
  import PlayerRow from '../PlayerRow.svelte';

  let name = $state('');
  let code = $state(game.invite ?? '');
  let copied = $state(false);
  let leaving = $state(false);

  const link = $derived(game.banner ? `${location.origin}/?banner=${game.banner.code}` : '');

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      game.notify('Copying is blocked here. Select the link instead.', 'bad');
    }
  }
</script>

{#if game.banner}
  <h3>{game.banner.name}</h3>
  <p class="muted">
    Your territories form one supply network. If your land touches an ally's, supply flows between your capitals.
  </p>
  <ul class="tile-list">
    {#each game.banner.members as member (member.gameId)}
      <li>
        <PlayerRow player={member}>
          {#if member.capital}<button class="piece" onclick={() => member.capital && flyTo(member.capital)}>Map</button>{/if}
        </PlayerRow>
      </li>
    {/each}
  </ul>
  <p class="muted">{game.banner.members.length} of {LIMITS.maxBannerSize} members.</p>
  <label class="field">Invite link<input readonly value={link} onfocus={(e) => e.currentTarget.select()} /></label>
  <button class="piece gold" onclick={copy}>{copied ? 'Link copied' : 'Copy invite link'}</button>
  {#if leaving}
    <p>Leave {game.banner.name}? You cannot join another for {LIMITS.bannerSwitchMs / 60_000} minutes.</p>
    <div class="row">
      <button class="piece danger" onclick={() => (send({ type: 'banner.leave' }), (leaving = false))}>Leave banner</button>
      <button class="piece" onclick={() => (leaving = false)}>Stay</button>
    </div>
  {:else}
    <button class="link" onclick={() => (leaving = true)}>Leave this banner</button>
  {/if}
{:else}
  <p>A banner is a team of up to {LIMITS.maxBannerSize}. Members cannot attack each other and share one supply network.</p>
  <form
    class="stack"
    onsubmit={(event) => {
      event.preventDefault();
      send({ type: 'banner.join', code: code.trim().toUpperCase() });
    }}
  >
    <label class="field">Invite code<input bind:value={code} maxlength="6" autocapitalize="characters" spellcheck="false" /></label>
    <button class="piece gold" disabled={code.trim().length !== 6}>Join banner</button>
  </form>
  <form
    class="stack"
    onsubmit={(event) => {
      event.preventDefault();
      send({ type: 'banner.create', name: name.trim() });
    }}
  >
    <label class="field">Or raise your own<input bind:value={name} maxlength="24" placeholder="Banner name" /></label>
    <button class="piece" disabled={name.trim().length < 3}>Raise banner</button>
  </form>
{/if}
