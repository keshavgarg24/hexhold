<script lang="ts">
  import Loader from '../Loader.svelte';
  import {
    type MemberAction,
    PURPOSES,
    PURPOSE_IDS,
    type PurposeId,
    type RoomAdmin,
    type RoomRules,
    type RoomSettings,
    VERIFICATIONS,
    type Verification,
    VISIBILITIES,
    type Visibility,
  } from '@hexhold/shared';
  import { untrack } from 'svelte';
  import Avatar from '../../avatar/Avatar.svelte';
  import { api } from '../../state/api';
  import { ago, count } from '../../state/format';
  import { game } from '../../state/game.svelte';
  import { currentRoom, enterRoom } from '../../state/socket';
  import { openPanel } from '../../state/ui.svelte';
  import { RULE_FIELDS } from '../rooms/rules';

  let { roomId }: { roomId: string } = $props();

  const TABS = ['Settings', 'Members', 'Requests', 'Chat', 'Sprints', 'Rules', 'History'] as const;
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let admin = $state.raw<RoomAdmin | null>(null);
  let tab = $state<(typeof TABS)[number]>('Settings');
  let busy = $state(false);
  let problem = $state('');
  /** The button waiting for a second press before doing something that cannot be undone. */
  let confirming = $state('');

  let form = $state({ name: '', description: '', purpose: 'friends' as PurposeId, visibility: 'private' as Visibility, verification: 'checked' as Verification, announcement: '' });
  let chat = $state({ chatLocked: false, slowSeconds: 0, linksAllowed: true, words: '' });
  let rules = $state<RoomRules | null>(null);
  let sprint = $state({ title: '', minutes: 50, days: [1, 2, 3, 4, 5], time: '09:00' });
  let memberFilter = $state('');

  const owner = $derived(admin?.room.role === 'owner');
  const members = $derived(admin?.members.filter((m) => m.name.toLowerCase().includes(memberFilter.toLowerCase())) ?? []);
  const minutes = $derived(admin?.members.reduce((sum, m) => sum + m.weekMinutes, 0) ?? 0);
  const verified = $derived(admin?.members.reduce((sum, m) => sum + m.verifiedMinutes, 0) ?? 0);

  function take(next: RoomAdmin) {
    admin = next;
    const r = next.room;
    form = { name: r.name, description: r.description, purpose: r.purpose, visibility: r.visibility, verification: r.verification, announcement: r.announcement };
    chat = { ...next.settings, words: next.settings.blockedWords.join(', ') };
    rules = { ...r.rules };
  }

  // The panel is rebuilt for each room, so the ID is read once.
  untrack(() => api.roomAdmin(roomId)).then(take).catch((e: Error) => (problem = e.message));

  async function run(work: () => Promise<RoomAdmin | void>, done = '') {
    busy = true;
    confirming = '';
    try {
      const next = await work();
      if (next) take(next);
      if (done) game.notify(done, 'good');
    } catch (failure) {
      game.notify((failure as Error).message, 'bad');
    } finally {
      busy = false;
    }
  }

  const save = (settings: RoomSettings, done: string) => run(() => api.updateRoom(roomId, settings), done);

  function saveGeneral(event: SubmitEvent) {
    event.preventDefault();
    if (!admin) return;
    const all = $state.snapshot(form);
    // A moderator may change the announcement only, so only that is sent for them.
    void save(owner ? all : { announcement: all.announcement }, 'Saved.');
  }

  const act = (action: MemberAction, gameId: string, extra: { minutes?: number } = {}) =>
    run(() => api.roomMember(roomId, action, gameId, extra));

  /** The first press arms the button; the second does it. */
  function sure(key: string, work: () => void) {
    if (confirming === key) {
      confirming = '';
      work();
    } else confirming = key;
  }

  function addSprint(event: SubmitEvent) {
    event.preventDefault();
    const [h = 0, m = 0] = sprint.time.split(':').map(Number);
    // The chosen local time is stored in UTC; days move with it if the clock crosses midnight.
    const local = new Date();
    local.setHours(h, m, 0, 0);
    const shift = Math.round((Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - Date.UTC(local.getFullYear(), local.getMonth(), local.getDate())) / 86_400_000);
    const weekdays = sprint.days.reduce((bits, day) => bits | (1 << ((day + shift + 7) % 7)), 0);
    if (!weekdays) return game.notify('Choose at least one day.', 'bad');
    void run(() => api.addSchedule(roomId, { title: sprint.title.trim() || PURPOSES[form.purpose].block, minutes: sprint.minutes, weekdays, minuteOfDay: local.getUTCHours() * 60 + local.getUTCMinutes() }), 'Repeating sprint added.');
  }

  function describeSchedule(weekdays: number, minuteOfDay: number) {
    const at = new Date();
    at.setUTCHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
    const shift = (at.getDay() - at.getUTCDay() + 7) % 7;
    const days = DAYS.filter((_, i) => weekdays & (1 << ((i - shift + 7) % 7)));
    return `${days.join(', ')} at ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }

  const copy = (text: string, done: string) =>
    navigator.clipboard.writeText(text).then(() => game.notify(done, 'good'), () => game.notify('Copying is blocked in this browser.', 'bad'));
</script>

<button class="link" onclick={() => openPanel('rooms')}>‹ All rooms</button>
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
{#if !admin}
  {#if !problem}<Loader label="Opening the room" />{/if}
{:else}
  <h3>{admin.room.name} {#if admin.room.archived}<span class="chip">Archived</span>{/if}</h3>
  <p class="muted">You are the {admin.room.role}. {count(admin.members.length, 'member')}. This week: {count(minutes, 'focused minute')}, {verified} verified.</p>

  <div class="tabs" role="tablist">
    {#each TABS as name (name)}
      <button role="tab" aria-selected={tab === name} onclick={() => (tab = name)}>{name}{name === 'Requests' && admin.requests.length ? ` (${admin.requests.length})` : ''}</button>
    {/each}
  </div>

  {#if tab === 'Settings'}
    <form class="stack" onsubmit={saveGeneral}>
      <label class="field">Announcement, pinned for everyone who comes in
        <textarea bind:value={form.announcement} maxlength="400" rows="3"></textarea>
      </label>
      {#if owner}
        <label class="field">Name<input bind:value={form.name} minlength="3" maxlength="40" required /></label>
        <label class="field">Description<input bind:value={form.description} maxlength="240" /></label>
        <label class="field">Kind of room
          <select bind:value={form.purpose}>{#each PURPOSE_IDS as id (id)}<option value={id}>{PURPOSES[id].name}</option>{/each}</select>
        </label>
        <label class="field">Who can join
          <select bind:value={form.visibility}>{#each Object.entries(VISIBILITIES) as [id, v] (id)}<option value={id}>{v.name}</option>{/each}</select>
          <small>{VISIBILITIES[form.visibility].about}</small>
        </label>
        <label class="field">Accountability
          <select bind:value={form.verification}>{#each Object.entries(VERIFICATIONS) as [id, v] (id)}<option value={id}>{v.name}</option>{/each}</select>
          <small>{VERIFICATIONS[form.verification].about}</small>
        </label>
      {/if}
      <button class="piece gold" disabled={busy}>Save</button>
    </form>

    {#if admin.room.code}
      <div class="row">
        <button class="piece" onclick={() => copy(admin!.room.code!, 'Invite code copied.')}>Code {admin.room.code}</button>
        <button class="piece" onclick={() => copy(`${location.origin}/?room=${admin!.room.code}`, 'Invite link copied.')}>Copy invite link</button>
        {#if owner}<button class="piece" disabled={busy} onclick={() => sure('code', () => run(() => api.newRoomCode(roomId), 'New code made. The old one no longer works.'))}>{confirming === 'code' ? 'Press again: old code stops working' : 'Make a new code'}</button>{/if}
      </div>
    {/if}

    {#if owner}
      <h3>Room actions</h3>
      <div class="row">
        <button class="piece" disabled={busy} onclick={() => sure('season', () => run(() => api.newRoomSeason(roomId), 'A new season has begun.'))}>{confirming === 'season' ? 'Press again: all land is cleared' : 'Start a new season'}</button>
        <button class="piece" disabled={busy} onclick={() => run(() => api.archiveRoom(roomId, !admin!.room.archived))}>{admin.room.archived ? 'Reopen to new members' : 'Archive (close to new members)'}</button>
        <button class="piece danger" disabled={busy} onclick={() => sure('delete', () => run(async () => { await api.deleteRoom(roomId); if (currentRoom() === roomId) enterRoom('world'); openPanel('rooms'); }, 'Room deleted.'))}>{confirming === 'delete' ? 'Press again to delete for good' : 'Delete room'}</button>
      </div>
    {/if}
    <button class="piece" disabled={busy} onclick={() => run(() => api.roomExport(roomId))}>Download focus records (CSV, 90 days)</button>
  {:else if tab === 'Members'}
    <input bind:value={memberFilter} placeholder="Filter by name" aria-label="Filter members" />
    <ul class="tile-list">
      {#each members as member (member.gameId)}
        <li class="member">
          <Avatar avatar={member.avatar} size={34} />
          <div>
            <p><button class="link" onclick={() => openPanel('profile', member.gameId)}>{member.name}</button>
              {#if member.role !== 'member'}<span class="chip">{member.role}</span>{/if}</p>
            <small>{member.online ? 'Online' : `Seen ${ago(member.lastSeen, game.now)}`}. Week: {member.weekMinutes} min, {member.verifiedMinutes} verified.{member.mutedUntil && member.mutedUntil > game.now ? ' Muted.' : ''}</small>
            {#if member.gameId !== game.self?.gameId && member.role !== 'owner' && (owner || member.role === 'member')}
              <div class="actions">
                {#if member.mutedUntil && member.mutedUntil > game.now}
                  <button class="link" disabled={busy} onclick={() => act('unmute', member.gameId)}>Unmute</button>
                {:else}
                  <button class="link" disabled={busy} onclick={() => act('mute', member.gameId, { minutes: 15 })}>Mute 15 min</button>
                  <button class="link" disabled={busy} onclick={() => act('mute', member.gameId, { minutes: 1440 })}>Mute a day</button>
                {/if}
                <button class="link" disabled={busy} onclick={() => sure(`kick${member.gameId}`, () => act('kick', member.gameId))}>{confirming === `kick${member.gameId}` ? 'Confirm remove' : 'Remove'}</button>
                <button class="link" disabled={busy} onclick={() => sure(`ban${member.gameId}`, () => act('ban', member.gameId))}>{confirming === `ban${member.gameId}` ? 'Confirm ban' : 'Ban'}</button>
                {#if owner}
                  <button class="link" disabled={busy} onclick={() => act(member.role === 'moderator' ? 'demote' : 'promote', member.gameId)}>{member.role === 'moderator' ? 'Remove as moderator' : 'Make moderator'}</button>
                  <button class="link" disabled={busy} onclick={() => sure(`own${member.gameId}`, () => act('transfer', member.gameId))}>{confirming === `own${member.gameId}` ? 'Confirm: hand over the room' : 'Make owner'}</button>
                {/if}
              </div>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if admin.banned.length}
      <h3>Banned</h3>
      <ul class="tile-list">
        {#each admin.banned as ban (ban.gameId)}
          <li><strong>{ban.name}</strong> <small>{ago(ban.at, game.now)}{ban.reason ? `: ${ban.reason}` : ''}</small> <button class="link" disabled={busy} onclick={() => act('unban', ban.gameId)}>Unban</button></li>
        {/each}
      </ul>
    {/if}
  {:else if tab === 'Requests'}
    <ul class="tile-list">
      {#each admin.requests as request (request.gameId)}
        <li>
          <p><strong>{request.name}</strong> <small>asked {ago(request.at, game.now)}</small></p>
          {#if request.note}<p>{request.note}</p>{/if}
          <div class="row">
            <button class="piece gold" disabled={busy} onclick={() => act('approve', request.gameId)}>Let them in</button>
            <button class="piece" disabled={busy} onclick={() => act('deny', request.gameId)}>Decline</button>
          </div>
        </li>
      {:else}
        <li class="muted">{admin.room.visibility === 'request' ? 'Nobody is waiting.' : 'Requests appear here when the room is set to join by approval.'}</li>
      {/each}
    </ul>
  {:else if tab === 'Chat'}
    <form class="stack" onsubmit={(e) => { e.preventDefault(); void save({ chatLocked: chat.chatLocked, slowSeconds: Number(chat.slowSeconds), blockedWords: chat.words.split(',').map((w) => w.trim()).filter((w) => w.length >= 2), ...(owner ? { linksAllowed: chat.linksAllowed } : {}) }, 'Chat settings saved.'); }}>
      <label class="check"><input type="checkbox" bind:checked={chat.chatLocked} />Only the owner and moderators can post</label>
      {#if owner}<label class="check"><input type="checkbox" bind:checked={chat.linksAllowed} />Members may post links</label>{/if}
      <label class="field">Slow mode: seconds between messages (0 is off)<input type="number" min="0" max="600" bind:value={chat.slowSeconds} /></label>
      <label class="field">Blocked words, separated by commas<textarea bind:value={chat.words} rows="2"></textarea></label>
      <button class="piece gold" disabled={busy}>Save</button>
    </form>
    <h3>Reported messages</h3>
    <ul class="tile-list">
      {#each admin.reports as report (report.messageId)}
        <li>
          <p><strong>{report.author}</strong> <small>{report.count} report{report.count === 1 ? '' : 's'}</small></p>
          <p>{report.body}</p>
          <button class="piece danger" disabled={busy} onclick={() => run(async () => { await api.chatRemove(report.messageId); return api.roomAdmin(roomId); })}>Remove message</button>
        </li>
      {:else}<li class="muted">No reports.</li>{/each}
    </ul>
  {:else if tab === 'Sprints'}
    <p class="muted">A repeating sprint starts itself at the chosen time, so nobody has to remember. Anyone can join it from the sprint board.</p>
    <ul class="tile-list">
      {#each admin.schedules as item (item.id)}
        <li><strong>{item.title}</strong> <small>{item.minutes} min. {describeSchedule(item.weekdays, item.minuteOfDay)} your time.</small>
          <button class="link" disabled={busy} onclick={() => run(() => api.removeSchedule(roomId, item.id))}>Remove</button></li>
      {:else}<li class="muted">None yet.</li>{/each}
    </ul>
    <form class="stack" onsubmit={addSprint}>
      <label class="field">Name<input bind:value={sprint.title} maxlength="80" placeholder="Morning {PURPOSES[form.purpose].block.toLowerCase()}" /></label>
      <label class="field">Minutes<input type="number" min="5" max="180" bind:value={sprint.minutes} required /></label>
      <label class="field">Time, in your time zone<input type="time" bind:value={sprint.time} required /></label>
      <div class="row" role="group" aria-label="Days">
        {#each DAYS as day, i (day)}
          <button type="button" class="piece" aria-pressed={sprint.days.includes(i)} onclick={() => (sprint.days = sprint.days.includes(i) ? sprint.days.filter((d) => d !== i) : [...sprint.days, i])}>{day}</button>
        {/each}
      </div>
      <button class="piece gold" disabled={busy}>Add repeating sprint</button>
    </form>
  {:else if tab === 'Rules'}
    {#if owner && rules}
      <form class="stack" onsubmit={(e) => { e.preventDefault(); void save({ rules: $state.snapshot(rules)! }, 'Rules saved. Everyone reconnects.'); }}>
        <p class="muted">Changes apply at once and players reconnect. A new season length applies from the next season.</p>
        {#each RULE_FIELDS as [key, label, min, max, increment] (key)}
          <label class="field">{label}<input type="number" {min} {max} step={increment} bind:value={rules[key]} required /></label>
        {/each}
        <button class="piece gold" disabled={busy}>Save rules</button>
      </form>
    {:else}<p class="muted">Only the owner can change the rules.</p>{/if}
  {:else}
    <p class="muted">What the owner and moderators have done, newest first.</p>
    <ul class="tile-list">
      {#each admin.audit as entry, i (i)}
        <li><strong>{entry.actor}</strong> {entry.action}{entry.detail ? `: ${entry.detail}` : ''} <small>{ago(entry.at, game.now)}</small></li>
      {:else}<li class="muted">Nothing yet.</li>{/each}
    </ul>
  {/if}
{/if}

<style>
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; }
  .tabs button { border: 0; border-radius: 99px; background: var(--field); padding: 5px 11px; cursor: pointer; font-size: 0.8rem; }
  .tabs button[aria-selected='true'] { background: var(--gold); color: var(--deep); font-weight: 800; }
  .check { display: flex; gap: 9px; align-items: center; }
  .member { display: grid; grid-template-columns: auto 1fr; gap: 9px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.76rem; }
  small { color: var(--mist); }
  li { overflow-wrap: anywhere; }
  textarea { resize: vertical; }
</style>
