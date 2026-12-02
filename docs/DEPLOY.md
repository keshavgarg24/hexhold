# Deploying holdyour.space: AWS plus Cloudflare Free, with no payment method at Cloudflare

Address: **https://holdyour.space** (a new domain bought at Hostinger).

```
 browser ──> Cloudflare Free ──────────────────────────> AWS EC2 t4g.small (Mumbai)
             DNS, HTTPS, bot and attack rules,           ├ proxy (Caddy): the only open port, 443
             Turnstile, free cache for the map           ├ app  (one Node.js process, also serves the map)
                                                         ├ postgres
                                                         └ backups ──> disk and S3
```

- **Cloudflare Free needs no card.** This design avoids what does need one: Zero Trust (Tunnel) and R2.
- **The server accepts only Cloudflare.** The firewall lets only Cloudflare's addresses reach port 443, and the proxy drops any request without the secret header Cloudflare adds. SSH is open only to your own address.
- **The server serves the map itself;** Cloudflare caches it at its edge after the first request, so most downloads never reach AWS.
- **Run exactly one app process.** The game world lives in its memory. No autoscaling.

## Backend first: the shortest path

The server image also serves the website, so deploying the backend deploys the web app too. The phone app only needs the address. In order:

1. Buy `holdyour.space`, add it to Cloudflare (Free plan), and point the domain's nameservers at Cloudflare (steps 1 and 2).
2. Make the Cloudflare API token (step 3) and the AWS access key (step 5), then run `aws configure` with region `ap-south-1`.
3. `./deploy/init-env.sh`, then fill `DOMAIN=holdyour.space`, `CF_API_TOKEN`, `OPERATOR_NAME`, `CONTACT_EMAIL` in `deploy/production.env`.
4. `ALERT_EMAIL=you@example.com ./deploy/aws-setup.sh` creates everything in AWS from the terminal: one `t4g.small` Ubuntu server in Mumbai with a fixed address, a 20 GB encrypted disk, a firewall that lets in only Cloudflare on 443 and you on SSH, a backup bucket, and a budget alert. You select nothing in the AWS console.
5. `node deploy/cloudflare-setup.mjs` sets DNS, the origin certificate, Turnstile and the security rules.
6. `./deploy/ship.sh` builds and starts the server. Check `https://holdyour.space/ready`.
7. Phone app: it already points at `https://holdyour.space`. For a local server use `EXPO_PUBLIC_API_URL`.

The detailed steps follow.

## What it costs

Estimates for Mumbai, before tax. Check the AWS price pages; the disk price especially is approximate.

| Monthly item | About |
|---|---|
| EC2 `t4g.small` (2 vCPU, 2 GB) | $8.20 |
| Public IPv4 address (AWS charges $0.005/hour) | $3.65 |
| 20 GB gp3 disk | $1.80 |
| S3 backups, data transfer inside 100 GB a month | under $0.50 |
| Cloudflare Free: DNS, HTTPS, firewall, cache, Turnstile, Email Routing | $0 |
| Domain `holdyour.space` | about $1 the first year, then about $36 a year (about $3 a month) |
| **Total** | **about $14 a month**, plus the domain renewal in year two |

- **Your credits:** about $120 lasts roughly eight months at this rate. Watch **Billing → Credits** and check **both** dates: the credits' expiry and the end of the Free plan. Whichever comes first ends things.
- **When the Free plan ends**, AWS [closes the account](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html) unless you move to the Paid plan, which needs a card. **Your database and backups in that account go with it.** Pull backups to your own computer regularly (see OPERATIONS.md), and decide before then: pay, or move the app to another host.
- **Traffic** is the one cost that can grow: live updates are about 4 KB a second per constantly playing person. Past AWS's free 100 GB a month, outbound data costs about $0.09 per GB.
- **Not used, to save money:** NAT gateways, load balancers, CloudWatch, snapshots, and any second server.

## Before you start, on your computer

You need: Docker Desktop (running), Node 22, pnpm, the AWS CLI, and the **built map** (`apps/web/public/world`, about 630 MB). The map is not in Git, so **deploy from this computer**; a fresh clone would have to rebuild it with `pnpm world` (hours, about 3 GB of downloads).

```bash
cd ~/Desktop/hexhold
```

```bash
nvm use && pnpm install
```

## Step 1. Buy the domain (Hostinger)

1. Search `holdyour.space` and add it to the cart. Remove any add-ons (hosting, email, site builder). Check the renewal price shown at checkout.
2. After buying, open **Domains → holdyour.space**. If DNSSEC is switched on, switch it off before changing nameservers, or the site will not resolve.
3. If the name is taken, choose another and use it everywhere `holdyour.space` appears below.

