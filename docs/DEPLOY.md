# Deploying Hexhold to AWS with Cloudflare

Target address: **https://hexhold.keshavgarg.com**, map files from **https://hexhold-map.keshavgarg.com**.

```
            ┌──────────────── Cloudflare (free) ─────────────────┐
 browser ──>│ DNS, TLS, DDoS protection, WAF, bot rules          │
    │       │   hexhold.keshavgarg.com ──── Tunnel ──────────────┼──> AWS EC2 t4g.small (ARM)
    │       │   hexhold-map.keshavgarg.com ──> R2 (map files)    │      ├ tunnel (cloudflared)
    │       │ Turnstile (bot check)                              │      ├ app  (one Node.js process)
    └──────>└────────────────────────────────────────────────────┘      ├ postgres
                                                                        ├ backup ──> disk
                                                                        └ offsite ──> AWS S3
```

- **AWS** runs only what must be a server: the game, the database and backups.
- **Cloudflare** does the heavy, free work: the map downloads never touch AWS, and the server opens **no web ports**; it dials out to Cloudflare through a tunnel. Its only inbound rule is SSH from your own address.
- **Run exactly one app process.** The game world lives in its memory; a second copy on the same database refuses to start. No autoscaling or serverless.

## Where the map data goes

| Data | Size | Where it lives |
|---|---|---|
| Downloaded sources (land cover 1.7 GB, GeoNames 0.4 GB, elevation, climate, coastlines) | about 3 GB | **Only your computer**, in `tools/worldgen/.cache`. Never uploaded. |
| Built map for browsers (relief pictures, overview, detail, place names, search) | about 630 MB in about 19,600 files | **Cloudflare R2**. Players download only the small pieces they look at. |
| Built map for the game rules (overview, detail, `index.json`, `regions.json`) | about 450 MB of the above | **The EC2 disk** (`/opt/hexhold/world`), read on demand. |
| App code | a Docker image | Built on your computer, copied to the server over SSH. No registry needed. |

Without `MAP_DOMAIN`, the server serves the map itself. That works, but every map download then uses your server and AWS bandwidth.

## What it costs

Prices checked in late November 2026; confirm them on the provider's pages. Taxes extra.

