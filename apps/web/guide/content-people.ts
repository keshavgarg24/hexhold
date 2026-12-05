// Chapters about chat, people, example journeys, privacy and help.
import { COATS, EYES, FIGURES, MOUTHS } from '../../../packages/shared/src/avatar';
import {
  CHAT_EDIT_MS,
  CHAT_HIDE_AFTER_REPORTS,
  CHAT_MAX,
  CHAT_REACTIONS,
  LOUNGES,
  MAX_OPEN_CHANNELS,
} from '../../../packages/shared/src/chat';
import { SOCIALS } from '../../../packages/shared/src/profile';
import { MESSAGE_MAX, POST_MAX } from '../../../packages/shared/src/social';
import { type Chapter, esc, p, steps, table, ul } from './html';

export const PEOPLE: Chapter[] = [
  {
    id: 'chat',
    title: 'Chat',
    summary: 'Lounges, room and banner channels, direct messages and moderation.',
    topics: [
      {
        id: 'channels',
        title: 'Where you can talk',
        also: 'global channel lounge room banner direct message dm nearby',
        body:
          table(
            ['Channel', 'Who'],
            [
              ...Object.values(LOUNGES).map((l) => [esc(l.name), `Anyone signed in. ${esc(l.about)}`]),
              ['Your room', 'Members of that custom room, wherever they are playing'],
              ['Your banner', 'Members of your banner in a room'],
              [
                'Direct messages',
                `One person. Up to ${MESSAGE_MAX} characters. Each person chooses who may message them.`,
              ],
            ],
          ) +
          p(
            `Open <b>Chat</b> at the bottom left. The list shows unread counts. Up to ${MAX_OPEN_CHANNELS} conversations update live at once: the open one, your rooms and banners, then lounges. The public world has lounges instead of one room channel.`,
          ),
      },
      {
        id: 'messages',
        title: 'Sending, replying, reacting and editing',
        also: 'emoji reaction mention reply quote edit delete pin typing links',
        body: ul([
          `Messages are up to ${CHAT_MAX} characters.`,
          'Type <b>@</b> and a name to mention someone; they get a notice. In private rooms only members can be notified.',
          'Tap <b>⋯</b> under a message to react, reply, edit, remove, pin or report.',
          `Reactions: ${CHAT_REACTIONS.join(' ')}`,
          `Edit your own message within ${CHAT_EDIT_MS / 60_000} minutes; it is marked “edited”. Remove it at any time: the words are erased.`,
          'You see when others are typing, and pinned messages and the room announcement at the top.',
          'Only https links are clickable, and they open in a new tab without passing your address.',
          'The <b>Emote</b> button performs your figure on the map for people looking at your area, or your banner.',
        ]),
      },
      {
        id: 'safety',
        title: 'Spam protection and moderation',
        also: 'report block mute ban slow mode spam abuse harassment',
        body: ul([
          'Sending very fast is paused (about 8 messages at once, then one every 1.5 seconds). The same message twice within 30 seconds is refused.',
          'Lounges have a 3 second slow mode. Accounts less than a day old cannot post links in lounges.',
          `A message reported by ${CHAT_HIDE_AFTER_REPORTS} different people is hidden until a room moderator looks. In lounges, hidden messages stay hidden.`,
          'Room owners and moderators can lock chat, set slow mode, forbid links, block words, mute, remove messages and ban.',
          '<b>Block</b> someone from their profile: neither of you sees the other’s messages, and they cannot follow or message you.',
        ]),
      },
    ],
  },
  {
    id: 'people',
    title: 'People and profiles',
    summary: 'Profiles, figures, emotes, following and messages.',
    topics: [
      {
        id: 'profile',
        title: 'Your profile',
        also: 'bio about social links instagram github privacy online status',
        body:
          p(
            'Open <b>Me → Edit profile</b>. A live preview shows what others see. Add a motto, an about text, pronouns, a general home base, languages, time zone, play style, what you are looking for, social links, who may message you, and whether to show when you are online.',
          ) +
          p(
            `Links are accepted only for: ${Object.values(SOCIALS)
              .map((s) => esc(s.label))
              .join(
                ', ',
              )} and a website. holdyour.space builds the address itself from your handle. You can post short updates (up to ${POST_MAX} characters) that followers see.`,
          ),
      },
      {
        id: 'figures',
        title: 'Figures and emotes',
        also: 'avatar character customise animal emoji animation',
        body: p(
          `Build your figure from ${FIGURES.length} characters, ${COATS.length} coats, ${EYES.length} eye styles, ${MOUTHS.length} mouths and more, with hats, extras, badges and backgrounds. No two players can wear exactly the same one. Make your own emotes from your figure and give them names.`,
        ),
      },
      {
        id: 'find-people',
        title: 'Finding and following people',
        also: 'search friends follow game id',
        body: p(
          '<b>Find players</b> searches by name or game ID. From a profile you can follow, message, invite as a buddy, report or block, and fly to their capital.',
        ),
      },
    ],
  },
  {
    id: 'journeys',
    title: 'Example journeys',
    summary: 'How different groups use holdyour.space, step by step.',
    topics: [
      {
        id: 'study-hall',
        title: 'An online study hall',
        also: 'students library exam revision',
        body: steps([
          'The host creates a public-by-approval Study hall on a region around the city, with presence checks.',
          'They add repeating 25 minute blocks at 18:00, 18:30 and 19:00.',
          'Students request to join; the host approves them.',
          'Each block starts by itself; students join with a goal and answer checks.',
          'The map fills with study territory, and the host downloads the weekly record.',
        ]),
      },
      {
        id: 'team',
        title: 'A coding team at work',
        also: 'company office engineering standup developers',
        body: steps([
          'The lead creates a private Coding sprint room with “checks and evidence”.',
          'They share the invite link and make a senior developer a moderator.',
          'The team runs 50 minute sprints and adds pull request links as evidence.',
          'Teammates vouch; reports go into the stand-up note.',
          'Company networks often share one internet address; the site operator may need to raise the per-address limits.',
        ]),
      },
      {
        id: 'classroom',
        title: 'A classroom',
        also: 'teacher school lesson pupils',
        body: steps([
          'The teacher creates a private Classroom room, invented-land map, links off in chat and slow mode on.',
          'Pupils join with the code. The teacher starts each lesson block.',
          'The teacher locks chat during work and unlocks it at the end.',
          'The teacher downloads records. Check your school’s rules on children using online services before doing this.',
        ]),
      },
      {
        id: 'others',
        title: 'Writing circles, hackathons, friends and solo',
        also: 'writers hackathon weekend friends alone',
        body: ul([
          '<b>Writing circle:</b> weekly 45 minute writing sprints; share word counts in evidence notes.',
          '<b>Hackathon:</b> a 48 hour public room with 90 to 180 minute build blocks and a lively map.',
          '<b>Friends:</b> a fast two hour match on a small invented land, with checks off (“trust everyone”) if you only want to play.',
          '<b>Solo:</b> use tasks, goals, insights and one buddy; claim land around your own town as a progress map.',
        ]),
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and security',
    summary: 'What is stored, who sees it, and how the service is protected.',
    topics: [
      {
        id: 'data',
        title: 'What is stored and who sees it',
        also: 'gdpr data personal delete privacy policy',
        body:
          table(
            ['Data', 'Who sees it'],
            [
              ['Name, colour, figure, profile, posts', 'Anyone'],
              ['Your claimed land and capital', 'Anyone in that room'],
              ['Focus goals', 'Only you, unless you share one; then your room'],
              ['Evidence notes and links', 'Your room, for sessions whose goal you shared'],
              [
                'Focus history and insights',
                'Only you; owners of a room see minutes for sessions in their room and export records',
              ],
              ['Chat', 'Members of that channel'],
              [
                'Direct messages',
                'You and the other person. They are not end-to-end encrypted: whoever runs the server could read the database.',
              ],
              ['Recovery key', 'Stored only as a one-way hash'],
              ['GPS position', 'Never sent to the server'],
            ],
          ) +
          p(
            'There are no ads or third-party analytics. If the site uses Cloudflare, Cloudflare processes web traffic and the bot check. The full list of what is kept, and for how long, is in the <a href="/privacy">privacy notice</a>.',
          ),
      },
      {
        id: 'your-data',
        title: 'Downloading or deleting your data',
        also: 'delete account erase remove export gdpr dpdp privacy download my data right',
        body:
          p('Both are under <b>Help</b>, in <b>Your account</b>.') +
          ul([
            '<b>Download my data</b> saves one file with your profile, tasks, focus history, posts, messages you sent and reports you made. It holds no keys.',
            '<b>Delete my account</b> asks for your recovery key, then deletes your account, land, history and messages, and <b>every room you run</b>. Hand a room to someone else first if others use it. Your name is removed from past winners. Backup copies are gone within 30 days. It cannot be undone.',
            'Lost your key? Use <b>Report a problem</b> and choose “My data or privacy”.',
          ]),
      },
      {
        id: 'reporting',
        title: 'Reporting problems and abuse',
        also: 'report abuse harassment moderation support contact complaint appeal safety email',
        body:
          p(
            'Report a single message or player from its own menu. For anything else, open <b>Help</b>, then <b>Report a problem or abuse</b>, and leave your email so you can be answered.',
          ) +
          p(
            'Room owners and moderators look after their rooms. The person who runs the site handles reports about anything, aiming to acknowledge them within 24 hours and decide within 7 days, with safety reports first. See the <a href="/terms">terms</a>.',
          ),
      },
      {
        id: 'full',
        title: 'When the server is full',
        also: 'capacity limit busy waiting queue cannot get in connect reconnecting popup',
        body: p(
          'Each server holds a limited number of players. If yours is full, a notice says so. Keep the tab open: the page keeps trying and tells you when you are in. You can leave your email and what went wrong; it is saved with the time so the person running the site can see how often this happens and answer you.',
        ),
      },
      {
        id: 'protection',
        title: 'How the service is protected',
        also: 'security bots ddos attack ai scraper',
        body: ul([
          'The server decides every move, reward and check; the browser is never trusted.',
          'Every input is checked, with size limits. Text is always shown as text, never run as code, and a strict content security policy blocks outside scripts.',
          'Rate limits per address and per person, a proof of work and, where enabled, Cloudflare Turnstile guard sign-up and sign-in.',
          'When very busy, the server first drops other people’s pointers, then asks newcomers to wait; people already playing stay connected.',
          'No system is impossible to attack. Report problems to whoever runs the site.',
        ]),
      },
    ],
  },
  {
    id: 'help',
    title: 'Troubleshooting and glossary',
    summary: 'Fixes for common problems, and what the words mean.',
    topics: [
      {
        id: 'creator',
        title: 'Who made holdyour.space',
        also: 'creator keshav garg founder developer made built owner about contact portfolio',
        body: p(
          'holdyour.space was created by <b>Keshav Garg</b>, a software developer in New Delhi who builds audio and music technology at Beat22. See <a href="https://keshavgarg.com" target="_blank" rel="noopener">keshavgarg.com</a> or <a href="https://github.com/keshavgarg24" target="_blank" rel="noopener">github.com/keshavgarg24</a>.',
        ),
      },
      {
        id: 'techniques',
        title: 'Getting more out of a focus session',
        also: 'tips pomodoro deep work procrastination motivation productivity study technique concentrate distraction',
        body: p(
          'Name one result you can finish, not a subject. <b>Pomodoro</b> is 25 minutes of work and a short break; use it to get started. Use 50 or 90 minutes for hard problems that take time to load into your head. Put the phone face down, keep a note for stray thoughts, and end by writing the very next step so tomorrow starts easily. A short session every day beats a long one once a week, which is what the streak rewards.',
        ),
      },
      {
        id: 'ambient',
        title: 'Ambient sounds and quick jump',
        also: 'rain noise white brown sound command palette shortcut keyboard ctrl k search jump',
        body: p(
          'The music drawer has <b>Ambient sounds</b> (rain, ocean, deep noise) made on your own device, so they use no data, and a sleep timer. On a computer press <b>Ctrl K</b> (or <b>Cmd K</b>) to jump to any screen, room or action.',
        ),
      },
      {
        id: 'faq',
        title: 'Common questions',
        also: 'problem not working error blank map notification location offline reconnecting',
        body: table(
          ['Problem', 'Try this'],
          [
            [
              'The map is blank or hexagons are missing',
              'Wait a moment, zoom a little, check your connection, then reload. Very old browsers cannot unpack the map.',
            ],
            ['“Reconnecting”', 'Your connection dropped. It retries by itself.'],
            [
              'No notification at check time',
              'Allow notifications for the site, turn on “Chime and notify me”, and check your system’s do-not-disturb mode.',
            ],
            ['Find me does nothing', 'Allow location for the site, or search for your town instead.'],
            [
              '“Too many requests” in a school or office',
              'Many people share one address. The site operator can raise the limits.',
            ],
            [
              'I lost my recovery key',
              'If you are still signed in somewhere, make a new key in Help there. Otherwise the account cannot be recovered.',
            ],
            [
              'I cannot take a hexagon',
              'The card says why: not touching your land, no sea route, a shield, a capital, or not enough energy.',
            ],
            ['My land turned grey or vanished', 'It was cut off from supply. See Lifeline.'],
          ],
        ),
      },
      {
        id: 'glossary',
        title: 'Glossary',
        also: 'words terms meaning definition',
        body: table(
          ['Word', 'Meaning'],
          [
            ['Hexagon / cell', 'One piece of land, about 350 m across'],
            ['Capital', 'Your untakeable home hexagon'],
            ['Energy', 'What moves cost; refills over time in most rooms'],
            ['Supplies', 'Earned only by focusing; spent after energy'],
            ['Lifeline', 'The supply network that keeps land alive'],
            ['Depot / harbour', 'A supply booster; a harbour is one on a shore'],
            ['Weak point', 'A hexagon whose loss would cut others off'],
            ['Banner', 'A team inside a room'],
            ['Room', 'A separate game with its own map and rules'],
            ['Sprint', 'One shared timer for a room'],
            ['Presence check', 'A random “are you there?” during focus'],
            ['Trust score', 'How much of your recent focus others can rely on'],
            ['Season', 'One round of the map, ending with winners'],
          ],
        ),
      },
    ],
  },
];