## Step 2. Cloudflare account (Free plan)

1. Sign up at cloudflare.com with your email. **Do not** add a payment method, and do not turn on Zero Trust, R2, Workers paid plans or anything that asks for one. Turn on two-factor sign-in (Profile → Authentication).
2. **Add a domain** → `holdyour.space` → choose the **Free** plan → continue past any record scan. Cloudflare shows two nameservers, such as `ada.ns.cloudflare.com`.
3. At Hostinger: **Domains → holdyour.space → DNS / Nameservers → Change nameservers**, paste both, and save.
4. Wait for Cloudflare to show the site as **Active** (minutes to a few hours; it also emails you).

## Step 3. Cloudflare API token

My Profile → **API Tokens → Create Token → Create Custom Token**. Under Permissions add:

| Scope | Permission |
|---|---|
| Zone | Zone: Read |
| Zone | DNS: Edit |
| Zone | Zone Settings: Edit |
| Zone | SSL and Certificates: Edit |
| Zone | Zone WAF: Edit |
| Zone | Transform Rules: Edit |
| Zone | Single Redirect: Edit |
| Zone | Cache Rules: Edit |
| Zone | Bot Management: Edit |
| Account | Turnstile: Edit |
| Account | Account Rulesets: Edit |
| Account | Account Filter Lists: Edit |

Zone resources: include, specific zone, `holdyour.space`. Account resources: include your account. Create the token and copy it once. If a permission is named a little differently, pick the closest. The script reports any step that lacks one.

## Step 4. A contact email (free, optional but recommended)

Cloudflare → `holdyour.space` → **Email → Email Routing → Get started**. Make `contact@holdyour.space`, forward it to your own inbox, and click the verification email Cloudflare sends. Accept the records it offers to add. Use this address as `CONTACT_EMAIL` below.

## Step 5. AWS access

1. Sign in to the AWS console as the account owner. Turn on **two-factor sign-in** for it, and never make access keys for that owner.
2. **Billing → Credits**: note the expiry date. **Billing → Free Tier** (or Account plan): note when the Free plan ends.
3. **IAM → Users → Create user** `hexhold-deploy` → attach policy `AdministratorAccess` (the setup creates a role) → create it → **Security credentials → Create access key → Command Line Interface**. Copy both values.
4. In the terminal, enter them yourself, with region `ap-south-1` (Mumbai) and output `json`:

```bash
aws configure
```

```bash
aws sts get-caller-identity
```

The second command should show your `hexhold-deploy` user. When everything works you can delete the access key.

## Step 6. Settings file

```bash
./deploy/init-env.sh
```

This makes your secrets. Then open `deploy/production.env` and fill in:

- `DOMAIN=holdyour.space`
- `CF_API_TOKEN=` your token from step 3
- `OPERATOR_NAME=` your name, shown on the privacy and terms pages
- `CONTACT_EMAIL=contact@holdyour.space`

Copy the whole file into a password manager. Without it you cannot rebuild the server.

## Step 7. Create the AWS server

```bash
ALERT_EMAIL=you@example.com ./deploy/aws-setup.sh
```

It shows which AWS account it will use and asks you to type `yes`; **spending starts here**. It makes the SSH key (`~/.ssh/hexhold.pem`, copy it somewhere safe), the server with a fixed address, firewall, backup bucket and a budget alert, opens port 443 to Cloudflare only, and writes the server's address into `production.env`. Click the confirmation link AWS emails for the alert. It takes a few minutes. If your home internet address changes, run it again: it updates the SSH rule.

## Step 8. Set up Cloudflare

```bash
node deploy/cloudflare-setup.mjs
```

It points `holdyour.space` and `www` at the server through Cloudflare, makes the free origin certificate, creates the Turnstile bot check, turns on HTTPS, blocks AI scrapers, and adds the secret header, firewall, rate limit and cache rules. It is safe to run again, and it keeps rules you made yourself. If it says the domain is not active yet, wait and repeat. If a step says FAILED, fix what it says (usually a missing token permission) and run it again.

## Step 9. Release

```bash
./deploy/ship.sh
```

It builds the app, copies it, the certificate and the map (about 630 MB the first time) to the server, starts everything, checks it is healthy, and rolls back by itself if it is not. Later code-only releases: `./deploy/ship.sh --app-only`. If you ever rebuild the map, raise `WORLD_VERSION` in `packages/shared/src/terrain.ts` first.

## Step 10. Check it

