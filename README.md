# Hexhold

Focus on real work, earn supplies, and spend them expanding across the real Earth: about 1.4 billion
land hexagons, each roughly 350 m across. Play in the shared public world or in public and private
rooms for study halls, coding sprints, teams, classrooms, writing circles, hackathons and friends.
Accountability tools (random presence checks, evidence, teammate review and trust scores) make honest
effort visible. The full user guide is at `/guide`.

## Run it

Needs Node 22.12 or newer (`nvm use` reads `.nvmrc`) and pnpm 12.

```bash
nvm use
pnpm install
pnpm dev
```

Open http://localhost:5173. No database setup is needed: development uses an embedded PostgreSQL
(PGlite) stored in `apps/server/.data`. Delete that folder to start again from nothing.

## Check it

```bash
pnpm check     # type checks
pnpm test      # unit and end-to-end tests
pnpm lint      # Biome
```

Set `TEST_DATABASE_URL` to also run the end-to-end tests against a real PostgreSQL. That database is
wiped by the tests, so never point it at real data.

Load test (starts its own server):

```bash
PLAYERS=1000 SECONDS=45 DATABASE_URL=postgres://user@host:5432/loadtest pnpm load
```

## Deploy

AWS for the server, Cloudflare (free) for DNS, protection, the map files and the bot check. The full
guide, with costs and one-time setup, is in [docs/DEPLOY.md](docs/DEPLOY.md); moderation, restores and
policies are in [docs/OPERATIONS.md](docs/OPERATIONS.md). After setup, releasing is:

```bash
./deploy/ship.sh
```

To run the production containers locally, see "Try the production containers" in that guide.

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | embedded | PostgreSQL connection string. Required in production. |
| `JWT_SECRET` | dev value | At least 32 characters. Required in production. |
| `ALLOWED_ORIGINS` | same host | Sites allowed to open the live connection. |
| `CLIENT_IP_HEADER` | unset | Trusted header with the visitor's address (`cf-connecting-ip` behind Cloudflare Tunnel). |
| `TRUST_PROXY` | false | Read the client address from one trusted proxy. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | unset | Cloudflare bot check at sign-up and sign-in. |
| `WORLD_DIR` | `apps/web/public/world` | The map files the server reads. |
| `WORLD_PUBLIC_URL` | unset | Where browsers fetch the map, if not from this server. |
| `SEASON_DAYS` | 7 | Season length of the public world. |
| `NETWORK_WORKERS` | 2 | Threads for supply calculations on large territories. |
| `MAX_CONNECTIONS` | 5000 | Live connections held before newcomers are asked to wait. |
| `MAX_CONNECTIONS_PER_IP` | 60 | Live connections per address. |
| `ACCOUNTS_PER_IP_PER_HOUR` | 60 | New account limit per address. |
| `API_REQUESTS_PER_IP_PER_MINUTE` | 1200 | Data requests per address. |
| `SIGNUP_WORK_BITS` | 16 | Difficulty of the sign-up proof of work; 0 turns it off. |
| `METRICS_TOKEN` | unset | Enables `/metrics` for requests carrying this token. |
| `OPS_TOKEN` | unset | Enables the operator tools (`deploy/ops.sh`), reachable only on the server. |

## Layout

```
packages/shared   rules, Lifeline and Landfall algorithms, rooms, focus, avatars, protocol
apps/server       accounts, rooms, game state, focus, social, live connection, storage
apps/web          map, interface, avatar drawing
tools/worldgen    builds the map files from public data
```

### How the server works

- Each room is an independent engine with its own rules, map, players and subscribers. Rooms load on
  first use and unload after ten idle minutes.
- The game state lives in memory and one thread applies moves, so two players can never claim the same
  hexagon. Changes are saved to PostgreSQL every half second, in transactions.
- Clients receive only the chunks they are looking at.
- Supply is recalculated in short slices; territories of 600 cells or more go to worker threads.
- When the server falls behind, it first drops pointer updates, then refuses newcomers with a retry
  message; people already playing stay connected.
- A database lock stops a second server from writing to the same database. **One server process only:**
  running several behind a load balancer is not supported.

### The two algorithms

- **Lifeline** (`packages/shared/src/lifeline.ts`): supply flows from capitals, widest first, using a
  bucket queue over flat arrays, which is linear in territory size; terrain costs, fresh water, depots
  and sea lanes between a few ports per stretch of coast all count. Tarjan's articulation-point method
  finds the single cells whose loss would split a territory. Both are tested against brute-force
  versions on thousands of random networks.
- **Landfall** (`packages/shared/src/landfall.ts`): suggests starting places. It ranks regions cheaply,
  then scores cells by how much value they could keep supplied, nearby players and friends, and returns
  three that are far apart.

## Map data

Built files go in `apps/web/public/world` (not in Git). Sources go in `tools/worldgen/.cache`:

- `landcover/lc100_2019.tif`: Copernicus Global Land Service, Land Cover 100 m, 2019 (CC BY 4.0,
  Zenodo record 3939050).
- `geonames/allCountries.zip`: GeoNames (CC BY 4.0).
- `ne/`: Natural Earth 10 m GeoJSON (public domain).
- `dem7/`: zoom-7 Terrarium elevation tiles; fetch with `pnpm --filter @hexhold/worldgen fetch:dem`.
- `dem6/`: zoom-6 tiles, for the painted relief behind the map.
- `climate/`: Beck et al. 2018 Köppen-Geiger map (CC BY 4.0).

Then `pnpm world` (over an hour on an 8-core laptop). The data works at two grains: a coarse overview
(about 2.4 km hexagons) and detail blocks of about 16,800 game hexagons each, bundled into one pack
per area and read with range requests. Land cover is from 2019 at 100 m; heights are about 1.2 km.
Keep the credits shown in the app.

## Known limits

- One server process on one machine.
- Accounts use a game ID and recovery key. A lost key cannot be restored.
- No website can prove someone is working. Presence checks, evidence and reviews raise the cost of
  faking; they do not make it impossible.
- Account deletion and a site-wide moderation screen are not built; room moderators handle room chat.
- Changes made in the last half second can be lost if the server crashes.
