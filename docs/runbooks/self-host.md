# Running the product on our own machine

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

**This is the decided next home, not today's.** Production runs on Vercel and Neon, read 2026-12-26
(`docs/architecture/infrastructure.md`, "Where production runs today"). Nothing on this page has run on a Mac, and
no customer data is there. Until that page says the switch happened, use it to prepare and to practise. For
today's releases use `docs/runbooks/release-rollback.md`, for today's restore
`docs/runbooks/database-backup-restore.md`, "Today, on Neon".

After the switch the product runs in a Linux virtual machine on the Mac Studio, or in the same form on a rented
server. **Setting it up, from a new Mac to the first day, is `docs/MAC_STUDIO_SETUP.md`**, which also lists every
program, port, company and setting. This page is what comes after: updates, backups, going back, moving
to a server, and the limits. Decision: `docs/decisions/2026-12-25-zero-infrastructure-cost.md`.

Every command is `bash infrastructure/self-host/live.sh <word>`, typed on the Mac; typed alone it lists them.
**You** means the founder.

## What Vercel does today, and what does it here

| Need                        | Here                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who and where a visitor is  | Cloudflare says it; the gateway deletes everything a visitor claims and writes the headers the app reads. Region refusal, prices by country and rate limits work unchanged. `check` tries to forge them |
| Scheduled jobs              | the scheduler. After an outage it makes up one missed run of each job, up to 26 hours back. The internet gets 404 on `/api/cron`                                                                        |
| Durable work                | the workflow library's local store on a volume. The app queues unfinished runs again when it starts. The internet gets 404 on its queue address, which has no password outside Vercel                   |
| Files                       | R2, as now, with the same settings                                                                                                                                                                      |
| Bot check                   | gone. Vercel's only works on Vercel. Rate limits stay. Leave Cloudflare's Bot Fight Mode off: it can block Stripe, the CLI and the apps, and the free plan cannot make exceptions                       |
| Stripe, Clerk, GitHub calls | same address, so nothing changes at those companies                                                                                                                                                     |
| Email                       | Resend over the internet, unchanged                                                                                                                                                                     |
| Uploads                     | large files go straight to R2. Through the app a request may be 10 MB; Vercel allowed 4.5. Cloudflare's own limit is 100 MB                                                                             |
| Long answers                | stream through. Cloudflare cuts a connection that is silent for 125 seconds; the app sends a sign of life every 2                                                                                       |
| Artifact preview address    | stays a separate address. Move it first: `docs/runbooks/artifact-sandbox-cloudflare.md`, free                                                                                                           |

## Living with it

| When                                        | What                                                                                                                                                                                                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new version                               | `live.sh update <commit>`. Visitors wait up to a minute; answers being written at that moment stop. If the new version is not well, the old one returns by itself                                                                                                                              |
| It says the database is not ready           | `live.sh migrate <commit>`: a backup, the list, your yes, then the migrations. They are never taken back, so the old version must still run on the new database, as today                                                                                                                      |
| A setting or key of the app changes         | `live.sh setting <NAME>`: it asks for the value and starts the app again with it. If the app is not well then, the value before returns by itself. One whose name begins with `NEXT_PUBLIC_` is built in, so `live.sh update` with the same commit follows. `live.sh settings` lists the names |
| Each night, 02:35 UTC                       | a backup is restored on the machine to prove it, encrypted, sent to R2 and read back. Seven days and four weeks are kept                                                                                                                                                                       |
| Once a month                                | `live.sh test-backup` opens the newest one with your key. `live.sh status` shows the last backup's age                                                                                                                                                                                         |
| The backup alarm rings                      | `live.sh check`. A backup less than half as big as an earlier one stops the clearing of old copies until you say `live.sh accept-small-backup`: `docs/runbooks/database-backup-restore.md`                                                                                                     |
| The disk or the memory is too small         | `live.sh enlarge 200` gives the virtual machine a disk of 200 GB; the product is away for about five minutes. After switching on `AGI_SCANNER` in `~/.agi-live/live.env`, `live.sh enlarge` gives it the memory the scanner needs, then `prepare` and `update`                                 |
| Something is wrong                          | `live.sh status`, then `live.sh logs web`. Also `gateway`, `scheduler`, `relay`, `scanner`, `postgres`, `redis`, `tunnel`, `backup`, `watch`                                                                                                                                                   |
| The machine is lost, or the data is damaged | `docs/runbooks/database-backup-restore.md`, "On the Mac Studio". The product stays shut until everybody who deleted their account since the copy is deleted again and what was paid since is applied                                                                                           |
| You must look into the database             | `live.sh open-database`: it asks why, writes it down and only reads. `live.sh access-log` shows who did what                                                                                                                                                                                   |

