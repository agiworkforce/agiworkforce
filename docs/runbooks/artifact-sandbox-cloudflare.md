# Artifact sandbox on Cloudflare Workers

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

`sandbox.agiworkforce.com` is the cross-origin renderer that isolates every model-generated
artifact from the web app's session. It is one static page, so it moves from Vercel to a
Cloudflare Workers assets-only Worker named `agiworkforce-sandbox`. The hostname does not change:
the web app frames `https://sandbox.agiworkforce.com`. "Before the move" was read on 2026-12-26; the rest was last read on
2026-12-12.

## What the repository holds

- `infrastructure/sandbox/vercel.json` is the one definition of the isolation headers (CSP with
  `frame-ancestors`, `nosniff`, `no-referrer`, Permissions-Policy, CORP, COEP, COOP).
- `infrastructure/sandbox/configure.mjs --cloudflare <empty dir> [--attach-domain]` renders a
  bundle: `public/index.html`, `public/_headers` generated from that definition, and
  `wrangler.json`. It injects `CWS_EXTENSION_ID` into the page and the CSP exactly as the Vercel
  path does. `configure.test.mjs` proves the `_headers` file serves the same headers as
  `vercel.json`, including the injected extension origin.
- `infrastructure/sandbox/wrangler.json` is the Worker config: assets only, no script,
  `html_handling: drop-trailing-slash` (the match for `cleanUrls` with no trailing slash), and the
  custom domain declared. The bundle step leaves the domain out until `--attach-domain`, because
  attaching needs an active zone; without it the Worker answers on `workers.dev`. After the domain
  is attached `workers.dev` is turned off.
- Observability is off and stays off. Cloudflare bills Workers logs and traces by volume from
  2026-12-01, and the page is static, so `wrangler.json` sets `observability`, its `logs` and
  `traces`, and `logpush` to disabled and attaches no tail consumer. `configure.mjs` refuses to build
  a bundle if any of them is on, and `configure.test.mjs` checks the same. After the first laptop
  deploy, read Wrangler's output for warnings about these keys and confirm in the dashboard that
  Workers Logs and Traces show as off for `agiworkforce-sandbox`; the key names come from
  Cloudflare's documentation and were not exercised against Wrangler here.
- No account ID is committed. Wrangler reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.
- Wrangler is pinned to `wrangler@4.167.0`, installed by the workflow the way the Vercel CLI is,
  not added to the lockfile.

## Before the move

Today Vercel serves the address, and nothing deploys it by itself: the job below is in a workflow that is disabled by hand.
The hand steps for Vercel are in `docs/architecture/release-architecture.md`, "The artifact address".

## Pipeline switch

The `deploy-sandbox` job in `deploy-production.yml` deploys to Vercel unless the repository
variable `SANDBOX_DEPLOY_TARGET` is `cloudflare`. Cloudflare mode needs the secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` on the `production-web` environment (the
environment this job already uses) and fails with a named error when either is missing. The token
needs Workers Scripts edit on the account, and Workers Routes or Zone edit for the custom domain
once it is attached. Until `SANDBOX_CLOUDFLARE_ATTACH_DOMAIN` is `true`, set
`SANDBOX_CLOUDFLARE_URL` to the `workers.dev` address; the post-deploy check probes that address,
not the Vercel-served hostname, and compares every header with the deployed `_headers` file.

## Cutover

1. First deploy from a laptop, from a clean directory outside the repository:
   `CWS_EXTENSION_ID=<the live id> node infrastructure/sandbox/configure.mjs --cloudflare /tmp/sandbox-bundle`,
   then in that directory `CLOUDFLARE_ACCOUNT_ID=... CLOUDFLARE_API_TOKEN=... npx wrangler@4.167.0 deploy`.
   Do this before turning the pipeline on. Note the `workers.dev` address it prints.
2. Check the `workers.dev` address: `curl -sI <address>/` must show all seven headers equal to the
   ones `sandbox.agiworkforce.com` serves today (`curl -sI https://sandbox.agiworkforce.com/`);
   `/_headers` and `/wrangler.json` must answer 404; `/index.html` must redirect to `/`. Frame it
   from `http://localhost:3000` (web app dev server pointed at the address) and confirm the artifact
   renders, then from a disallowed origin and confirm the browser refuses it.
   The generated `_headers` is verified here for the first time against Cloudflare itself: the
   tests prove the file, not what the platform serves.
3. Set `SANDBOX_DEPLOY_TARGET=cloudflare` and `SANDBOX_CLOUDFLARE_URL=<address>`. The next
   sandbox change deploys through the pipeline and is verified.
4. After the `agiworkforce.com` zone is active on Cloudflare (nameservers switched), set
   `SANDBOX_CLOUDFLARE_ATTACH_DOMAIN=true` and redeploy. Wrangler attaches
   `sandbox.agiworkforce.com` as a custom domain, which replaces the Vercel DNS record. Repeat the
   header check against the real hostname.
5. Remove `sandbox.agiworkforce.com` from the `agiworkforce-sandbox` Vercel project, confirm the
   hostname still serves from Cloudflare, then retire the Vercel project and delete
   `infrastructure/sandbox/deploy-target.json`, the Vercel steps and `vercel.json`'s
   Vercel-only keys in a follow-up change (the headers stay: they are the source).

Rollback before step 5 is setting `SANDBOX_DEPLOY_TARGET` back to `vercel` and pointing the
hostname back at Vercel.

## Not verified when this was written

Nothing was deployed. Not yet seen on Cloudflare: that `_headers` applies to the page response
exactly as written, that `_headers` is not itself served, and whether a pending zone makes
`wrangler deploy` fail with the domain declared (the bundle avoids the question by omitting it
until the zone is active).
