# Running holdyour.space

## Who handles reports

**You, the operator, named in `OPERATOR_NAME`.** Room owners and moderators handle their own rooms; everything else is yours. Nothing emails you when a report arrives, so **look at the inbox at least once a day**:

```bash
./deploy/ops.sh inbox
```

It shows open reports (with email addresses), reported chat messages and reported players. Then:

| Command | Does |
|---|---|
| `./deploy/ops.sh close 3` | marks report 3 dealt with |
| `./deploy/ops.sh remove 51` | erases chat message 51 |
| `./deploy/ops.sh suspend HX-AAAA-BBBB reason` | signs a player out and keeps them out |
| `./deploy/ops.sh restore HX-AAAA-BBBB` | lets them back |
| `./deploy/ops.sh delete HX-AAAA-BBBB --yes` | erases the account and the rooms it runs |

These commands work only from inside the server; the public address answers "not found".

Direct messages cannot be removed with these commands. Suspend the sender; if a message itself must go, delete the account.

### How fast

The terms promise: acknowledge within **24 hours**, decide within **7 days**. Replies are emails you send yourself.

| Report | Do |
|---|---|
| Sexual content involving a child | Remove and suspend at once. Do not copy or forward the content. Report it to police or India's cybercrime portal (cybercrime.gov.in). |
| Intimate or morphed images shared without consent | Remove at once. India's 2026 IT Rules amendment gives **2 hours** for such complaints. |
| An order from a court or government | Act within the time it states; the 2026 amendment gives as little as **3 hours**. |
| Threats or risk to someone's safety | Remove, suspend, and contact police if someone is in danger. |
| Someone under 18 | Delete the account. |
| Harassment, spam, impersonation | Remove and warn, or suspend. |
| A privacy request | Verify they own the account (ask for the game ID; never for the recovery key by email), then act within 7 days. |

One person cannot watch around the clock. If the site grows, you need a second person and an alert, or you should limit public chat.

## Policy decisions made for you, to confirm

These are product choices, **not legal advice**. Have a lawyer check them before a public or commercial launch.

- **Minimum age 18.** India's DPDP Act treats under-18s as children and requires verifiable parental consent; sources put the start of those duties around May 2027 ([Rule 10](https://dpdprules.org/rules/10)). holdyour.space cannot verify a parent, so it does not offer accounts to children. The number is `MIN_AGE` in `packages/shared/src/legal.ts`; change the privacy notice and terms with it.
- **Schools.** Do not invite school pupils. Offering this to schools would need, at least: verifiable parental consent, a written agreement with each school, no public chat, direct messages or public profiles for pupils, no behaviour tracking beyond what an exemption allows, a way for the school to see and delete data, and legal advice for each country (COPPA under 13 in the US; GDPR in Europe). None of that is built. The "Classroom" room type is for adult classes.
- **IT Rules.** A site with user content may count as an intermediary in India, with duties such as publishing a named grievance officer. Set `OPERATOR_NAME` and an email you read.
- **Changing the terms or privacy notice:** edit the two pages and `TERMS_VERSION`. Existing players are not asked to agree again; that is not built.

## Name

Checked on 29 November 2026:
- The US trademark register showed one result for "hexhold": a pending application for **HEXHOLD ADHESIVE** (class 26, lingerie tape). No US filing for games or software was found.
- The name **is already used** by other products, including [a strategy game on Google Play](https://play.google.com/store/apps/details?id=com.hexhold.game) and, per web search, a Steam game and a territory game at hexhold.app. Unregistered use can still give rights.
- India's and the EU's registers were **not** searched.

The risk is highest if you publish in app stores or charge money. Before that, search [IP India](https://tmrsearch.ipindia.gov.in/) and [EUIPO](https://www.tmdn.org/tmview/), and ask a trademark lawyer, or choose a name nobody uses.

## Backups and restoring

A backup is written daily, kept 14 days on the server and 30 days in S3.

**Practise on your computer** with the local stack (see DEPLOY.md), from the `deploy` folder:

```bash
docker compose --env-file local.env -f compose.yml -f compose.local.yml run --rm -e BACKUP_ONCE=1 backup
```

```bash
COMPOSE="docker compose --env-file local.env -f compose.yml -f compose.local.yml" ./restore.sh backups/FILE.dump
```

**On the server**, in `/opt/hexhold`:

```bash
./restore.sh backups/FILE.dump
```

It checks the file, saves the current database first, replaces it, and starts the app. It prints recently deleted accounts: **delete again** (`ops.sh delete`) any erased after the backup was made, as the privacy notice promises. Logs are kept only up to about 50 MB, so restore the newest good backup.

**Keep a copy outside AWS.** If the AWS account closes, its backups go with it. Once a week, from your computer:

```bash
rsync -az -e "ssh -i ~/.ssh/hexhold.pem" ubuntu@ADDRESS:/opt/hexhold/backups/ ~/hexhold-backups/
```

If the server is lost: run `aws-setup.sh` for a new one, run `cloudflare-setup.mjs` (the address changes) and `ship.sh`, copy the newest dump from your copy or the S3 bucket into `/opt/hexhold/backups/`, then restore. Practised so far only on a local computer, not with an S3 copy.
