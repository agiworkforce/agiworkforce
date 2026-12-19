# Cloudflare Worker bundle size and OpenNext build setup

Status: Dated research; measured on this branch, gate not met
Owner: Web platform maintainers
Last updated: 2026-12-12

## Finding

The web app builds for Cloudflare Workers with OpenNext and runs in local workerd, but the Worker
is still about twice the documented limit. Two Cloudflare-only build changes took the wrangler
"Total Upload" from 298,292 KiB (291.3 MiB) to 127,740 KiB (124.7 MiB). The limit is 64 MiB
uncompressed and the target was 55 MiB, so the gate is not met. What is left is application code,
not packaging: about 98 MiB of unique minified Turbopack output for roughly 400 routes plus about
15 MiB of externalised packages. Closing the rest needs seams that later waves own, or a different
host (options below).

Sources read on 2026-12-12:

- https://developers.cloudflare.com/workers/platform/limits/ : "Worker size (uncompressed) 64 MiB"
  on Free and Paid, no compressed limit, gzip shown for reference only, startup time 1 second,
  128 MB memory per isolate, `waitUntil` 30 seconds. The page says the `Total Upload` value from
  `wrangler deploy --outdir bundled/ --dry-run` is the uncompressed bundle size. It does not say
  whether source maps or modules count beyond that; `Total Upload` excludes the source map.
- https://opennext.js.org/cloudflare/get-started : config template, `nodejs_compat`,
  `global_fetch_strictly_public`, compatibility date 2024-09-23 or later, wrangler 3.99.0 or later.
  The page states no size limit and its older compressed 3/10 MiB figures are stale.
- https://opennext.js.org/cloudflare/howtos/multi-worker : the only supported split is a
  middleware Worker plus a main server Worker. It cannot use preview URLs or skew protection and
  cannot be deployed with `opennextjs-cloudflare deploy`.
- https://opennext.js.org/aws/config/full_example : `functions` splitting exists in the AWS
  adapter. The Cloudflare adapter builds a single `default` function (see the unknowns).
- https://developers.cloudflare.com/containers/platform-details/limits/ and
  https://developers.cloudflare.com/containers/pricing/ : for the container option below.

## Install

Verified: the filtered install links every workspace package that `apps/web` imports and does not
run the `llama.rn` mobile postinstall that hung for 38 minutes in the spike.

```bash
pnpm install --frozen-lockfile --filter '@agiworkforce/web...'
```

It took 14 seconds with a warm pnpm store (cold-store time not measured). `apps/mobile` is not in
the closure: `apps/mobile/node_modules` does not exist afterwards and `node_modules/.pnpm` holds no
`llama.rn`. The spike's 434 resolution errors came from `pnpm --filter ... add`, which links only
the app's own dependencies. After adding a dependency, run
`pnpm --filter @agiworkforce/web add -D --lockfile-only <pkg>` and then the command above.

## What was added

- `apps/web` devDependencies `@opennextjs/cloudflare ^1.20.20` (resolved 1.20.20, OpenNext AWS
  4.2.2) and `wrangler ^4.171.0` (resolved 4.171.0). Latest are 1.21.0 (published 2026-12-11,
  AWS 4.3.0) and 4.173.1. pnpm's `minimumReleaseAge` of 10080 minutes rejects 1.21.0 until about
  2026-12-18. 1.21.0 still depends on `@opennextjs/aws` with `path-to-regexp ^6.3.0`, so the
  scoped override below stays needed.
- `apps/web/open-next.config.ts`: default Cloudflare config plus `buildCommand`
  (`pnpm notices && next build && node cloudflare/dedupe-turbopack-chunks.mjs`).
- `apps/web/wrangler.jsonc`: `nodejs_compat`, `global_fetch_strictly_public`, `ASSETS` and
  `WORKER_SELF_REFERENCE` bindings, compatibility date 2026-12-01, `minify: true`,
  `upload_source_maps: false`, no routes, no account IDs.
- `apps/web/cloudflare/dedupe-turbopack-chunks.mjs`: the chunk deduplication described below.
- Scripts in `apps/web/package.json`: `cf:build` (`AGI_WEB_CLOUDFLARE=1 opennextjs-cloudflare
build`), `cf:dry-run` (`wrangler deploy --dry-run --outdir .wrangler/dry-run --metafile`),
  `cf:preview`, `cf:analyze`. `build`, `vercel.json` and `next.config.ts` are unchanged, so the
  Vercel build output is unchanged. Vercel installs two more devDependencies.
- `scripts/analyze-worker-bundle.mjs`: reads the dry-run output, OpenNext's esbuild metafile, the
  Turbopack chunks and the `.next` source maps, and prints the totals, the largest packages,
  source files, duplicated chunk groups and per-route chunk loads. It exits 1 when the total is
  over 64 MiB, so a CI job can use it as the gate.