## Going back to Vercel

Works at any time while the Vercel project and the Neon project exist.

1. While the product still runs here, prepare the version to deploy: the running one, with policy pages that name Vercel and
   Neon again (`docs/compliance/policy-versions.json`). A production build on Vercel stops while they describe our own
   server (`apps/web/scripts/check-hosting-disclosure.mjs`).
2. **You**, in the AGI Server account: `live.sh move-back`. The product and its scheduled jobs stop, and its data goes to
   Neon under a new name. If Neon refuses it, for example because a second copy does not fit its plan, the product here opens
   again by itself. Claude reads what you paste.
3. **You:** in Vercel, Production, set `AGI_DATABASE_URL` to the address with that name. Vercel's other settings are those of
   moving day, so change there too what you changed here since. **Resume Project** if it is paused,
   and deploy the version of step 1: `docs/architecture/release-architecture.md`, section 12.
4. **You:** in Cloudflare delete the routes of the tunnel, and put the DNS records back as written down.
5. **You:** Vercel, **Cron Jobs**, enable them again.
6. The same day, change the other pages that name our home: the first table of
   `docs/architecture/infrastructure.md`, the table in `docs/runbooks/break-glass-production-access.md`, and the period of
   the `health-probe` heartbeat (`docs/runbooks/incident-response.md`, "Setup (founder)").

If the machine is dead, there is nothing to run `move-back` on. Put the newest backup on another Mac or on a rented server
(below) first: `docs/runbooks/database-backup-restore.md`, "On the Mac Studio". Then `move-back` there, if you still want Vercel.
If there is no other machine, put the backup into Neon from any computer with Docker: the same page, "When the Mac is gone and
there is no other machine".

**Never just move the address back to Vercel.** It still reads the Neon database of moving day: people would see weeks-old chats
and balances, and those who deleted their account since would be back.

## Moving to a rented server

The way out if the Mac at home stops being enough: always on, no password after a power cut, customers' data out of a
private home. Same containers, same script, Ubuntu 24.04 on **Arm**.

| Server                    | Memory | A month, read 2026-12-25          | Disk encrypted by the provider |
| ------------------------- | ------ | --------------------------------- | ------------------------------ |
| Hetzner CAX11             | 4 GB   | €6.49 without VAT, IPv4 included  | not stated on the page         |
| Hetzner CAX21             | 8 GB   | €10.99 without VAT, IPv4 included | not stated on the page         |
| netcup VPS 500 ARM G12.5  | 4 GB   | €8.26 without VAT, 12 month term  | not stated on the page         |
| netcup VPS 1000 ARM G12.5 | 8 GB   | €14.50 without VAT, 12 month term | not stated on the page         |
| Oracle Cloud Always Free  | 12 GB  | $0, two Arm cores, 200 GB         | yes, always, AES-256           |

For comparison: the Mac $0 and its electricity; Vercel Pro $20 a seat, and Neon awake all day about $19 (a quarter of a compute
unit for 730 hours at $0.106) plus $0.35 a GB. Hetzner's page said "currently unavailable" for every plan that day; look in their
console. Oracle may take back a free machine whose processor, network and memory all stay under 20% for a week, often has no room
for new ones, and offers less than it once did: good for a trial, not to depend on.

**4 GB carries it, 8 GB is what to rent.** Measured on 2026-12-25 with a production build of the app on x64 Linux: the app 336 MB
at rest and 676 MB while serving 300 page requests, 20 at a time; the gateway 45 MB; the relay 107 MB. Not measured: long chats, file
work, an update, and the nightly restore of a grown database, which is what the other 4 GB are for. The malware scanner needs 4 GB
more. `share_memory` in `infrastructure/self-host/host.sh` divides what is there.

