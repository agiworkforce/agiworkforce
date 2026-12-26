# Local test accounts

Status: Current
Owner: Platform lead
Last updated: 2026-12-25

`pnpm dev:accounts` makes a named set of accounts on the local stack, one per
plan and one per lane, so a feature can be tried on any plan without touching
production or another person's account.

## Commands

| Command                          | What it does                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm dev:accounts seed`         | Makes every account that does not exist yet. An account that is already seeded is left as it is.  |
| `pnpm dev:accounts seed <name>`  | The same for one account.                                                                         |
| `pnpm dev:accounts reset <name>` | Puts one account back to its seed: plan, usage, credits and settings. `all` resets every account. |
| `pnpm dev:accounts list`         | Prints each account, its seed, its live state as the meters read it, and how to sign in as it.    |

The database must be running and migrated first: `knowledge-base/60-engineering/development-setup.md`, step 4.

Run them from the repository root. They read `apps/web/.env.local`, the same
file the local web server reads. Conversations, projects and files survive a
reset; only what an account has used, bought and chosen goes back.

## The accounts

`list` is the source of truth; the set is defined in
`apps/web/scripts/dev-accounts/catalog.ts` from the plan catalog, so a plan
added there gets an account.

- One per plan: `free`, `premium`, `max`, `ultra`, and `team`, which
  owns a two-seat workspace, with `team-member` holding the second seat.
- `team-premium`: the owner of a two-seat Team workspace who holds a Premium seat, which is what Team
  Premium is. `enterprise` owns a two-seat Enterprise workspace.
- `with-password` signs in with a password or a code; `with-second-factor` with a password and then an
  authenticator code. `list` prints the password and the code of the moment. Both are worked out from the
  development Clerk key, so they are in no file; the authenticator needs that factor to be on in the
  Clerk development instance.
- `suspended`: a Free account that staff suspended. A reset puts any other account back to active.
- `extra-usage`: Premium, extra usage on, the smallest top-up of usage credits as
  its cap, auto-reload off.
- `window-full-extra-usage`: Premium with the five-hour window used up and extra usage on with the
  smallest top-up, so the next message runs on extra usage.
- `free-at-cap`: Free with the short window used up. `free-week-full`: Free with the week used up and today's
  window open. `free-month-full`: Free with the month used up. The last two spend through the Free meter one
  day at a time and move those days into the past, together with the account's start, so each lands inside
  one account month. A full window empties again as days pass: reset the account on the day you use it.
- `window-nearly-full`: Premium with the five-hour window 95% used, so the next
  turns reach the limit.
- `stripe-premium`: Premium billed by a real Stripe test-mode subscription.
- `lane-chrome`, `lane-vscode`, `lane-desktop`, `lane-cli`, `lane-mobile`: the
  top individual plan, one per lane. `lane-credits` is Premium billed in Stripe
  test mode, so upgrades, top-ups and the billing portal run end to end.

Each account is a Clerk development-instance user with a `+clerk_test` address
and the matching local rows. The rows are written by the functions the product
uses itself: terms acceptance, the 18 and over eligibility decision, the Stripe
webhook's subscription and top-up handlers, credit allocation and credit
settlement. The meters read a test
account exactly as they read a real one.

Every seeded account holds an 18 and over decision, because product pages and
Cloud requests refuse an account without one. To see the age step an existing
account gets, clear the five `adult_eligibility_*` columns on its `profiles`
row in the local database and sign in again; `pnpm dev:accounts reset <name>`
puts the decision back.

## Signing in

In a Playwright spec, `signInAsDevAccount(page, '<name>')` from
`apps/web/e2e/qa-capability-harness.ts` signs in with a Clerk sign-in ticket
and returns the user id. Use one account per spec or lane, and reset it when
you are done, instead of sharing the QA account.

By hand, open `http://localhost:3000/login`, enter the account's address from
`list` (`agi-dev-<name>+clerk_test@example.com`) and the code `424242`. Clerk's
development instance accepts that fixed code for `+clerk_test` addresses and
sends no mail.

## What it refuses

The commands check the environment before they load anything that can write,
and stop when any of these is true. There is no override.

- A Postgres URL anywhere in the environment names a host other than
  `127.0.0.1`, `localhost`, `::1`, a `*.localhost` name or a `*.test` name.
- The database, once connected, answers from an address that is not loopback.
- `AGI_DATABASE_WS_PROXY` points off this machine.
- The runtime declares itself `preview` or `production`.
- The Clerk key is missing or belongs to a production instance.
- The Stripe key is missing or is a live-mode key.

`apps/web/scripts/__tests__/dev-accounts.test.ts` covers each refusal.

## Object storage

A local or preview server never writes to production object storage. The
storage port refuses to build a client, and `/api/uploads/presign` answers 503
before it hands out an upload address, whenever a remote store is not declared
for the runtime's own environment. The refusal is logged with the deployment and
the marker it found, never the endpoint or bucket.

- The runtime is production only when `AGI_DEPLOY_ENV=production`, or when
  `VERCEL_ENV=production` sits beside `VERCEL_REGION`, which Vercel documents
  as set at runtime only. A file written by `vercel pull` carries
  `VERCEL_ENV=production` but no region, so a server started from it, or from a
  copy of it, is treated as `development`. A compiled build started on a laptop
  sets `NODE_ENV=production` and is also `development`.
- `AGI_DEPLOY_ENV` is for self-hosted production only. Never set it in the
  Vercel project, because `vercel pull` would copy it to disk with the keys,
  and never set it to `production` in `apps/web/.env.local`.
- A remote store is declared with `AGI_STORAGE_ENVIRONMENT`, whose value must
  equal the runtime's environment. Unmarked, or marked `production`, it is
  refused outside production. Production keeps working unmarked. A value that
  names no environment refuses storage everywhere, production included, and
  nothing else.
- Everywhere else a refused store reads as not configured. Generated media goes
  to local disk under `next dev` and is reported unavailable in a compiled
  build, and erasure and cleanup report objects as retained. The refusal is
  logged once per process. Uploads still answer 503, so remove the keys to use
  the local-disk option below.
- A loopback endpoint (`127.0.0.1`, `localhost`, `::1`, `*.localhost`) needs no
  marker, because nothing else can share it.

Pick one of these for local uploads:

1. **No object storage.** Leave the storage variables unset. Chat attachments
   and avatars answer that storage is not configured. Under `next dev`, project
   source files are kept on local disk in `apps/web/.agi-local-media/`.
2. **A local S3-compatible server**, such as MinIO, on a loopback address. Set
   `AGI_STORAGE_ENDPOINT` to its loopback URL, `AGI_STORAGE_FORCE_PATH_STYLE=1`,
   its access key pair, and two distinct buckets in `AGI_STORAGE_BUCKET` and
   `AGI_STORAGE_PRIVATE_BUCKET`. No marker is needed.
3. **A development bucket of its own** at the storage provider, with a key that
   can reach only that bucket, and `AGI_STORAGE_ENVIRONMENT=development`.

Do not keep production storage keys in `apps/web/.env.local` at all. The guard
stops the write, but keys on disk can still leak or be copied into another
tool. A preview deployment needs its own bucket and
`AGI_STORAGE_ENVIRONMENT=preview` in the preview environment, or its uploads are
refused. The rule and its tests live in
`packages/platform/object-storage/src/environment-isolation.ts`.
