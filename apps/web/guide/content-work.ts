// Chapters about focus, accountability and rooms.
import {
  CHECK_EVERY_MINUTES,
  CHECK_MIN_MINUTES,
  CHECK_WINDOW_MS,
  FLAG_NAMES,
  FOCUS_DAILY_REWARDED_MINUTES,
  FOCUS_MAX_MINUTES,
  FOCUS_MIN_MINUTES,
  FOCUS_PARTIAL_MINUTES,
  FOCUS_PRESETS,
  MAX_BUDDIES,
  MAX_OPEN_TASKS,
  PROOF_NOTE_MIN,
  payShare,
  planChecks,
} from '../../../packages/shared/src/focus';
import { PURPOSES, PURPOSE_IDS } from '../../../packages/shared/src/purposes';
import {
  MAX_MAP_EDITS,
  MAX_ROOMS_PER_OWNER,
  MAX_SCHEDULES,
  ROOM_PRESETS,
  VERIFICATIONS,
  VISIBILITIES,
} from '../../../packages/shared/src/rooms';
import { RULE_FIELDS } from '../src/lib/ui/rooms/rules';
import { type Chapter, esc, example, note, p, steps, table, ul } from './html';

const percent = (v: number) => `${Math.round(v * 100)}%`;
const checks = (m: number) => planChecks(m, () => 0.5).length;

