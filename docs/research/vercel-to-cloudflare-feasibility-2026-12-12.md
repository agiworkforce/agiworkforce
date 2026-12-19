# Moving the web app from Vercel to Cloudflare: feasibility

Status: Current
Owner: Platform
Last updated: 2026-12-12

Research only; no decision is recorded. Sources were read on 2026-12-12: the repository, the Vercel CLI
billing views for team `agi-automation-llc-c317c6be`, developers.cloudflare.com (Workers limits,
pricing, cron triggers, Next.js guide), opennext.js.org/cloudflare and workflow-sdk.dev.

## Bottom line

- **Saving: at most about $15 a month today.** Vercel costs a flat $20 a month Pro fee. Usage from
  November 10 to December 9 was $3.73, inside the fee's $20 credit; the last paid invoice was
  $21.32. Cloudflare Workers Free cannot run this app (10 ms CPU per request, 5 cron triggers;
  measured average is about 128 ms CPU per invocation, and the app has 47 crons). Workers Paid
  costs at least $5 a month, and today's traffic fits inside its included 10M requests and 30M
  CPU-ms: about $5 to $5.50. At 10x traffic: about $9 to $15 on Cloudflare against $30 to $37 on
  Vercel. These are best cases: Cloudflare CPU-ms is assumed comparable to Vercel Active CPU.
- **Effort: large, with one unresolved blocker.** Static coupling to Vercel is shallow. Storage,
  KV, the database, environment detection and background `after()` work already sit behind
  neutral adapters. Runtime coupling is not shallow.
- **Recommendation: launch on Vercel and do not migrate before launch.** If the saving is wanted
  later, start with a spike on a branch and Cloudflare preview only. Production stays on Vercel
  until durable turns have a working Cloudflare design.

## What has to change

| Coupling                                                                                                                                                                          | Evidence                                                                                                            | Cloudflare option                                                                                                                                                                                                                                  | Effort                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Vercel Workflow SDK durable turns: 6 `use workflow` functions (cloud agent, code turn, chat file intake, retrieval index, usage reset reminder, video generation), about 15 files | `apps/web/lib/workflows/`, `apps/web/next.config.ts` (`withWorkflow`), `package.json` pins `@workflow/world-vercel` | No Cloudflare world exists in the Workflow SDK docs. Options: a custom world on Queues plus Durable Objects; `@workflow/world-postgres` on Neon (unverified on Workers); rewriting as Cloudflare Workflows; or keeping these routes on a Node host | Blocker until a spike proves one option |
| 47 `vercel.json` crons hitting `/api/cron/*` with a Bearer `CRON_SECRET`                                                                                                          | `vercel.json`, `apps/web/lib/server/cron-auth.ts`, guards `check-cron-contract.mjs`, `check-vercel-cost-loops.mjs`  | One `scheduled()` dispatcher Worker that calls the routes; repoint the guards                                                                                                                                                                      | Medium                                  |
| Long routes: 7 at `maxDuration` 800 s, 48 at 300 s, 6 at 600 s                                                                                                                    | route `export const maxDuration` values, `apps/web/lib/deadline-policy.ts`                                          | Streaming fits Workers; work longer than one request moves to Workflows or Queues                                                                                                                                                                  | Large                                   |
| Native modules: `sharp` (model images, thumbnails, page previews) and `argon2`                                                                                                    | `apps/web/app/api/llm/v1/chat/completions/lib/model-image.ts` and others                                            | Images binding or a WASM decoder, proven against `model-image.test.ts`; a WASM or WebCrypto KDF for `argon2`, which needs dual verification or rehashing of stored hashes                                                                          | Large                                   |
| Node APIs in the SSRF egress guard (undici agent), `node:fs` writes                                                                                                               | `apps/web/lib/egress-policy.ts`                                                                                     | `nodejs_compat` covers some; the egress guard needs a Workers design                                                                                                                                                                               | Medium to large                         |
| Vercel BotID and `x-vercel-ip-*` geo headers in region blocking                                                                                                                   | proxy and region checks                                                                                             | Cloudflare bot management and `cf` request properties                                                                                                                                                                                              | Small to medium                         |
| Deploy, promote and rollback through the Vercel CLI                                                                                                                               | `.github/workflows/deploy-production.yml`                                                                           | `wrangler versions upload` and gradual deployments, or Workers Builds                                                                                                                                                                              | Large                                   |
| Bundle size                                                                                                                                                                       | not measured                                                                                                        | Workers limit is 64 MiB uncompressed with a 1 s startup limit (the 3 MiB / 10 MiB compressed figures on the OpenNext page are stale); only a real `opennextjs-cloudflare build` answers it                                                         | Unknown                                 |

Already done or trivial: the artifact sandbox has a Cloudflare Workers path
(`infrastructure/sandbox/wrangler.json`), and `chat.agiworkforce.com` only redirects. Moving those
two saves nothing, because the $20 is the team fee.

## If the owner wants the saving

1. Spike on a branch: `@opennextjs/cloudflare` build, `wrangler deploy --dry-run`, measure the
   bundle and startup time.
2. Decide the durable-turn runtime: prove one Workflow world, or a rewrite, against the cloud agent
   and code turn paths.
3. Replace `sharp` and `argon2`, with parity tests and a hash migration plan.
4. Cron dispatcher, deploy pipeline, preview environments.
5. Run Cloudflare beside Vercel, move DNS, then cancel Vercel Pro.

## Unknowns

- Whether any community Workflow SDK world for Cloudflare exists, or whether the Postgres world
  runs on Workers.
- The built bundle size and startup time under OpenNext.
- Whether Cloudflare CPU-ms matches Vercel Active CPU for the same code.
