# The phone app

One app for iPhone and Android, built with React Native and Expo, in `apps/mobile`. It uses the same server, the same rules and the same types as the website.

## Status

**Built and run in the web preview:** sign-up and sign-in (with the age and terms box, the proof of work and the recovery-key screen), focus home (goal, length, tasks, today and streak), the focus timer (ring, distraction button, presence check, finish form), rooms (list, join by code, discover and join), chat (lounges, rooms, conversation screen), place search, profile, settings (notifications, data download, account deletion, legal), and report a problem.

**Written but not yet run:** the native map (relief tiles, rivers, search fly-to, Find me), push notifications, and everything that needs a real phone.

**Never run on a real iPhone, Android phone or simulator.** The web preview shows every screen except the map.

## Decisions

| Choice | Why |
|---|---|
| React Native 0.88 with the new architecture, Expo SDK 58 | The current stable line; Expo builds the native apps in the cloud, so Xcode and Android Studio are needed only for local native runs |
| Expo Router (files are screens) | Deep links, typed routes, and a layout that mirrors the screen list below |
| TypeScript, strict | Shares types with the server and website |
| `@hexhold/shared` reused as is | Rules, protocol types, validation, place search and the supply-line algorithm are written once |
| MapLibre React Native 11 | The same engine family as the website; draws the existing pre-built relief tiles |
| zustand for session state, TanStack Query for server data | Small, and gives caching, retries and refresh for free |
| Secure storage for the sign-in token | Keychain on iPhone, Keystore on Android; never plain files |
| Expo push notifications | Free; needed because a phone suspends the app and the presence check must still arrive |
| No web version of the app | The website is the web version |

## What the server gained for it

A live connection with no website origin is allowed (a phone sends none); `GET /api/meta` says which app versions still work; `PUT` and `DELETE /api/devices` register a phone for notifications, which are sent for presence checks and direct messages and never contain message text; and the development server allows the app's web preview.

## Screens

Built = in the app now. Planned = not started.

| Area | Screens |
|---|---|
| Start | Welcome, Create explorer, Sign in, Save recovery key (built); first-run tour, permissions (planned) |
| Focus | Home, timer, finish, tasks (built); session history and review, insights, calendar and streaks, daily and weekly goals, buddies, sprints and group timers (planned) |
| Map | Relief globe, search, Find me (written); territory hexagons, place card, claim and sweep, supply and lifeline, Landfall, signals, flat map and heat views (planned) |
| Rooms | List, join, discover (built); room detail, create wizard, manage (settings, members, requests, chat controls, sprints, rules, history), invite links (planned) |
| Chat | Channel list and conversation (built); direct messages, replies, reactions, pins, mentions, report, mute, block (planned) |
| People | Find players, profiles, follow, block, report, standings, banners, profile and avatar editor (planned) |
| Account | Profile, settings, notifications, data download, delete account, legal, report (built); accessibility and language options (planned) |
| System | Update required, server full with a report form, offline banner (the first is built) |

## Rules for every screen

- One-handed use: main actions in the bottom half; tabs at the bottom.
- Touch targets of at least 48 points; every control has a spoken label and role.
- Dark theme with the website's colours and type; text scales with the phone's setting; animation respects "reduce motion".
- Every list has loading, empty and error states; nothing fails silently.
- Nothing private on a lock screen; location never leaves the phone.

## Milestones

1. **Foundation (done):** project, design system, API client, sign-in, focus, rooms, chat basics, search, settings, privacy.
2. **Live game:** a live-connection client (port of the website's), territory on the map, place card, claim, energy and supply.
3. **Rooms:** create, manage, sprints and moderation.
4. **Social:** direct messages, profiles, follows, banners, push for everything that matters.
5. **Release:** accessibility pass, tablets, store assets and privacy labels, EAS builds, TestFlight and Play internal testing.

## Known risks

- **The hexagon library on Hermes:** it crashes on load there ([report](https://github.com/uber/h3-js/issues/203)). A small replacement for the missing text decoder is in place and unit-tested in Node, **but not on a phone**. Test this first.
- **Drawing thousands of hexagons natively:** unproven; the plan is to draw only the visible area as one layer.
- **Bot check on sign-up:** the server's Cloudflare Turnstile check needs a page the app can show in a web view; that page is not built, so sign-up works only where Turnstile is off. Next to build.
- **Presence checks in the background:** depend on push delivery, which phones may delay.
- **Stores:** account deletion in the app (done), reporting and blocking of user content (partly), an 18+ rating, and the name: another app called Hexhold exists on Google Play. A personal Google Play account may need 12 testers for 14 days before release.
- **Costs:** Apple's developer programme and Google's one-time fee, both paid by you; Expo's free plan covers builds with a queue.

## Running it

```bash
cd ~/Desktop/hexhold && pnpm --filter @hexhold/server dev
```

```bash
cd ~/Desktop/hexhold/apps/mobile && EXPO_PUBLIC_API_URL=http://localhost:3001 npx expo start --web
```

For a real phone, point `EXPO_PUBLIC_API_URL` at your computer's address on the same network, and use a development build (`npx expo run:ios` or `run:android`; needs Xcode or Android Studio, and **this Mac has only the command-line tools, not Xcode**, so use Expo's cloud builds with `npx eas build`). Expo Go cannot run the map. To enable notifications, run `npx eas init` once and keep the project id it adds to `app.json`.

If the preview shows old code, restart it with `npx expo start --web --clear`.

Tests: `pnpm --filter @hexhold/mobile test` and `pnpm --filter @hexhold/mobile check`.
