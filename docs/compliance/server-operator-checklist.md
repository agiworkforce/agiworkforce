# What the operator of our own server must have

Status: Current
Owner: Founder
Last updated: 2026-12-26

From the day the product runs on the Mac Studio (D-2026-12-25-02 in
`docs/decisions/2026-12-25-zero-infrastructure-cost.md`), the company itself keeps customers' data.
That day has not come: on 2026-12-26 production still runs on Vercel and Neon, and nothing here has
been checked on the Mac. This page lists what the founder must have in place, and what is missing. It
is not legal advice, and no lawyer has read it.

## Before the first customer's data moves

These six come first. The public pages are false without the first three.

1. **Where the Mac stands: answered.** Every page says the database is in the United States, and the
   founder confirmed that on 2026-12-25. If the Mac ever moves to another country, stop first: the
   pages, the transfer clauses and the notice for India all change.
2. **Add the rule that deletes old backups** (row 9 below).
3. **Move the artifact preview to Cloudflare** (`docs/runbooks/artifact-sandbox-cloudflare.md`). The
   subprocessor page says Cloudflare serves it.
4. **Answer the notice question** (next section).
5. **Decide what happens when you cannot be reached** (row 3).
6. **Set up the alarm** (row 17).

## Do we have to tell customers first?

**What our own text says.** Section 05 of the DPA (`apps/web/app/dpa/page.tsx`): "AGI publishes an
addition or a replacement on /subprocessors at least 30 days before the new sub-processor receives
Customer Personal Data, and records it on /changelog". A customer may object "within 30 days of
publication". The text does not say whether a company already on the list that gets a wider role counts
as an addition. The European clauses in section 06 (Clause 9, option 2) say the
customer must be told _in advance_, so that they can object before the change. Section 18 of the
terms: a material change takes effect 30 days after it is posted at the earliest.

**What the move is.** No new company gets customers' data. Upstash and Fly.io leave. Cloudflare was on
the list and now does more: it carries all traffic and keeps the backups. The DPA's list of safeguards
gets weaker in places: one machine, no data centre, up to a day of data lost.

**The answer, taking the stricter reading.** Give 30 days' notice to anyone the DPA covers, that is,
every customer who uses Cloud as a business. That is the period section 05 itself names. Posted on
2026-12-26, the earliest honest day is **2027-01-25**; each later day of posting moves it by one day. January 1 is honest in one case: the founder looks at the accounts and finds no
business among them, or every business there agrees in writing. People who use AGI for themselves are
not covered by the DPA; for them the new pages apply when they are posted, unless the founder treats
the change to the terms as material, and then the same 30 days run.

**The notice**, to post on the site that is live today. Replace the date if it is posted later:

> **We are moving AGI to our own server.** From 25 January 2027 the AGI app and its database will run
> on a server that we operate ourselves in the United States. Today they run at Vercel and Neon.
>
> What changes for your data: Upstash and Fly.io will no longer receive any. Neon will get no new data,
> and we will delete the copy it holds once the new server has proved itself. Cloudflare, which already
> stores your files, will also carry all traffic and store our encrypted backups. No other company is
> added.
>
> What you should know before you decide: it is one server, not in a commercial data centre. If it
> fails, AGI is unavailable until we repair it, and up to one day of data can be lost. We give no uptime
> figure.
>
> If your organisation uses AGI and you object, write to contact@agiworkforce.com before 25 January 2027. If we cannot offer a reasonable alternative, you can end your subscription and get back what you
> paid for the unused time. You can export your data at any time in Settings.

## The checklist

"Exists" means it is in the setup and the setup checks it. "Partly" means there is an instruction and
nobody checks it. "Missing" means nobody has made it.