export const WORK: Chapter[] = [
  {
    id: 'focus',
    title: 'Focus and productivity',
    summary: 'Timers, rewards, tasks, goals, streaks, insights and buddies.',
    topics: [
      {
        id: 'timer',
        title: 'Focus sessions',
        also: 'pomodoro timer start stop quiet mode work session deep work',
        body:
          steps([
            'Open <b>Focus</b>. Write one clear outcome, such as “draft the report introduction”.',
            `Pick ${FOCUS_PRESETS.join(', ')} minutes, or type any length from ${FOCUS_MIN_MINUTES} to ${FOCUS_MAX_MINUTES}.`,
            'Optionally count it toward a task, let your room read the goal, and allow a chime and notification.',
            'Press <b>Start focusing</b>. The map dims (quiet mode), game moves pause and the tab title counts down. Switch to your real work.',
            'Press <b>I got distracted</b> whenever you drift. It takes one tap and shows up in your insights.',
            'At the end, say what you did, add a link if you like, rate your focus from 1 to 5, and answer whether you reached the goal.',
          ]) +
          p(
            'The server keeps the time, so changing your computer’s clock does nothing. One session can run at a time, on any of your devices. Others in the room can see that you are focusing, and your goal only if you share it.',
          ),
      },
      {
        id: 'rewards',
        title: 'How focus is rewarded',
        also: 'supplies xp reward partial early stop daily cap limit',
        body:
          ul([
            'Each paid minute earns the room’s supplies-per-minute and up to 4 experience.',
            `Stopping before ${FOCUS_PARTIAL_MINUTES} minutes earns nothing. Stopping later earns half rate.`,
            `Only the first ${FOCUS_DAILY_REWARDED_MINUTES / 60} hours a day are paid, so nobody is paid to overwork.`,
            'The share actually paid then follows the room’s accountability rule, explained in the next chapter.',
            'Saying “not this time” does not reduce your reward: honest answers should never cost you.',
          ]) +
          example(
            'a fully checked 50 minute session in the public world',
            p(
              `50 minutes × 20 supplies = 1,000 supplies. It has ${checks(50)} presence checks. Answer both and you get all 1,000; answer one and you get 500.`,
            ),
          ),
      },
      {
        id: 'tasks',
        title: 'Tasks, estimates and the daily plan',
        also: 'todo list planning today estimate',
        body: p(
          `Keep up to ${MAX_OPEN_TASKS} open tasks. Add how many minutes you expect each to take. Mark tasks <b>Today</b> to make your plan; the panel shows how many planned tasks are done. When a session counts toward a task, its focused minutes add up beside your estimate, so you learn how long things really take.`,
        ),
      },
      {
        id: 'goals',
        title: 'Goals, streaks and calendar',
        also: 'daily weekly goal streak habit heatmap calendar history',
        body: p(
          'Set a daily goal (progress bar) and a weekly goal. A <b>streak</b> counts days in a row with focus; today not started yet does not break it. The calendar shows 18 weeks, darker for more minutes. Days begin at your own midnight.',
        ),
      },
      {
        id: 'insights',
        title: 'Insights and export',
        also: 'analytics statistics report best hour csv download data',
        body:
          p(
            '<b>Insights</b> cover your last 90 days and are visible only to you: sessions finished, goals reached, average length, distractions per hour, presence checks answered, verified share, your focus rating, your best hour, and minutes by hour and weekday.',
          ) + p('Download your whole history as a CSV file for a spreadsheet.'),
      },
      {
        id: 'buddies',
        title: 'Accountability buddies',
        also: 'partner friend pair accountability',
        body:
          p(
            `Pair with up to ${MAX_BUDDIES} people using their game IDs (Focus → Buddies). Nothing is shared until both agree. Paired buddies see each other’s minutes today and this week, weekly goal progress, streak, trust score and whether the other is focusing now. Goals and notes are not shared this way. Either side can end it at once.`,
          ) +
          example(
            'two students before exams',
            p(
              'Priya and Sam each set a 600 minute weekly goal and pair up. Each evening they can see who is behind and send a message.',
            ),
          ),
      },
    ],
  },
  {
    id: 'accountability',
    title: 'Accountability: how honest effort is checked',
    summary: 'Presence checks, evidence, reviews, trust, and what cannot be proven.',
    topics: [
      {
        id: 'limits',
        title: 'What can and cannot be proven',
        also: 'cheat fake verify real cheating honesty',
        body:
          note(
            'No website can prove that someone is working, or what they are working on. holdyour.space does not record your screen, camera, keyboard or which sites you visit, and does not pretend to. It makes honest effort visible and makes faking it cost real attention.',
          ) +
          ul([
            'A timer alone proves nothing, so by default rewards depend on presence checks.',
            'A presence check proves someone, or something, answered at that moment, not that work happened between checks.',
            'Evidence can be invented, so teammates can review it.',
            'A determined person can still cheat, for instance by answering checks while doing something else. Use rooms with people who know the work when it matters.',
          ]),
      },
      {
        id: 'checks',
        title: 'Presence checks',
        also: 'check in are you there still focusing verification notification idle',
        body:
          p(
            `Sessions of ${CHECK_MIN_MINUTES} minutes or more get about one check per ${CHECK_EVERY_MINUTES} minutes, each at a secret random moment never in the first third of its stretch. You have ${CHECK_WINDOW_MS / 60_000} minutes to press <b>I’m here</b>. A chime and, if allowed, a notification call you back. Finishing while a check is open counts as answering it. Answering when no check is open does nothing.`,
          ) +
          table(
            ['Session length', 'Checks'],
            [10, 25, 50, 90, 180].map((m) => [`${m} min`, checks(m)]),
          ) +
          p(
            'In browsers that support it (such as Chrome and Edge on computers), you may allow <b>automatic answers while your computer is in use</b>. The browser only says whether the computer is active and unlocked. It is off until you turn it on.',
          ),
      },
      {
        id: 'rules',
        title: 'Room accountability rules',
        also: 'verification mode strict trust everyone evidence',
        body:
          table(
            ['Rule', 'What it does'],
            Object.values(VERIFICATIONS).map((v) => [esc(v.name), esc(v.about)]),
          ) +
          table(
            [
              'Checks answered',
              'Trust everyone',
              'Presence checks',
              'Checks and evidence (no evidence)',
              'Checks and evidence (with)',
            ],
            [
              [2, 2],
              [1, 2],
              [0, 2],
              [0, 0],
            ].map(([a, n]) => [
              n ? `${a} of ${n}` : 'Too short to check',
              percent(payShare('open', n!, a!, false)),
              percent(payShare('checked', n!, a!, false)),
              percent(payShare('evidence', n!, a!, false)),
              percent(payShare('evidence', n!, a!, true)),
            ]),
          ) +
          p(
            `Evidence means a note of at least ${PROOF_NOTE_MIN} characters, or an https link. The public world uses presence checks. Sessions under ${CHECK_MIN_MINUTES} minutes cannot be checked, so they earn half; chopping work into tiny timers gains nothing.`,
          ),
      },
      {
        id: 'levels',
        title: 'Verification levels and flags',
        also: 'verified partly self reported marathon unusual pattern',
        body:
          table(
            ['Level', 'Meaning'],
            [
              ['Presence verified', 'Every check was answered. Verified minutes equal focused minutes.'],
              ['Partly verified', 'Some were answered. Verified minutes follow that share.'],
              ['Self-reported', 'None answered, or the session was too short to check.'],
            ],
          ) +
          p('Some patterns are noted. They lower trust but do not accuse anyone:') +
          ul(Object.values(FLAG_NAMES).map(esc)),
      },
      {
        id: 'reviews',
        title: 'Reviews by teammates',
        also: 'vouch question peer review proof evidence',
        body: p(
          'In a room’s sprint reports, each finished session whose goal was shared shows its goal, level, minutes, note, link and any flags. Others can <b>Vouch</b> or <b>Question</b> it, once each, changeable, within a week. You cannot review yourself, and private goals cannot be reviewed.',
        ),
      },
      {
        id: 'trust',
        title: 'The trust score',
        also: 'score reliable steady unverified reputation formula',
        body:
          p('After three sessions in the last 30 days you get a score from 0 to 100:') +
          ul([
            '70 points × share of presence checks answered',
            '15 points × share of sessions with evidence',
            '15 points × share of reviews that vouched (counted as half when there are none)',
            'Minus up to 40 points as the share of flagged sessions rises',
          ]) +
          table(
            ['Score', 'Label'],
            [
              ['75 to 100', 'Reliable'],
              ['45 to 74', 'Steady'],
              ['0 to 44', 'Unverified'],
              ['Under 3 sessions', 'New'],
            ],
          ) +
          example(
            'a steady worker',
            p(
              'All checks answered (70), evidence on half the sessions (7.5) and no reviews yet (7.5) gives 85: Reliable.',
            ),
          ),
      },
    ],
  },
  {
    id: 'rooms',
    title: 'Rooms',
    summary: 'Public and private rooms, their kinds, maps and rules, and sprints.',
    topics: [
      {
        id: 'invite',
        title: 'Invite friends to a room',
        also: 'invite friends share link code join deep link qr how to add people',
        body: p(
          'Open <b>Rooms</b>, then <b>My rooms</b>. <b>Invite</b> copies a link that holds the invite code; anyone who opens it can join. Rooms that are listed also have <b>Copy link</b>, which opens that room directly. On Android these links open in the app.',
        ),
      },
      {
        id: 'find',
        title: 'Find a room for what you are doing',
        also: 'suggest search public private request to join studying coding nearest',
        body: p(
          'Under <b>Find rooms</b>, choose studying, coding, writing and so on, and Pip suggests the busiest matching rooms. You can search public rooms and private by-request rooms by name, then join or ask to join. Hidden rooms never appear; they need an invite link or code.',
        ),
      },
      {
        id: 'music',
        title: 'Music in rooms',
        also: 'song spotify youtube apple music soundcloud play listen admin control',
        body: p(
          'Press the music button and paste a YouTube, Spotify, Apple Music or SoundCloud link. <b>Play for me</b> is heard only by you. In a room, the owner and moderators can <b>Play for the room</b>, and may let everyone change it. Each listener presses play, and the music comes straight from that service, so tracks are not kept in step between people and some services need your own account for full songs. Playlist links work too: name one and press <b>Save</b> to keep it under <b>My playlists</b>, or start with a ready-made focus list.',
        ),
      },
      {
        id: 'castles',
        title: 'Find your castles again',
        also: 'locate my capital castle lost where is my land',
        body: p(
          'Open <b>Places</b> on the website, or press the flag button on the app map. <b>My castles</b> lists your capital in every room with the land you hold; choose one to fly there.',
        ),
      },
      {
        id: 'app',
        title: 'The Android app and notifications',
        also: 'download apk install phone notifications reminders streak sounds play store',
        body: p(
          'The Android app can be downloaded from the <b>App</b> button until it reaches the Play Store. It sends presence checks, messages, room requests, sprint starts and, at most once a day, a reminder about your streak or land. Turn reminders or all notifications off under <b>Settings</b>.',
        ),
      },
      {
        id: 'what-rooms',
        title: 'What a room is',
        also: 'group private game custom',
        body: p(
          `A room is your own game with its own map, rules, season, standings, chat, sprint board and members. You can run up to ${MAX_ROOMS_PER_OWNER} rooms. Your account, level and focus history are shared with the public world.`,
        ),
      },
      {
        id: 'visibility',
        title: 'Public and private rooms',
        also: 'visibility open invite approval listed browse search join request code link',
        body:
          table(
            ['Kind', 'Who can find and join'],
            Object.values(VISIBILITIES).map((v) => [esc(v.name), esc(v.about)]),
          ) +
          ul([
            '<b>Browse public</b> in Rooms: search by name or description, filter by kind, sort by most active, newest or largest.',
            'Invite with the 8-letter code or the invite link. The owner can make a new code at any time; the old one stops working.',
            'Banned people cannot rejoin. Archived rooms take no new members.',
          ]),
      },
      {
        id: 'kinds',
        title: 'Kinds of room',
        also: 'study hall coding sprint team classroom writing hackathon friends purpose template',
        body:
          table(
            ['Kind', 'Made for', 'Shared timer', 'Lengths (min)', 'Starting rules'],
            PURPOSE_IDS.map((id) => {
              const k = PURPOSES[id];
              return [
                esc(k.name),
                esc(k.tagline),
                esc(k.block),
                k.lengths.join(', '),
                `${k.rules.durationHours >= 48 ? `${Math.round(k.rules.durationHours / 24)} days` : `${k.rules.durationHours} hours`}, up to ${k.rules.maxPlayers}, ${k.rules.refillSeconds ? `energy every ${k.rules.refillSeconds}s` : 'energy from focus only'}`,
              ];
            }),
          ) + p('These are starting points; every rule can be changed.'),
      },
      {
        id: 'creating',
        title: 'Creating a room, step by step',
        also: 'new room make create wizard map',
        body:
          steps([
            'Open <b>Rooms → Create</b>.',
            '<b>Who it is for:</b> pick a kind.',
            '<b>The map:</b> part of the Earth (5 to 500 km radius around what your map shows), the whole Earth, or an invented land you shape with size, water, mountains, forests, dryness and a seed. The preview shows the result.',
            '<b>Name and rules:</b> name, description, who can join, accountability rule, a preset or every rule by hand.',
            'Press <b>Create room</b>. You enter it and get an invite code.',
          ]) +
          p(
            `Before anyone settles, <b>Paint the map</b> (in My rooms, while inside the room) lets you change terrain with four brush sizes, up to ${MAX_MAP_EDITS.toLocaleString('en')} hexagons.`,
          ),
      },
      {
        id: 'room-rules',
        title: 'Every room rule and preset',
        also: 'settings configure season length energy refill shield walls supply range',
        body:
          table(
            ['Rule', 'Lowest', 'Highest'],
            RULE_FIELDS.map(([, label, min, max]) => [esc(label), min, max]),
          ) +
          table(
            ['Preset', 'What it is'],
            ROOM_PRESETS.map((r) => [esc(r.name), esc(r.about)]),
          ),
      },
      {
        id: 'sprints',
        title: 'Sprints: one timer for the whole room',
        also: 'sprint board group session standup report study block lesson',
        body:
          steps([
            'In a room, open <b>Focus</b>. The board is at the top.',
            'Anyone starts it with a name and a length. A banner at the top invites others.',
            'Each person who joins writes a goal and gets a focus session for the time left (at least 5 minutes must remain).',
            'The board shows everyone’s goal and state live.',
            'At the end each person says how it went. The report shows goals, results, minutes, verification, evidence and reviews, and <b>Copy report</b> puts a text version on your clipboard for a stand-up note or class record.',
          ]) +
          p(
            'The person who started it, or the owner, can close the shared timer; people still working keep their own.',
          ) +
          example(
            'a coding sprint at work',
            p(
              'A lead creates a private Coding sprint room and adds a repeating 50 minute sprint every weekday at 10:00. At 10:00 it starts by itself. Six developers join with goals such as “fix the login bug”. At 10:50 they check in, add pull-request links, vouch for each other, and the lead pastes the report into the team channel.',
            ),
          ),
      },
    ],
  },
  {
    id: 'managing',
    title: 'Running your room',
    summary: 'Everything the owner and moderators can do after creating it.',
    topics: [
      {
        id: 'roles',
        title: 'Owner, moderator and member',
        also: 'permissions moderator role admin',
        body: table(
          ['Action', 'Owner', 'Moderator', 'Member'],
          [
            ['Edit announcement, lock chat, slow mode, blocked words', '✓', '✓', ''],
            ['Remove, ban, mute members; answer join requests', '✓', '✓ (members only)', ''],
            ['Remove and pin messages, see reports', '✓', '✓', ''],
            ['Repeating sprints, export focus records', '✓', '✓', ''],
            ['Name, description, kind, visibility, accountability, links, rules', '✓', '', ''],
            ['Moderators, hand over the room, new code, new season, archive, delete', '✓', '', ''],
            ['Chat, play, focus, join sprints, review', '✓', '✓', '✓'],
          ],
        ),
      },
      {
        id: 'manage-screen',
        title: 'The Manage room screen',
        also: 'manage settings members requests chat sprints rules history audit kick ban mute transfer archive delete',
        body:
          p('Open <b>Rooms → My rooms → Manage</b>.') +
          table(
            ['Tab', 'What you can do'],
            [
              [
                'Settings',
                'Announcement, name, description, kind, who can join, accountability, invite code and link, new code, new season (results kept, land cleared), archive or reopen, delete, download focus records.',
              ],
              [
                'Members',
                'Search members; see weekly and verified minutes and last seen; mute for 15 minutes or a day, remove, ban, unban, make or remove moderators, hand the room to someone (you become a moderator).',
              ],
              ['Requests', 'Let in or decline people waiting, with their message.'],
              [
                'Chat',
                'Lock posting to moderators, allow or forbid links, slow mode up to 10 minutes, blocked words, reported messages.',
              ],
              [
                'Sprints',
                `Up to ${MAX_SCHEDULES} repeating sprints by name, length, time and weekdays, shown in your time zone.`,
              ],
              ['Rules', 'Change any rule; the room reloads and players reconnect.'],
              ['History', 'A log of what owner and moderators did.'],
            ],
          ),
      },
      {
        id: 'export',
        title: 'Focus records export',
        also: 'csv excel spreadsheet attendance register report',
        body:
          p(
            'The CSV lists each finished session in the room from the last 90 days: name, game ID, level, start time (UTC), planned, focused and verified minutes, verification level, goal reached, goal, evidence note and link, and flags. Goals and evidence appear only where the person shared the goal; otherwise it says “(private)”. Text is protected so a spreadsheet cannot run it as a formula.',
          ) +
          note(
            'Tell your members that records can be exported, and follow your school’s or company’s privacy rules.',
          ),
      },
    ],
  },
];