`AGI_WEB_CLOUDFLARE` is only exported by `cf:build` and nothing reads it yet; it is the hook for
Cloudflare-only `next.config.ts` settings in later waves.

## path-to-regexp decision

The root override `"path-to-regexp": ">=8.4.2"` came from commit `b5eaba08fa` (2026-05-02, "patch
high-sev CVEs"), whose message says "ReDoS via router crate, Express stack". It forces every
consumer to the 8.x line. OpenNext AWS 4.2.2 and 4.3.0 declare `^6.3.0` and use the v6 API, so v8
makes every request fail with `Missing parameter name at index 7: /:path*` (patterns at
`next.config.ts` lines 135, 137, 187).

GitHub advisory database, read with `gh api advisories` on 2026-12-12:

| Advisory            | CVE            | Vulnerable range                                                             | Fixed in                           |
| ------------------- | -------------- | ---------------------------------------------------------------------------- | ---------------------------------- |
| GHSA-9wv6-86v2-598j | CVE-2024-45296 | below 0.1.10, 0.2.0 to 1.9.0, 2.0.0 to 3.3.0, 4.0.0 to 6.3.0, 7.0.0 to 8.0.0 | 0.1.10, 1.9.0, 3.3.0, 6.3.0, 8.0.0 |
| GHSA-rhx6-c78j-4q9w | CVE-2024-52798 | below 0.1.12                                                                 | 0.1.12                             |
| GHSA-37ch-88jc-xwx2 | CVE-2026-4867  | below 0.1.13                                                                 | 0.1.13                             |
| GHSA-j3q9-mxjg-w52f | CVE-2026-4926  | 8.0.0 to below 8.4.0                                                         | 8.4.0                              |
| GHSA-27v5-c462-wpq7 | CVE-2026-4923  | 8.0.0 to below 8.4.0                                                         | 8.4.0                              |

6.3.0 is the patched 6.x release for the only advisory that reaches the 6.x line, and it is the
newest 6.x on npm (`6.0.0` to `6.3.0`). The 8.x advisories do not apply to it. `pnpm audit --json`
on the lockfile reports no `path-to-regexp` finding.

Decision: `"@opennextjs/aws>path-to-regexp": "6.3.0"` in the root `pnpm.overrides`, scoped to
OpenNext only; every other consumer stays on 8.4.2 or later. No vulnerable pin is adopted. Recheck
when OpenNext moves to v8 and drop the scoped override then. Unknown: any advisory published after
2026-12-12.

## Measurements

All sizes are wrangler "Total Upload" (uncompressed, what the limit counts) from
`wrangler deploy --dry-run`. Static assets (45 MB, 1,067 files) and the 218 to 416 MB source map
are not part of it. Machine: darwin, Node 24.24.0, pnpm 10.34.7, Next 16.4.5 with Turbopack.

| Configuration                      | Total Upload            | Change     | gzip (not a limit) |
| ---------------------------------- | ----------------------- | ---------- | ------------------ |
| Baseline OpenNext output           | 298,292 KiB (291.3 MiB) |            | 62,153 KiB         |
| Turbopack source maps off          | 298,293 KiB             | none       | 62,154 KiB         |
| wrangler `minify` only             | 229,083 KiB (223.7 MiB) | -67.6 MiB  | 56,661 KiB         |
| Chunk dedupe only                  | 162,540 KiB (158.7 MiB) | -132.6 MiB | 31,170 KiB         |
| Dedupe and minify (shipped config) | 127,740 KiB (124.7 MiB) | -166.6 MiB | 27,867 KiB         |

Not a saving, measured so nobody retries it:

- Traced assets, including the argon2 prebuilds forced by `outputFileTracingIncludes`: the upload
  holds only `worker.js`, two wasm files and one font, so traced `.node` and data files never
  count. Excluding them does not change the total. They still cost disk in `.open-next`
  (648 MB), not Worker size.
- Source maps: not uploaded and not counted.
- `next build --webpack` as an alternative to Turbopack: fails on this app. The Workflow loader
  hands TypeScript to webpack unparsed (`Module parse failed` in
  `packages/platform/utils/src/secretRedaction.ts`). Not pursued further.

### Why dedupe works

Turbopack writes one copy of the module graph per route entry. 7,279 chunk files total 191.3 MiB
and 92.7 MiB (48.5 percent) of that is byte-identical apart from the `sourceMappingURL` comment:
13 copies of a 3.2 MiB chunk (38.9 MiB), 42 copies of a 0.4 MiB zod chunk (15.9 MiB), and so on,
because routes such as `.well-known/workflow/v1/step` and the chat and schedule routes each carry
the whole chat stack. OpenNext inlines every traced chunk into one switch, so esbuild bundled all
copies. The script turns each later copy into `module.exports=require("<first copy>")`, so esbuild
bundles the code once. It rewrites `.next/standalone/apps/web/.next/server/chunks`, which is the
tree OpenNext copies from, and `.next/server/chunks`. Chunks are installed by module id, so a
re-exported chunk installs the factories the original would. Module-level duplication across
different chunks is only 5.4 MiB (6 percent), so nothing more is left to dedupe this way.

### What is left (124.7 MiB)

From `pnpm --filter @agiworkforce/web cf:analyze` after the shipped build:

- Worker: `handler.mjs` 119.2 MiB and the middleware bundle 4.0 MiB (the `proxy.ts` Node
  middleware).
- OpenNext server bundle (124.0 MiB before wrangler minify): Turbopack chunks 102.8 MiB (82.9
  percent), externalised packages 14.7 MiB (`next` 7.7, `pdfjs-dist` 2.4, `undici` 0.9, the rest
  under 0.5 each), OpenNext glue 6.6 MiB.
- Unique chunk code by source package (81 MiB attributed from source maps): `apps/web/lib` 9.1,
  `next` 6.9, `apps/web/app` 6.9, `packages/ai/model-registry` 6.6, `apps/web/features` 5.4,
  `packages/contracts/types` 4.3, `packages/contracts/cloud-contracts` 3.1, `@shikijs/langs` 2.8,
  `@sentry/conventions` 2.4, `mermaid` 1.9, `docx` 1.8, `zod` 1.5, `@sentry/server-utils` 1.4,
  `@sentry/core` 1.1, `openai` 1.0.
- Largest single sources: `packages/ai/model-registry/generated/registry.json` 6.3 MiB,
  `next/src/build/templates/app-route.ts` 4.0 (one entry wrapper per route),
  `apps/web/app/changelog/feed.xml/route.ts` 2.4, `@sentry/conventions/src/attributes.ts` 2.4,
  `conversation-contract.json` 1.2, `models.json` 1.2, `docx` 1.8, `jsrsasign` 0.6, `tr46` 0.5.
  Roughly 10 MiB of that is JSON data compiled into JavaScript (registry, models, contracts,
  concept registry, routing policies); a seam that loads it from Workers Static Assets or R2
  would remove it from the bundle.
- A single route loads only 7 to 11 MiB of chunks (the largest, `.well-known/workflow/v1/flow`, 11.5
  MiB). The size comes from carrying about 400 routes in one Worker, which is the lever the options
  below use.

Reductions that need later waves and their size:

- Client-heavy libraries that appear in server chunks only because client components are
  server-rendered (`mermaid` and its parser 2.5, `docx` 1.8, `jspdf` 0.6, `katex` 0.5, `cytoscape`
  0.4, `@codemirror/*` 1.5, `@shikijs/langs` 2.8): lazy `import()` behind client boundaries or
  moving export and render features to a Node host. Not measured individually.
- Sentry (`@sentry/nextjs` pulls 5 MiB of Node-oriented code): replace with `@sentry/cloudflare` at
  the observability seam.
- The changelog route embeds 2.4 MiB; the model registry JSON 6.3 MiB (above).
- Even all of these together are an estimate of 20 to 30 MiB, which reaches about 95 to 105 MiB. That
  is not under 64 MiB, so they do not close the gap alone.

## Options if the gate stays unmet

1. Split the app into several Workers with service bindings. By route-chunk union, estimated
   without the shared server chunks that routes load indirectly: pages 20.8 MiB, chat and agent API
   17.3, cron, schedule and webhook API 16.9, other API 23.1, Workflow routes 25.5. Each Worker
   would also carry the roughly 20 MiB of shared externalised code and runtime, so each plausibly
   lands near 40 to 55 MiB. Unverified, because OpenNext Cloudflare supports only the middleware
   plus server split (docs above) and builds a single `default` function, so this needs a custom
   build per Worker, manual deploys with no preview URLs or skew protection, and request routing at
   a front Worker. Worker count limit: 100 on Free, 500 on Paid. Cost: Workers Paid
   ($5 per month base, per the pricing page).
2. Run the existing `apps/web/Dockerfile` image on Cloudflare Containers behind a Worker. Per the
   limits page: instance types from lite (1/16 vCPU, 256 MiB) to standard-4 (4 vCPU, 12 GiB, 20 GB
   disk), image size up to the disk size, 50 GB image storage. Pricing page: $0.000020 per
   vCPU-second, $0.0000025 per GiB-second of memory, $0.00000007 per GB-second of disk, billed in
   10 ms steps on active CPU and provisioned memory and disk, with 25 GiB-hours, 375 vCPU-minutes
   and 200 GB-hours included on Workers Paid, egress $0.025 per GB in North America and Europe
   after 1 TB. The page does not state beta or GA status; an account-side check is needed. This
   keeps argon2, sharp, `node:vm` and the long-running `after()` work unchanged, at an always-on
   cost the owner must approve before any use.
3. Run the same image on another Node host (the portability runbook is
   `docs/runbooks/web-container-portability-drill.md`) and use Cloudflare only for DNS, CDN and
   WAF. No bundle limit, no Worker rewrite.
4. A hybrid: static and marketing routes, which load far less code, on Workers, and the API,
   cron and Workflow routes on a Node host, split by hostname or path at the edge.

Recommendation: the migration's Workers value no longer rests on a build change. Decide between
options 1 and 2 or 3 before waves 2 to 5 spend effort on seams that only a Workers target needs.

## Local Workers preview

Command: `pnpm --filter @agiworkforce/web cf:build`, `cf:dry-run`, then `cf:preview` (wrangler dev,
local workerd) with a temporary `apps/web/.dev.vars` of placeholder values (deleted afterwards).
The app's database layer only accepts a Neon WebSocket endpoint or `AGI_DATABASE_WS_PROXY`, so the
local development Postgres database was reached through a
throwaway 20-line WebSocket to TCP proxy on `127.0.0.1:5499`, which the app's loopback rule
permits. Both were stopped afterwards.

| Request                             | Result                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/`                                 | 200, about 1.8 s cold                                                                             |
| `/pricing`, `/terms`, `/robots.txt` | 200 (titles and robots body as expected)                                                          |
| `/api/csrf`                         | 200, token JSON                                                                                   |
| `/api/health`                       | 500, "Workers runtime canceled this request because it detected that your Worker's code had hung" |

Without `EMAIL_HASH_PEPPER` and `TOTP_ENCRYPTION_KEY` every route returns 500 from the fail-closed
environment validation, as in the spike.

### /api/health hang, attributed

With the database reachable the hang is not the database. The log shows the pool connecting,
authenticating and running its queries, and the Redis lookups failing fast on the placeholder host.
No "Stripe health check failed" line is logged and the request is cancelled soon after. Turbopack
resolves `stripe` to its Node build (`NodeHttpClient`), because the package's `workerd` export is
never selected. In an isolated Worker on the same compatibility date and flags, using the repo's
Stripe 22.6.2:

- `esm/stripe.esm.worker.js`: `products.list` returns `StripeAuthenticationError` in 161 ms.
- `esm/stripe.esm.node.js`: the request hangs and workerd cancels it, the same error as the route.
- Node build with `httpClient: Stripe.createFetchHttpClient()`: `StripeAuthenticationError` in 153 ms.

So the cause is Stripe's Node HTTP client on workerd, and the fix is a fetch HTTP client in
`apps/web/lib/server/stripe-client.ts` (`STRIPE_CLIENT_OPTIONS` in `lib/stripe-config.ts`), a
change that is safe on Vercel. Not applied here; it is outside this lane's files. The probe covered
only the unauthenticated `products.list` call, so other Stripe paths are unverified.

### Region block and CSP

CSP with a per-request nonce is set on every response, so `proxy.ts` runs as OpenNext Node
middleware. The region block could not be exercised: requests with `x-vercel-ip-country` set to
IR, KP, CU and RU, and with `cf-ipcountry` or `x-open-next-country`, all returned 200 on `/pricing`,
`/chat` and `/api/models`. OpenNext maps its own `x-open-next-country` to `x-vercel-ip-country` and
the local workerd carries no `request.cf.country`, so the proxy sees no country and fails open, which
matches `decideServiceRegion` returning `served: true` for a missing country. Whether the
production mapping from Cloudflare's country to that header works, and that the block then refuses,
needs a deployed or `--remote` check that this lane may not run.

## Unknowns

- Startup time against the 1 second limit: local workerd does not enforce it, and parsing a 125 MiB
  script is the largest risk even if size is solved. Only a real upload reports `startup_time_ms`.
- Whether a deployed upload at 64 MiB or below is accepted for this app, and CPU limits per request.
- The OpenNext Cloudflare adapter's handling of a `functions` split: the docs fetch did not cover
  it and the installed adapter builds only `default`; the multi-worker page covers only middleware
  plus server.
- The Cloudflare country mapping for the region block, as above.
- The wrangler minify setting's runtime effect beyond the paths exercised in preview (names are
  kept by default; `/`, `/pricing`, `/terms`, `/robots.txt`, `/api/csrf` ran).
- The dedupe re-export is verified by the preview routes above, not by a full route sweep.
- The final `cf:build` was not re-run end to end after the idempotency guard was added to the
  dedupe script, because `next build` currently fails type-checking on
  `apps/web/lib/server/upload-signing.test.ts(25,43)` (TS2540, read-only `NODE_ENV`), a file
  another lane owns. The earlier end-to-end run used the same logic without the guard. All other
  numbers above come from builds run with type-checking skipped through a temporary local edit that
  has been reverted.