| #   | What                                        | State   | What there is, and what to do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Encrypted disk                              | Exists  | `live.sh prepare` refuses to go on without FileVault, and `live.sh check` looks again                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2   | No door from the internet                   | Exists  | the server opens the tunnel outwards; nothing listens outside it                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 3   | Who holds the password                      | Partly  | only the founder, by instruction. Write down that it is so. Missing: a second person, or a sealed envelope, for the day the founder is ill or travelling. Until then nobody can start the server or answer a breach on that day                                                                                                                                                                                                                                                                                      |
| 4   | Nobody else uses the Mac                    | Partly  | two accounts, both the founder's, by instruction: a daily one, where agents work and which never holds customers' data, and AGI Server, which holds only the product (`docs/MAC_STUDIO_SETUP.md`, section 1, step 4). No agent signs in to AGI Server or gets its password. Screen locked at once. No guest account, no family account, no repair with the disk unlocked                                                                                                                                             |
| 5   | A log of who opened the data                | Partly  | `live.sh open-database` is the only allowed way in: it asks for the reason, writes it down and opens read-only, and the database's log keeps every statement. `live.sh access-log` shows every command given to the machine, and a copy leaves it each night inside the encrypted backup. Still by hand: sign-ins to macOS itself, which `last` shows. Whoever has the password could change the log on the Mac, not the copy of the nights before. The public pages say this access is not in the log customers see |
| 6   | Reading a customer's workspace              | Partly  | the product asks for a grant that a second operator approves. With one person nobody can approve, so the founder must not open the database directly instead, except to repair it or where the privacy policy allows it                                                                                                                                                                                                                                                                                              |
| 7   | Security updates                            | Partly  | the Linux inside updates itself. macOS is updated by hand once a month                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 8   | A backup that leaves the building           | Exists  | every night, encrypted, tried out before it is sent. Files in R2 are not in it, and nothing else copies them until the `AGI_STORAGE_BACKUP_*` settings are filled in                                                                                                                                                                                                                                                                                                                                                 |
| 9   | Old backups are deleted                     | Partly  | the script deletes what is too old and tries again every night until the bucket's lock lets it, tested in `infrastructure/self-host/recovery.test.mjs`. `live.sh check` says when a copy is older than 35 days, and when clearing waits for you because a backup came out much too small. Left for you: the rule in the bucket as the net below it, step 5 of `docs/MAC_STUDIO_SETUP.md`, R2, `agi-backups`, Object Lifecycle Rules, `backups/`, 30 days                                                             |
| 10  | The backup opens with your key              | Partly  | `live.sh test-backup`, once a month. Write down the date and the result                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 11  | Copies left behind by the move              | Partly  | on the server: the database a move replaces is dropped at once, because Neon still has it; the one a restore replaces is dropped after seven days by the nightly job. Left for you: delete Neon's copy within 30 days, and Upstash, Fly.io and the settings at Vercel too. Then take Neon off `/subprocessors`                                                                                                                                                                                                       |
| 12  | Deleted people stay deleted after a restore | Exists  | a list of deleted accounts and workspaces, as keyed hashes, is kept in R2 outside the database and written every ten minutes. A line goes 60 days after the deletion, once no stored copy is older than it. After a restore the product stays shut until everybody on it is deleted again: `docs/runbooks/database-backup-restore.md`, "On the Mac Studio", with tests. Single chats come back, as the privacy page says                                                                                             |
| 13  | What to do when data gets out               | Partly  | `docs/runbooks/personal-data-breach.md`: 72 hours, now with the Mac's own logs and the cases stolen Mac, used password, leaked or lost backup key. It has never been practised                                                                                                                                                                                                                                                                                                                                       |
| 14  | A record of what we do with personal data   | Partly  | a draft exists: [`records-of-processing.md`](records-of-processing.md). It names, for each purpose, whose data, which kinds, who receives it, how long and how it is protected. No lawyer has read it. Left for you: read it, and answer its open points. European law asks for such a record (GDPR Article 30), and so may a customer                                                                                                                                                                               |
| 15  | Contracts with those who receive data       | Unknown | the repository does not show an accepted data processing contract for Cloudflare, Clerk, Stripe, Resend, Sentry, E2B, Expo or the model providers. Look in each account and note the date in the private inventory. [`vendor-register.md`](vendor-register.md) lists them all, with the terms the repository has recorded                                                                                                                                                                                            |
| 16  | The place itself                            | Missing | who can enter the room, what happens in a fire or a burglary, whether an insurer knows a business server stands there. Do not write the address anywhere public                                                                                                                                                                                                                                                                                                                                                      |
| 17  | An alarm from outside                       | Partly  | the product signs in to an outside monitor every ten minutes, and each good backup does too. Left for you: open the account, step 10 of `docs/MAC_STUDIO_SETUP.md`. It receives no customer data                                                                                                                                                                                                                                                                                                                     |
| 18  | An official asks for data at the door       | Missing | `/legal/government-requests` says what we require: legal process in writing, and a warrant for content. Nobody hands over the Mac or a password without reading the paper first. Call a lawyer                                                                                                                                                                                                                                                                                                                       |
| 19  | Selling, repairing or replacing the Mac     | Partly  | `live.sh uninstall` removes the product, its database and its secrets; then Erase All Content and Settings in System Settings, General, Transfer or Reset. With FileVault on, that throws away the key of the disk. Write down the date. A Mac that no longer starts goes to a disposal company that gives a certificate, never to a repair shop with the password                                                                                                                                                   |

## Who left, who stayed, who is new

| Who                                                                   | From the day of the move                                                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Upstash, Fly.io                                                       | gone                                                                                                         |
| Neon                                                                  | gets nothing new; holds the copy from the day of the move until it is deleted                                |
| Vercel                                                                | no longer runs the app; its AI gateway can still carry a chat, and it keeps its old logs on its own schedule |
| Cloudflare                                                            | more than before: all traffic, files, backups, the artifact address, and models it runs                      |
| Clerk, Stripe, E2B, Resend, Sentry, Expo, Google, the model providers | unchanged                                                                                                    |
| The company itself                                                    | new: it operates the server with the app, the database, the request limits and the logs                      |
| The alarm service                                                     | new, but gets only "I am running", so it is not a subprocessor                                               |

If the product goes back to Vercel and Neon, `/subprocessors`, `/privacy`, `/privacy/india`, `/dpa`,
`/security`, `/trust`, `/sla`, `/data-use` and `/terms` must change on the same day.

## How others say it

Read on 2026-12-25. We took the idea, never the words.

| Company                                                                                       | Date of the page | What it does                                                                                                                |
| --------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [37signals, privacy](https://37signals.com/policies/privacy), runs its own hardware           | 2026-12-19       | names the country, says plainly which data is not encrypted in its database, and gives days for deleted content and backups |
| [Fastmail, security](https://www.fastmail.com/features/security/)                             | none shown       | names the regions, and encryption in transit and at rest                                                                    |
| [Proton, privacy](https://proton.me/legal/privacy)                                            | 2026-12-21       | names the company that operates the service and lists the few outside processors                                            |
| [Anthropic, DPA](https://www.anthropic.com/legal/data-processing-addendum)                    | 2025-02-24       | gives notice before a new subprocessor gets access, 15 days to object, breach notice within 48 hours                        |
| [OpenAI, DPA](https://openai.com/policies/data-processing-addendum/)                          | 2026-01-01       | tells customers of a change and gives 30 days to object                                                                     |
| [European standard clauses, Clause 9](https://eur-lex.europa.eu/eli/dec_impl/2021/914/oj/eng) | 2021             | a changed list of subprocessors must be announced in advance                                                                |

None of the companies above runs on one machine. No page we found describes that case, so our wording
about it is our own.