- https://holdyour.space loads over HTTPS; `/guide`, `/privacy` (with your name) and `/terms` open; `www.holdyour.space` goes to the main address.
- Search finds "Taj Mahal". Create an explorer (the Turnstile check appears), claim land, reload.
- Open it on a real phone, including **Find me**, and in a second browser to see live moves and chat.
- Help → Report a problem works; `./deploy/ops.sh inbox` shows it.
- `https://holdyour.space/metrics` and `/api/ops/inbox` are blocked.
- In a terminal, `curl -m 8 https://SERVER_ADDRESS` (the address in `production.env`) gets no answer.
- Add a free uptime monitor on `/ready` (for example UptimeRobot's free plan, which needs no card).
- Take a backup and practise a restore (OPERATIONS.md).

## Step 11. Phone app builds (after the server is live)

The app talks to `https://holdyour.space`. You need a free Expo account; a build on Expo's cloud needs no card on the free plan (it queues). Apple's developer programme ($99 a year) and Google Play's one-time fee ($25) are only needed to put it in the stores, not to build it.

```bash
cd ~/Desktop/hexhold/apps/mobile && npx eas-cli login
```

```bash
npx eas-cli init
```

`init` adds a project id to `app.json`; commit it, since notifications need it. Then:

```bash
npx eas-cli build --profile preview --platform android
```

That makes an installable Android file for your own testing. For iPhone, `--platform ios` needs the Apple programme. **None of this has run yet.** Test the h3 shim, the map and notifications first on a real phone (MOBILE.md, known risks).

## Building the map (only if you lose it)

Sources go in `tools/worldgen/.cache` (not in Git): `ne/`, `dem6/`, `climate/`, `landcover/lc100_2019.tif` ([Copernicus LC100](https://zenodo.org/records/3939050)), `geonames/allCountries.zip` ([GeoNames](https://download.geonames.org/export/dump/)), and finer elevation:

```bash
pnpm --filter @hexhold/worldgen fetch:dem
```

```bash
pnpm world
```

## Try the production containers on your computer

```bash
cp deploy/local.env.example deploy/local.env
```

```bash
docker compose --env-file deploy/local.env -f deploy/compose.yml -f deploy/compose.local.yml up -d --build --wait
```

Open http://localhost:3080. To try the proxy as well, make a throwaway certificate in `deploy/certs` and add `COMPOSE_PROFILES=edge` (the proxy then listens on https://localhost:8443). Stop it with the same command ending in `down -v`.

## Running it

On the server: `ssh -i ~/.ssh/hexhold.pem ubuntu@ADDRESS`, then `cd /opt/hexhold` and `alias hx='docker compose --env-file .env -f compose.yml'`.

| Task | Command |
|---|---|
| Status | `hx ps` |
| Logs | `hx logs -f --tail 100 app` |
| Back up now | `hx run --rm -e BACKUP_ONCE=1 backup` |
| Roll back | set `APP_VERSION` in `.env` to `PREVIOUS_VERSION`, then `hx up -d --wait` |

Reports, moderation, restores and policy decisions are in [OPERATIONS.md](OPERATIONS.md).

## Measured capacity

On an Apple M1 laptop with 8 GB (also running the database and the program simulating players), every simulated player moving about every 3 seconds, far busier than real people:

| Players at once | 95% of moves confirmed within | Server CPU (100 = one core) | Peak memory | Notes |
|---|---|---|---|---|
| 1,000 | 7 ms | 29 | 222 MB | every move confirmed |
| 3,000 | 0.3 to 0.6 s | 40–47 | 353 MB | every move confirmed |
| 4,500 | 2.3 s | 66 (peak 131) | 445 MB | too slow: 63,304 of 65,353 moves confirmed |

A `t4g.small` has slower, burstable cores and has **not** been measured, so the limit is `MAX_CONNECTIONS=2000`; past it, newcomers see the "server is full" form. Run `pnpm load` against a throwaway database on a server of your size before trusting any number.

## Security summary

No open port except 443 to Cloudflare and SSH to you; the proxy also demands Cloudflare's secret header; encrypted disk and S3; containers read-only and without extra privileges; the database on an internal network; strict content security policy, input validation, per-address and per-person limits, proof of work plus Turnstile, server-decided moves, load shedding. Remaining risks: one machine and one process (no failover), your own AWS and Cloudflare accounts, and no system can be guaranteed attack-proof.

## What has been tried

On this computer: the app, database, backup and proxy containers; a full-server refusal with a saved report; account deletion; a backup restore; connections through the proxy with and without the secret. `ship.sh` and the firewall script were rehearsed with stand-ins. `cloudflare-setup.mjs` is tested only against a stand-in for Cloudflare's API, and its calls follow Cloudflare's documentation. **Nothing has run against real AWS or Cloudflare.**
