<script lang="ts">
  import Loader from '../Loader.svelte';
  import {
    LOOKING_FOR,
    PLAY_STYLES,
    POST_MAX,
    type PublicProfile,
    REPORT_REASONS,
    SOCIALS,
    SOCIAL_IDS,
    titleFor,
    xpForLevel,
  } from '@hexhold/shared';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { ago, localTime } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { flyTo, openPanel } from '../../state/ui.svelte';

  let { gameId }: { gameId: string } = $props();

  let player = $state<PublicProfile | null>(null);
  let error = $state('');
  let draft = $state('');
  let busy = $state(false);
  let reporting = $state(false);
  let reason = $state<keyof typeof REPORT_REASONS>('spam');
  let detail = $state('');
  let copied = $state('');

  const own = $derived(gameId === game.self?.gameId);

  async function load() {
    try {
      player = await api.player(gameId);
      error = '';
    } catch (failure) {
      error = (failure as Error).message;
    }
  }
  void load();

  async function run(work: () => Promise<unknown>, done?: string) {
    busy = true;
    try {
      await work();
      if (done) game.notify(done, 'good');
      await load();
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = label;
    } catch {
      game.notify('Copying is blocked here. Select the text instead.', 'bad');
    }
  }

  const share = $derived.by(() => {
    if (!player) return 0;
    const from = xpForLevel(player.level);
    return (player.xp - from) / (xpForLevel(player.level + 1) - from);
  });
</script>