1. **You:** rent it with your SSH key on it, and nothing else.
2. In `~/.agi-live/live.env` set `AGI_HOME=server` and `AGI_SSH=root@<its address>`. Make a second tunnel in Cloudflare.
3. `prepare`, with nothing for the settings file, then `fetch-settings`: they come out of the newest backup. Then
   `update <commit>`. It stops with "the database is empty".
4. The day itself. **You** delete the names in the old tunnel, so nobody writes any more. Then with `AGI_HOME=mac` run `quiet`, `backup` and
   `stop`: quiet ends visitors and scheduled jobs, so nothing is written after that backup. With `AGI_HOME=server` run `recover`,
   `migrate <commit>`, `update <commit>` and `start-jobs`, and **you** add the names to the new tunnel.
5. **You:** in the new tunnel add a route: subdomain `ssh`, service SSH, `localhost:22`; then Zero Trust, Access, Applications, a
   self-hosted one for that name that lets in only your email. Install `cloudflared-arm64.pkg` from
   <https://github.com/cloudflare/cloudflared/releases>, not from Homebrew, then `live.sh lock` proves the new way in
   works and closes the last open port.

## What is weaker than today

- **One machine, at home.** No second one takes over. A power cut, a home internet fault, an update or a restart stops everything,
  and after a power cut it stays down until somebody types the password.
- **A sudden power cut can lose more than the last second.** The virtual machine's disk confirms a write before it is on permanent
  storage, so the newest payments and messages can be missing or the database can be damaged. The battery that shuts the Mac
  down in time is what prevents it. After any hard power cut: `live.sh check-data`, as described below.
- **Up to a day of data** can be lost; Neon can go back 6 hours to the second. Backups are once a night.
- **No bot check**, and Cloudflare's free firewall instead of Vercel's.
- **The passwords of the product lie on the machine's disk**, readable by its administrator only. If the provider does
  not encrypt the disk, its staff could read them and the database. An encrypted disk we open ourselves would wait for a
  password after each restart, so it is not set up. Backups are encrypted before they leave, with a key the machine does not have.
- **Logs** are kept on the machine, 100 MB for each part, and are gone with it.
- **Work queue:** the workflow library calls its local store a development tool. It keeps its files, and we queue
  unfinished work again, but it has no second machine and nobody else runs it at size.
- **You are the operator.** `status` and the monitors tell you; nobody at a company does.

## What check-data says

It reads every table and every ordinary index, and makes the search indexes anew, because nothing can read those for damage. The
product keeps running, a little slower.

- **Every table is whole:** nothing to do.
- **The look did not finish:** nothing is known. Run it again.
- **The database is damaged**, and a line above begins with `heap table`: rows are lost. Restore an earlier backup:
  `docs/runbooks/database-backup-restore.md`, "On the Mac Studio".
- **The database is damaged**, and every line above speaks only of a `btree index`: do not restore, because that would lose up to a
  day of payments and messages. Only the index is wrong. `live.sh open-database write`, then
  `REINDEX INDEX CONCURRENTLY "name";` for each one named, then `check-data` again. If that stops with an error, ask Claude before you do anything else.

## How the machine is protected

SSH by key only, then only through Cloudflare's login. A firewall that lets nothing in. Containers without privileges,
memory limits for each, a database and cache without internet, and no path from the app, the relay, the scanner or the tunnel to
private networks or the provider's metadata address. Each group that talks has its own network, so the relay, which strangers reach,
finds neither the app nor the cache, and its database login opens one table. Secrets in `/etc/agi-host`, one file for each reader, never in a command line or a log.
Images are pinned by checksum. The tunnel's password only lets a machine serve this tunnel; if it leaks, make a new one
in Cloudflare.

## What was proven

