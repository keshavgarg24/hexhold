# The phone app

One app for iPhone and Android, built with React Native and Expo, in `apps/mobile`. It uses the same server, the same rules and the same types as the website.

## Status

**Built and run in the web preview (phone, tablet and wide layouts):** the animated start screen, welcome, sign-up with the proof of work and the recovery-key screen, the first-run tour, the Focus home (today, streak, tasks, start sheet), the focus timer, Rooms (mine, discover, create sheet, join with code, room page with sprints, chat and invite code), Chat (lounges, rooms, conversation with replies, reactions, report and remove, load earlier), direct messages, player profiles (follow, block, report, buddy, message), find players, focus buddies, insights, place search, settings, edit profile, new recovery key, account deletion, data download, help and legal, and report a problem.

**Proven to compile, not to run:** both native bundles (iOS and Android, Hermes bytecode) build with `expo export`. The native map, the offline world pack, push notifications and the h3 text-decoder shim have **never run on a real phone or simulator**.

**Not built yet:** the live territory game on the map (the hexagons, claiming, energy and supply), room management (members, rules, history), the Turnstile web-view page for sign-up, avatar and banner editors, standings, and the language option. The map today is a fast relief map with search and Find me.

## What gives it the same look as the website

One theme (`src/theme.ts`), one type scale (`src/ui/text.tsx`) and one kit (`src/ui/base.tsx`, `Sheet.tsx`, `Skeleton.tsx`, `Toast.tsx`, `TabBar.tsx`) are used by every screen. Pop-ups are bottom sheets (`presentSheet`, `ask`) and short messages are toasts, so there are no system alerts. Lists use `Load`, which shows a skeleton while loading, an explanation with a retry on failure, and the content when it arrives. The tab bar floats with rounded corners on phones and becomes a side rail with two-column pages at 900 points wide. Screens draw edge to edge under the status bar and the home bar and keep their content clear of both.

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

Notifications now go to two channels (presence checks, time-sensitive on iPhone and expiring after two minutes; messages), and a tap opens the timer or chat. A live connection with no website origin is allowed (a phone sends none); `GET /api/meta` says which app versions still work; `PUT` and `DELETE /api/devices` register a phone for notifications, which are sent for presence checks and direct messages and never contain message text; and the development server allows the app's web preview.

## Screens

Built = in the app now. Planned = not started.

| Area | Screens |
|---|---|
| Start | Animated start, Welcome, Create explorer, Sign in, Save recovery key, first-run tour (built) |
| Focus | Home, timer, finish, tasks, insights, buddies, sprints inside rooms (built); session history and review, calendar, goal editing (planned) |
| Map | Relief globe, search, Find me (written); territory hexagons, place card, claim and sweep, supply and lifeline, Landfall, signals, flat map and heat views (planned) |
| Rooms | List, join, discover, create, room page, sprints, invite code (built); manage members, rules, history, map painting (planned) |
| Chat | Channels, conversation, direct messages, replies, reactions, report, remove (built); pins, mentions, mute (planned) |
| People | Find players, profiles, follow, block, report, buddies, edit profile (built); standings, banners, avatar editor (planned) |
| Account | Profile, settings, colour, notifications, offline map, new recovery key, data download, delete account, legal, report (built); language option (planned) |
| System | Update required, crash page, toasts (built); server full with a report form, offline banner (planned) |

## Rules for every screen

- One-handed use: main actions in the bottom half; tabs at the bottom.
- Touch targets of at least 48 points; every control has a spoken label and role.
- Dark theme with the website's colours and type; text scales with the phone's setting; animation respects "reduce motion".
- Every list has loading, empty and error states; nothing fails silently.
- Nothing private on a lock screen; location never leaves the phone.

## Milestones

1. **Foundation and social (done):** project, design system, tablets, API client, sign-in, focus, rooms, chat, direct messages, profiles, buddies, insights, search, settings, privacy, notifications with tap routing.
2. **Live game (next):** a live-connection client (port of the website's), territory on the map, place card, claim, energy and supply.
3. **Rooms:** manage members, rules and moderation.
4. **Social:** banners, standings, avatar editor.
5. **Release:** accessibility pass, tablets, store assets and privacy labels, EAS builds, TestFlight and Play internal testing.

## Known risks

- **The hexagon library on Hermes:** it crashes on load there ([report](https://github.com/uber/h3-js/issues/203)). A small replacement for the missing text decoder is in place and unit-tested in Node, **but not on a phone**. Test this first.
- **Drawing thousands of hexagons natively:** unproven; the plan is to draw only the visible area as one layer.
- **Bot check on sign-up:** the server's Cloudflare Turnstile check needs a page the app can show in a web view; that page is not built, so sign-up works only where Turnstile is off. Next to build.
- **Presence checks in the background:** depend on push delivery, which phones may delay.
- **Stores:** account deletion in the app (done), reporting and blocking of user content (partly), an 18+ rating, and the name: another app called holdyour.space exists on Google Play. A personal Google Play account may need 12 testers for 14 days before release.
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