{#if error}
  <p class="problem" role="alert">{error}</p>
  <button class="piece" onclick={load}>Try again</button>
{:else if !player}
  <Loader label="Finding that explorer" />
{:else}
  {@const p = player.profile}
  <div class="hero" style:--cloth={player.color}>
    <Avatar avatar={player.avatar} size={92} />
    <h3>{player.name}</h3>
    <button class="id" onclick={() => player && copy('id', player.gameId)} title="Copy game ID">
      {player.gameId}<span>{copied === 'id' ? 'Copied' : 'Copy'}</span>
    </button>
  </div>

  <div>
    <p><strong>Level {player.level} {titleFor(player.level)}</strong>{player.banner ? `, flies with ${player.banner}` : ''}</p>
    <div class="bar" role="progressbar" aria-label="Experience" aria-valuenow={Math.round(share * 100)} aria-valuemin="0" aria-valuemax="100">
      <i style:width="{share * 100}%"></i>
    </div>
    <p class="muted">
      {player.xp.toLocaleString()} experience. {player.online ? 'Online now.' : ''}
      Joined {new Date(player.joinedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}.
      {player.followers} followers, {player.following} following.
    </p>
  </div>

  {#if p.motto}<p class="motto">“{p.motto}”</p>{/if}

  <p>
    <strong>{player.focus.streak}</strong> day focus streak, <strong>{player.focus.weekMinutes}</strong> minutes this week,
    {Math.round(player.focus.totalMinutes / 6) / 10} hours in all.
  </p>

  {#if player.emotes.length}
    <div class="row">
      {#each player.emotes as emote, i (i)}
        <span title={emote.name}><Avatar avatar={player.avatar} {emote} size={44} /></span>
      {/each}
    </div>
  {/if}

  {#if own}
    <div class="row">
      <button class="piece gold" onclick={() => openPanel('edit-profile')}>Edit profile</button>
      <button class="piece" onclick={() => openPanel('figure')}>Figure and emotes</button>
      <button class="piece" onclick={() => openPanel('banner')}>My banner</button>
    </div>
  {:else if player.relationship}
    {@const link = player.relationship}
    <div class="row">
      <button class="piece gold" disabled={!link.canMessage} onclick={() => openPanel('thread', gameId)}>Message</button>
      <button class="piece" disabled={busy || link.blocked} onclick={() => run(() => api.follow(gameId, !link.following))}>
        {link.following ? 'Unfollow' : 'Follow'}
      </button>
      {#if link.followsYou}<span class="chip">Follows you</span>{/if}
    </div>
  {/if}
  {#if player.capital}
    <button class="piece" onclick={() => player?.capital && flyTo(player.capital)}>Show their capital on the map</button>
  {/if}

  {#if p.about}<p class="about">{p.about}</p>{/if}

  <dl>
    {#if p.pronouns}<dt>Pronouns</dt><dd>{p.pronouns}</dd>{/if}
    {#if p.homeBase}<dt>Home base</dt><dd>{p.homeBase}</dd>{/if}
    {#if p.languages}<dt>Languages</dt><dd>{p.languages}</dd>{/if}
    {#if p.timeZone && localTime(p.timeZone)}<dt>Local time</dt><dd>{localTime(p.timeZone)} ({p.timeZone})</dd>{/if}
    {#if p.playStyle}<dt>Play style</dt><dd>{PLAY_STYLES[p.playStyle]}</dd>{/if}
  </dl>

  {#if p.lookingFor.length}
    <div>
      <h3>Looking for</h3>
      <div class="row">{#each p.lookingFor as wish (wish)}<span class="chip">{LOOKING_FOR[wish]}</span>{/each}</div>
    </div>
  {/if}

  {#if Object.keys(p.socials).length}
    <div>
      <h3>Find them elsewhere</h3>
      <div class="row">
        {#each SOCIAL_IDS as id (id)}
          {@const handle = p.socials[id]}
          {#if handle}
            {@const social = SOCIALS[id]}
            {#if 'url' in social && social.url}
              <a class="chip" href={social.url(handle)} target="_blank" rel="noopener noreferrer nofollow">{social.label}: {handle}</a>
            {:else}
              <button class="chip plain" onclick={() => copy(id, handle)}>{social.label}: {handle}{copied === id ? ' (copied)' : ''}</button>
            {/if}
          {/if}
        {/each}
        {#if p.socials.website}
          <a class="chip" href={p.socials.website} target="_blank" rel="noopener noreferrer nofollow">{new URL(p.socials.website).hostname}</a>
        {/if}
      </div>
    </div>
  {/if}

  <div class="stats">
    {#each [['Cells', player.stats.cells], ['Points', player.stats.points], ['Wonders', player.stats.wonders], ['Claimed', player.stats.claimed], ['Captured', player.stats.captured], ['Lost', player.stats.lost], ['Voyages', player.stats.voyages], ['Seasons won', player.stats.seasonWins], ['Secrets', player.discoveries]] as const as [label, value] (label)}
      <div><b>{value.toLocaleString()}</b><span>{label}</span></div>
    {/each}
  </div>

  <h3>Field notes</h3>
  {#if own}
    <form
      class="stack"
      onsubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await api.createPost(draft);
          draft = '';
        });
      }}
    >
      <textarea bind:value={draft} maxlength={POST_MAX} placeholder="Post something about you or your campaign" aria-label="New post"></textarea>
      <button class="piece gold" disabled={busy || !draft.trim()}>Post</button>
    </form>
  {/if}
  <ul class="tile-list">
    {#each player.posts as post (post.id)}
      <li>
        <p class="about">{post.body}</p>
        <p class="muted">
          {ago(post.at)}
          {#if own}<button class="link" onclick={() => run(() => api.deletePost(post.id))}>Delete</button>{/if}
        </p>
      </li>
    {:else}
      <li class="muted">Nothing posted yet.</li>
    {/each}
  </ul>

  {#if player.relationship}
    <div class="row">
      <button class="link" onclick={() => run(() => api.block(gameId, !player?.relationship?.blocked))}>
        {player.relationship.blocked ? 'Unblock' : 'Block'} {player.name}
      </button>
      <button class="link" onclick={() => (reporting = !reporting)}>Report</button>
    </div>
    {#if reporting}
      <form
        class="stack"
        onsubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.report(gameId, reason, detail);
            reporting = false;
            detail = '';
          }, 'Report sent. Thank you.');
        }}
      >
        <label class="field">Reason
          <select bind:value={reason}>
            {#each Object.entries(REPORT_REASONS) as [value, label] (value)}<option {value}>{label}</option>{/each}
          </select>
        </label>
        <label class="field">Details (optional)<input bind:value={detail} maxlength="300" /></label>
        <button class="piece danger" disabled={busy}>Send report</button>
      </form>
    {/if}
  {/if}
{/if}

<style>
  .hero {
    border-radius: 14px;
    padding: 14px;
    background: var(--panel-raised);
    border-top: 12px solid var(--cloth);
  }

  .hero h3 {
    font-size: 1.7rem;
    overflow-wrap: anywhere;
  }

  .id {
    border: 0;
    background: var(--field);
    border-radius: 8px;
    padding: 4px 10px;
    margin-top: 6px;
    font-weight: 800;
    letter-spacing: 0.06em;
    cursor: pointer;
  }

  .id span {
    color: var(--gold);
    margin-left: 10px;
    letter-spacing: 0;
    font-size: 0.76rem;
  }

  .bar {
    height: 7px;
    border-radius: 4px;
    background: var(--field);
    overflow: hidden;
    margin: 6px 0;
  }

  .bar i {
    display: block;
    height: 100%;
    background: var(--good);
  }

  .motto {
    font: 600 1.15rem/1.3 var(--display);
  }

  .about {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 14px;
  }

  dt {
    color: var(--mist);
  }

  dd {
    overflow-wrap: anywhere;
  }

  a.chip {
    color: var(--bone);
    text-decoration-color: var(--gold);
  }

  .plain {
    border: 0;
    cursor: pointer;
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .stats div {
    background: var(--panel-raised);
    border-radius: 10px;
    padding: 8px;
    display: grid;
    text-align: center;
  }

  .stats b {
    font: 800 1.2rem var(--display);
    color: var(--gold);
  }

  .stats span {
    font-size: 0.72rem;
    color: var(--mist);
  }
</style>