On Linux on 2026-12-25: with the real programs, a database with all 486 migrations moved and came back identical (315 tables,
rights, rules and default rights included), and the app's login reached it over a checked encrypted connection and was refused with
another certificate. A production build of the app ran behind the real gateway as the public address: device sign-in links named it, an
unserved country and Crimea were refused, forged headers changed nothing, scheduled jobs answered 404 from outside and ran from
inside. Rate limits were counted in Redis. The relay accepted a phone's connection through the gateway. An unfinished workflow was queued
again after a restart. A request during a restart of the app waited and was answered. With stand-ins for Docker and macOS, also
under bash 3.2: going live, going back by itself, refusing missing migrations, keeping secrets out of output and command lines, the
schedule, and backups that keep, compare and expire.

On the Mac Studio on 2026-12-29, in a virtual machine made by the real scripts, with 1.1 GB of made-up data, a PostgreSQL 17 of its
own in place of Neon and an S3 store of its own in place of R2:

| Step                                                   | Result                                                                                       | Time             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ---------------- |
| `prepare`, first and again while the product runs      | the running programs stayed up                                                               | again: 25 s      |
| the build of a version                                 | the app and the relay for Arm                                                                | 4 min            |
| `move-data`                                            | 315 tables, 3,011,533 rows, 486 migrations: the same                                         | 45 s             |
| `migrate`                                              | the backup reached the store first, then 25 migrations, the longest 4.2 s                    | 5.9 s for all    |
| `update`                                               | live and well                                                                                | 20 s once built  |
| `backup`, `test-backup`, `list-backups`                | 121.5 MB, restored and the same                                                              | 45 s, 29 s       |
| `update` to a version that ends at once                | the one before ran again                                                                     | 37 s             |
| `recover`, `migrate`, `update`                         | an account deleted after that backup was deleted again before the product opened             | 32 s, 39 s, 25 s |
| the machine cut off in the middle of writing           | all 153 rows that the database had confirmed were there, and everything started by itself    | 23 s             |
| `move-back`                                            | 334 tables, 3,040,805 rows: the same. When the other side was down, the product opened again | 41 s             |
| `start-jobs`, `quiet`, `start`, `enlarge`, `uninstall` | as described                                                                                 | `enlarge` 39 s   |

It found and repaired: a copy called different because its source sorts in English, a relay that never became well, settings taken
back before the first good start, a crashing version that blocked the next one, and a control script left empty by a power cut within
half a minute of an update. The cut was of the virtual machine, not of the Mac's electricity: SELF-HOST-DISK-SYNC-BEST-EFFORT-01.

What only the Mac or a server can prove is listed in `docs/MAC_STUDIO_SETUP.md`, "First run on the Mac must confirm".

## Sources, read 2026-12-25

- Prices: <https://www.hetzner.com/cloud/cost-optimized>, <https://www.netcup.com/en/server/arm-server>,
  <https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm>,
  <https://vercel.com/pricing>, <https://neon.com/pricing>, <https://developers.cloudflare.com/r2/pricing/>,
  <https://www.cloudflare.com/plans/zero-trust-services/>
- Oracle's disks: <https://docs.oracle.com/en-us/iaas/Content/Block/Concepts/blockvolumeencryption.htm>
- Tunnel (updated 2026-06-23): <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/>;
  an address that has a DNS record already: <https://developers.cloudflare.com/cloudflare-one/troubleshooting/tunnel/>;
  SSH: <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/use-cases/ssh/ssh-cloudflared-authentication/>
- 125 seconds and 100 MB: <https://developers.cloudflare.com/fundamentals/reference/connection-limits/>,
  <https://developers.cloudflare.com/workers/platform/limits/>
- Visitor headers: <https://developers.cloudflare.com/fundamentals/reference/http-headers/>,
  <https://developers.cloudflare.com/rules/transform/managed-transforms/reference/>
- Bucket locks: <https://developers.cloudflare.com/r2/buckets/bucket-locks/>
- Vercel's switch for scheduled jobs (updated 2026-12-11): <https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs>
- FileVault at startup: <https://support.apple.com/guide/security/sec4c6dc1b6e/web>; over SSH on macOS 26 (2026-01-28):
  <https://support.apple.com/guide/security/sec8447f5049/web>
- The workflow library's own limits: the page on the local world in the installed `workflow` 4.8.19