| Item | December 2026 | From January 2027 (Mumbai) |
|---|---|---|
| EC2 `t4g.small` (2 vCPU, 2 GB) | free (t4g trial, 750 hours a month, [ends 31 December 2026](https://aws.amazon.com/ec2/faqs/)) | about $8.20 |
| Public IPv4 address | about $3.65 | about $3.65 |
| EBS disk, 30 GB gp3 (check your region) | about $2–3 | about $2–3 |
| S3 backups | cents | cents |
| Cloudflare DNS, TLS, CDN, Tunnel, Turnstile, basic WAF; R2 within 10 GB and 10 million reads a month | $0 | $0 |
| **Total, before extra data transfer** | **about $6** | **about $14–15** |

**With $120 of AWS credits** that is roughly December plus seven or eight months, if the credits have not expired first. Check the expiry date in Billing → Credits.

**Free plan warning.** An AWS account on the new *Free plan* [closes by itself after six months or when its credits run out](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html). Switch it to the **Paid plan** before going live; unused credits [carry over](https://aws.amazon.com/free/free-tier-faqs/). You cannot switch back. Whether the Free plan allows `t4g.small` was not confirmed.

**Data transfer is the one cost that can grow.** Map files do not count (they come from R2), but live game updates leave AWS even through the tunnel. In the load test one constantly playing person used about 4 KB a second. As a rough estimate, 1,000 people each actively playing 30 minutes a day send about 200 GB a month, roughly 100 GB over the free amount (about $9 at $0.09/GB; check your region's rate). People focusing send very little.

**From 2027, consider Lightsail instead.** Its Linux bundle with 2 GB memory, 2 vCPUs, 60 GB disk, a public IPv4 address and **3 TB of transfer included** is listed at $12/month ([AWS Lightsail bundles](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-bundles.html)), less than EC2 after the trial and with a far larger allowance. To use it: create an Ubuntu 24.04 instance in Lightsail, open only SSH in its firewall, run the commands from the `UserData` section of `deploy/aws/stack.yml` once, set `PLATFORM=linux/amd64` in `production.env`, leave `BACKUP_BUCKET` empty (the S3 copy relies on an EC2 role) and use Lightsail's automatic snapshots, then `ship.sh`. This path has not been tried.

Nothing is billed per player or per map view while R2 stays in its free allowance; beyond 10 million reads a month it is $0.36 per million, and Cloudflare's cache keeps most reads from reaching R2. AWS includes 100 GB of outbound traffic a month free; beyond that it charges per GB. Set a **billing alarm** (AWS Billing → Budgets, for example $20).

Sources: [AWS Graviton free trial](https://aws.amazon.com/ec2/graviton/), [t4g.small prices](https://cloud-credits.org/prices/ec2/t4g-small), [AWS IPv4 charge](https://aws.amazon.com/blogs/aws/new-aws-public-ipv4-address-charge-public-ip-insights), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Turnstile plans](https://developers.cloudflare.com/turnstile/plans).

## Deploy

You make two sets of credentials by hand. Scripts do the rest. Run every command from the project folder.

**Needed on your computer:** Docker Desktop running (`docker info` works), Node 22 (`nvm use`), the AWS CLI, and the built map (`apps/web/public/world/index.json`).

### 1. AWS credentials (once)
1. Billing → make sure the account is on the **Paid plan**, and note when your credits expire.
2. Turn on two-factor sign-in for the root user. Do not make access keys for it.
3. IAM → Users → create `hexhold-deploy`, attach `AdministratorAccess` (the stack creates an IAM role), then create an access key for CLI use.
4. Run `aws configure`: paste the key, region `ap-south-1`.

### 2. Cloudflare account and token (once)
1. Add `keshavgarg.com` as a site on the **Free plan**. Do **not** change nameservers yet.
2. Open **R2** once and turn it on (Cloudflare asks for a payment method even though the free allowance covers this app).
3. My Profile → API Tokens → Create Token → *Custom token*:
   - **Zone** (only keshavgarg.com): Zone *Read*; DNS *Edit*; Zone Settings *Edit*; Zone WAF *Edit*; Cache Rules *Edit*; Bot Management *Edit*.
   - **Account**: Cloudflare Tunnel *Edit*; Turnstile *Edit*; Workers R2 Storage *Edit*; Account Rulesets *Edit*; Account Filter Lists *Edit*.

### 3. Settings

```bash
./deploy/init-env.sh
```

Then open `deploy/production.env` and fill in `CF_API_TOKEN` and `OPERATOR_NAME` (shown on the privacy and terms pages); `CONTACT_EMAIL` is optional. Keep a copy of the file in a password manager.

### 4. AWS server

```bash
ALERT_EMAIL=you@example.com ./deploy/aws-setup.sh
```

It shows which AWS account it will use and asks before creating anything. It makes the SSH key, server, firewall, backup bucket and a billing alert, and writes their addresses into `production.env`.

### 5. Cloudflare, first run: copy your DNS

```bash
node deploy/cloudflare-setup.mjs
```

While the domain is still on Vercel's nameservers this only adds the records in `deploy/dns-records.json` (your portfolio on Vercel and your Hostinger email), none of them proxied, then compares answers and prints your two Cloudflare nameservers.

### 6. Move the nameservers (the one risky step)
1. In **Vercel** → Domains → keshavgarg.com, compare **every** DNS record with Cloudflare → DNS. `dns-records.json` holds only what could be seen from outside; a wildcard record hides other names. Add anything missing. Use the A record value Vercel shows for your domain.
2. Check that every mail record (2 MX, SPF, DMARC, 3 DKIM) is there with the proxy **off** (grey cloud).
3. At **Hostinger** → Domains → keshavgarg.com → DNS / Nameservers, replace `ns1.vercel-dns.com` and `ns2.vercel-dns.com` with the two Cloudflare names.
4. When Cloudflare says **Active**, open your portfolio, and send and receive a test email.

To undo, put the two Vercel nameservers back at Hostinger.

### 7. Cloudflare, second run: everything else

```bash
node deploy/cloudflare-setup.mjs
```

It creates the tunnel and its address, the Turnstile check, the R2 bucket with its access rule and `hexhold-map` address, sets HTTPS settings, blocks AI scrapers, adds the firewall rule, the rate limit and the cache rule, and writes the new keys into `production.env`. It never deletes records, and keeps rules you made yourself. If a step fails it says which; add the missing permission and run it again.

If `hexhold.keshavgarg.com` already has its own record, delete it in Cloudflare first.

The upload keys it saves come from your API token. To limit what a leaked file could do, create a separate R2 token (*Object Read & Write*, this bucket only) and put its two keys in `production.env`.

### 8. Release

```bash
./deploy/ship.sh
```

Later code-only releases use `./deploy/ship.sh --app-only`. The database starts empty: tables are created on first start. A release backs up before updating, waits for health checks and rolls back if the new version is unhealthy. The first map upload (about 630 MB) takes a while.

If you rebuild the map later, raise `WORLD_VERSION` in `packages/shared/src/terrain.ts` first, so browsers fetch the new files instead of week-old cached ones.

### 9. Check it
- https://hexhold.keshavgarg.com loads; `/guide`, `/privacy` (with your name) and `/terms` open.
- Search finds "Taj Mahal", and map files come from `hexhold-map.keshavgarg.com`.
- Create an explorer (Turnstile appears), claim land, reload. Try a real phone, including **Find me**.
- Two browsers see each other's moves and chat.
- Help → Report a problem sends, and `./deploy/ops.sh inbox` shows it.
- `/metrics` and `/api/ops/inbox` are blocked or "not found"; ports 80, 443 and 3001 on the server's own address do not answer.
- Do a restore practice (see `docs/OPERATIONS.md`) and add an uptime monitor on `/ready`.

## Building the map (on your computer)
Sources go in `tools/worldgen/.cache` (not in Git): `ne/` (Natural Earth 10 m GeoJSON), `dem6/` and `climate/` as before, `landcover/lc100_2019.tif` ([Copernicus LC100, Zenodo record 3939050](https://zenodo.org/records/3939050)), `geonames/allCountries.zip` ([GeoNames](https://download.geonames.org/export/dump/)), and the finer elevation tiles:

```bash
pnpm --filter @hexhold/worldgen fetch:dem
```

```bash
pnpm world
```

This takes over an hour on an 8-core laptop and needs several GB of free memory and disk.

## Try the production containers on your computer

```bash
cp deploy/local.env.example deploy/local.env
```

```bash
docker compose --env-file deploy/local.env -f deploy/compose.yml -f deploy/compose.local.yml up -d --build --wait
```

Open http://localhost:3080. Stop it with the same command ending in `down` (add `-v` to erase its database).

## Running it

On the server: `ssh -i ~/.ssh/hexhold.pem ubuntu@SERVER`, then `cd /opt/hexhold` and `alias hx='docker compose --env-file .env -f compose.yml'`.

| Task | Command |
|---|---|
| Status | `hx ps` |
| Logs | `hx logs -f --tail 100 app` |
| Back up now | `hx run --rm -e BACKUP_ONCE=1 backup` |
| Metrics | `set -a; . ./.env; set +a; hx exec app wget -qO- --header "Authorization: Bearer $METRICS_TOKEN" http://127.0.0.1:3001/metrics` |
| Roll back | set `APP_VERSION` in `.env` to `PREVIOUS_VERSION`, then `hx up -d --wait` |

Reports, moderation, restores and policy decisions are in [OPERATIONS.md](OPERATIONS.md).

**Monitoring:** add a free uptime monitor on `https://hexhold.keshavgarg.com/ready`. Watch `hexhold_event_loop_delay_ms` (60+ busy, 220+ overloaded), memory, and `hexhold_connections_refused_total`.

**Schools and offices** share one internet address: raise `MAX_CONNECTIONS_PER_IP`, `ACCOUNTS_PER_IP_PER_HOUR` and `API_REQUESTS_PER_IP_PER_MINUTE` in `production.env`, and loosen the Cloudflare rate rule if needed.

## Measured capacity

On an Apple M1 laptop with 8 GB (also running the database and the program simulating the players, and swapping heavily during the largest runs), on the 1.4 billion hexagon map, with every simulated player moving about every 3 seconds, far busier than real people:

| Players at once | Moves per second | 95% of moves confirmed within | Server CPU, typical (100 = one core) | Peak server memory | Notes |
|---|---|---|---|---|---|
| 1,000 | 322 | 7 ms | 29 | 222 MB | every move confirmed |
| 3,000 | 969 | 0.3 to 0.6 s (two runs) | 40–47 | 353 MB | every move confirmed |
| 4,500 | 1,452 | 2.3 s | 66 (peaks 131) | 445 MB | too slow: 63,304 of 65,353 moves confirmed, one database save timed out and was retried |

All players stayed connected in these 45-second runs. At 4,500 the server logged one error (the retried save above); the other missing confirmations were not traced. The delays at 3,000 and above are partly from every player joining within about a minute. A `t4g.small` has slower, burstable cores and has **not** been measured, so the default limit is `MAX_CONNECTIONS=2000`; above it newcomers are asked to retry. Before relying on any number, run `pnpm load` on a server of your size against an empty throwaway database.

Outgoing traffic was about 4 MB/s with 1,000 constantly moving players. Kept up nonstop for a month that would be about 10 TB, far beyond EC2's free 100 GB. See the note on data transfer under costs, set the billing alarm, and watch transfer in the first weeks.

## Growing

When one `t4g.small` is not enough, change `InstanceType` to `c7g.medium` or `c7g.large` and run the stack command again, then `ship.sh --app-only`. A faster core helps most; the game uses mainly one. `t4g` machines in standard credit mode slow down after long sustained load; if CPU credits run out during busy hours, move to a `c7g`.

## Security summary

Server: no inbound web ports; SSH only from your IP with keys; automatic security updates; IMDSv2 required; encrypted disk and S3; containers read-only where possible, without extra privileges; database on an internal network with no internet route. App: strict content security policy, input validation, per-address (IPv6 by /64) and per-person limits, proof of work plus Turnstile, the server decides every move and reward, load shedding. Remaining risks: one machine and one process (no failover), your own AWS and Cloudflare accounts (turn on two-factor sign-in for both), and no system can be guaranteed attack-proof.

## What has been tried

On this computer: the production image and the app, PostgreSQL and backup containers; a full-server refusal with a saved report; account deletion; and a backup restore. `ship.sh` has been rehearsed with stand-ins for the server, AWS and Docker. `cloudflare-setup.mjs` is tested only against a stand-in for Cloudflare's API. **Nothing has run against real AWS or Cloudflare.**

