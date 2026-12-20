# Cloudflare readiness

Status: Paused at the Wave 1 size gate, waiting for an owner decision
Owner: Repository maintainers
Last updated: 2026-12-12

Long-task state for making `apps/web` (Next.js 16) able to run on Cloudflare Workers. Production
stays on Vercel throughout: every wave is additive behind a seam with the Vercel adapter as the
default, `next build` and `vercel.json` are untouched, and nothing is deployed until the owner cuts
over. The feasibility study is `docs/research/vercel-to-cloudflare-feasibility-2026-12-12.md`; it
lives on another branch (the parity-records worktree) and is not on this branch yet. This file is
temporary: move any decision that must outlive the work to `docs/decisions/` and delete it after
cutover.

## Verdict so far

The app builds for Workers under OpenNext, but the worker measured about 291 MiB uncompressed
against Cloudflare's documented 64 MiB uncompressed limit
(https://developers.cloudflare.com/workers/platform/limits/, read 2026-12-12 through a summarising
fetch; a real upload is the only full proof). Wave 1 is therefore a size gate with a hard stop.

## Waves

| Wave | Goal                                                                                                                | Status      |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ----------- |
| 0    | Fix latent defects and ignore generated output, with no Cloudflare dependency                                       | Done        |
| 1    | Reviewed OpenNext build scaffold, and the worker under 64 MiB uncompressed (go/no-go gate)                          | Gate failed |
| 2    | Platform-neutral seams for geo (fail closed on Cloudflare), client IP, deployment identity and bot mode             | Not started |
| 3    | One durable-runner seam for every durable start, stream and cancel, and classification of long `after()` tails      | Not started |
| 4    | Secret hasher seam: dual-format reader first on Vercel, new-format writer only after it has soaked                  | Not started |
| 5    | Seams for Node-only code (image decode, PDF, egress guard, script check, media staging, bundled assets)             | Not started |
| 6    | Cloudflare adapters, worker entry with cron dispatcher, and CI; selectable end to end for staging, nothing deployed | Not started |
| 7    | Node host for durable runs, image decode and legacy hash verification, then a staging soak (owner gated)            | Not started |

### Wave 0 outcome

- `.open-next/`, `.wrangler/` and `.dev.vars*` are gitignored (`.dev.vars.example` stays trackable).
- `cloudCodeTurnWorkflow` lacked `'use workflow'`, and the Workflow SDK's `start()` rejects such a
  function ("invalid workflow function"). With `AGI_DURABLE_CODE_TURNS` on, every durable Code turn
  therefore degraded to the request-scoped path as `workflow_start_failed`. The turn body moved
  to `lib/workflows/steps/execute-cloud-code-turn.ts` (the `'use step'`), the workflow file is now
  a thin function with the directive, and `scripts/check-durable-directives.mjs` fails on any
  started or exported workflow without it.
- `uploadSigningKey` now throws outside development when the object-storage secret is absent,
  instead of writing a key to the instance's disk.
- Still open in Wave 0: the path-to-regexp override decision (advisory check, then the scoped
  OpenNext pin) and the filtered CI install (`pnpm install --frozen-lockfile --filter
@agiworkforce/web...`); both need the package manager and belong to the Wave 1 dependency work.

## Go/no-go bundle gate (Wave 1)

Result on 2026-12-12: not met. The worker measured 291.3 MiB, and 124.7 MiB after minifying and
removing byte-identical Turbopack chunk copies, against the 64 MiB uncompressed limit. What remains
is unique application code for about 400 routes. The options, their documented limits and cost
sources are in docs/research/cloudflare-worker-bundle-2026-12-12.md: several Workers behind service
bindings, Cloudflare Containers running apps/web/Dockerfile, another Node host behind Cloudflare,
or a hybrid. Waves 2 to 7 wait for the owner to choose.

- `wrangler deploy --dry-run --outdir` reports under 64 MiB uncompressed, preferably under 55 MiB.
- A local Workers preview with seeded local test values returns 200 for `/`, `/terms`, `/pricing`,
  `/robots.txt` and `/api/csrf`, and the region and CSP behaviour of `proxy.ts` is exercised with
  synthetic headers.
- `/api/health` is diagnosed against a reachable local database so the earlier hang is attributed.
- If the size cannot be met, stop. Record the finding in `docs/decisions/` and `audit/`, and
  escalate: a Node or Container host for the whole app replaces the remaining waves.

## Owner-only steps

- Decide whether a Node or Container host is acceptable (new recurring cost; agents state the cost
  and the cheaper option), or whether a full-app Node host replaces Workers if the gate fails.
- Create or confirm the Cloudflare account and Workers Paid (Free allows 5 Cron Triggers and 10 ms
  CPU; the app has 44 distinct schedules).
- Create the API token and store `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub
  environment secrets for staging and production.
- Create the R2 bucket, D1 database, any Durable Object or Queue namespaces, and Cloudflare Images
  if chosen.
- Set every Worker secret and variable from the Vercel environments (Vercel Sensitive values cannot
  be read back), including `CRON_SECRET` and the Turnstile keys.
- Create the Turnstile widget; approve the interim bot-protection "off" setting or wait for the
  Turnstile provider.
- Add or confirm the zone, attach custom domains to staging first, lower DNS TTL before the swap,
  then cut DNS or routes over. Enable the visitor-location Managed Transform if headers are used.
- Create the Cloudflare Access policy and service token for staging and preview Workers.
- Update third-party webhook and OAuth callback URLs that name a Vercel host (Stripe, GitHub App,
  Slack, Clerk allowed origins, Plaid, Apple and Google IAP, Resend, the video webhook).
- Approve the SHA-256 secret hash format, the two-release timing in Wave 4, and any forced rotation
  of non-expiring SCIM tokens.
- Approve the weaker egress guarantee on Workers in a `docs/decisions/` record.
- Last, after a parallel run: cancel Vercel, remove `VERCEL_*` secrets and delete `vercel.json`.
  Legal and privacy wording that names it is Opus-only and needs a policy-archive entry.

## Cutover criteria (all must hold; any failure is no-go)

- Bundle under 64 MiB uncompressed (target 55), a real staging upload accepted, startup under 1 s
  as Cloudflare reports it.
- Region block refuses when no country resolves on Cloudflare production; sanctioned-region tests
  pass against real `request.cf` data on staging; cron dispatch is exempt by a non-spoofable route.
- Durable: the Node host runs, the world-postgres pairing is proven, and a cloud-agent turn, file
  intake, retrieval index, video flow and reaper pass on staging; the kill-switch fallback was
  exercised.
- No detached-long `after()` tail depends on `waitUntil` (30 s cap); the classification test is
  green.
- Hashing: both releases live on Vercel and no `$argon2id$` rows remain, or the Node-host verifier
  is proven and the owner accepted rotation for the rest.
- Crons: all 44 schedules dispatch on staging with the parity test green and a clean 24 h run.
- Security: egress decision recorded, bot protection is Turnstile or approved off, CSP, CORS and
  `CF-Connecting-IP` rate limits verified on staging.
- Webhooks (Stripe, GitHub, Slack, IAP, Clerk) verified against staging in test mode.
- Rollback rehearsed (`wrangler rollback` and DNS), with Vercel still serving a current build.
- Parallel run: a canary passes `scripts/verify-deployment.mjs` with error rate, latency and
  first-token time within agreed budgets for the owner's soak period.
- Cost: measured Cloudflare and Node host cost against the Vercel bill, accepted by the owner.

## Main risks

- The bundle may not shrink enough; about 254 MB is server JavaScript across roughly 403 chunks.
  Mitigation is the Wave 1 gate and the Node or Container fallback.
- The Node host that durable runs, image decode and legacy hashes need weakens the case for Workers
  (always-on component, second pipeline, extra first-token hop).
- A `path-to-regexp` 6.3.0 pin for OpenNext may reintroduce an advisory in request parsing; do not
  adopt it before the advisory check.
- Workers' egress guard is resolve-then-fetch, which leaves a DNS-rebinding gap; whether Workers
  blocks private fetch targets is unverified.
- Fail-closed geo can lock out legitimate traffic or in-process crons if the exemption or the
  `request.cf` region format is wrong.
- A new-format hash written before the dual reader is everywhere breaks Vercel (and rollback).
- `proxy.ts` runs as experimental Node middleware on OpenNext; a regression could break auth and
  the region block.
- Workflow 4.x to 5.x may become necessary (major bump, untested here).
- Detached chat turns and the 600/800 s routes have no platform timeout on Workers; `limits.cpu_ms`
  needs a measured value.
- Webhooks and OAuth callbacks that name a Vercel host break silently at cutover.
- Generated output or `.dev.vars` left in the tree could be committed (Wave 0 ignores them).

## Unknowns carried forward

What the handler's bulk is made of and whether 64 MiB is reachable; whether Cloudflare enforces the
limit on `worker.js` or the wrangler total; real startup time; why `/api/health` hung under
workerd; whether world-postgres 4.4.x pairs with `@workflow/core` 4.8.13; the Images binding's
limits; the shape of `request.cf` region data and forwarded-IP headers; runtime availability of
traced assets and `next/og` fonts; Neon subrequest cost per cron route; current Cloudflare and
Node host pricing. Wave 0 also did not run a full `next build` to confirm the split workflow
file compiles under the Workflow plugin; it follows the same shape as
`retrieval-index-workflow.ts`.
