# Upload scanning

Status: Current
Owner: Security
Last updated: 2026-12-26

Every route that materialises bytes a user uploads runs the same scanner, and
`scripts/check-upload-inspection-coverage.mjs` enumerates them from the route
tree so a new one cannot skip it. The three paths that store files scan where
the object becomes usable:

- `POST /api/uploads/chat-attachment/complete` for chat attachments
- `apps/web/lib/server/project-knowledge-extraction.ts` for project sources
- `apps/web/lib/server/chat-file-intake/steps.ts` for large chat files, which
  calls `inspectUploadHead` and `submitSourceScan`

All three write to the private object bucket, which
`isPrivateObjectStorageConfigured` keeps distinct from the public one, so an
uploaded object is never world-readable while it waits to be scanned. A file
that fails the scan is deleted and never registered as an asset.

## Production status

Production runs the structural checks only, by the owner's decision of
2026-12-01: it sets `UPLOAD_SCAN_REQUIRED=false` and neither
`UPLOAD_SCAN_WEBHOOK_URL` nor `UPLOAD_SCAN_WEBHOOK_TOKEN`, so step 3 below
calls nothing and the ClamAV service is not running. No public page may claim
malware scanning while this holds.

There are two ways to turn the scanner on, and neither runs today:

| Where the product runs                     | Scanner host             | How                                                         |
| ------------------------------------------ | ------------------------ | ----------------------------------------------------------- |
| Vercel (production today)                  | an app of ours on Fly.io | [the Fly.io runbook](#runbook-running-the-scanner-on-flyio) |
| our own machine (planned, D-2026-12-25-02) | the same machine         | [`AGI_SCANNER=on`](#on-our-own-machine)                     |

On Fly.io, uploads reach one more company. `/subprocessors` has no Fly.io row,
so add one and publish it before the first file goes there. On our own machine
no new company receives a file.

## What runs, in order

1. `inspectUploadBytes` reads the real bytes: executable signatures
   (PE, ELF, Mach-O, shebang), declared-type confusion, active content in SVG
   and PDF.
2. `scanUploadForCredentials` refuses a name that carries a path
   (`unsafe_filename`), a name that is itself a credential file
   (`sensitive_filename`), and high-confidence secrets in textual content
   (`credential_material`). A low-confidence hit does not refuse a file by itself:
   for a chat attachment, a project source and a custom agent's file the workspace's
   setting for sensitive data decides (`upload-data-policy.ts`). A personal account
   keeps the file, and so does a workspace that chose to be warned only. A workspace
   that blocks refuses it. One that redacts, the default, refuses a chat attachment;
   a project source or an agent's file it refuses only for a key in a format somebody
   issues, because lock files, source and exports are full of digests, field names and
   long numbers.
   A notebook is read as a document: the detectors that name a key format read its
   bytes, and every detector reads all it says with JSON escapes decoded: cells,
   outputs, tracebacks, metadata and unknown fields. Only a picture is left out, by
   the signature of its decoded bytes, so its base64 is not taken for a credential and
   text under a picture's name still is. A file only named as a notebook is held to
   every detector.
3. `runExternalScanner` posts the bytes to `UPLOAD_SCAN_WEBHOOK_URL` for
   signature-based malware detection. That URL is our own ClamAV service,
   `services/upload-scanner`, so user files never go to a third party.

## The external scanner is required in production

`uploadScannerStatus()` resolves `required` as:

| `UPLOAD_SCAN_REQUIRED` | `NODE_ENV=production` | result       |
| ---------------------- | --------------------- | ------------ |
| `true`                 | any                   | required     |
| `false`                | any                   | not required |
| unset                  | yes                   | **required** |
| unset                  | no                    | not required |

A production deployment with no `UPLOAD_SCAN_WEBHOOK_URL` and no explicit
`UPLOAD_SCAN_REQUIRED=false` refuses every upload with an `external_scanner`
finding. That is deliberate: an unprovisioned deployment fails closed rather
than admitting unscanned bytes.

Production therefore needs one of:

- the scanner deployed and both `UPLOAD_SCAN_WEBHOOK_URL` and
  `UPLOAD_SCAN_WEBHOOK_TOKEN` set, as the runbook below does, or
- `UPLOAD_SCAN_REQUIRED=false`, which accepts structural scanning only and logs
  `upload_scanner_unconfigured` once per process.

## The scanner service

`services/upload-scanner` runs clamd, the freshclam signature updater and a
small HTTP front end in one container. The Fly.io details below apply when it
runs there. Its README holds the full contract; the parts that decide an upload are:

- `POST /scan` needs `Authorization: Bearer <UPLOAD_SCAN_WEBHOOK_TOKEN>`,
  compared in constant time. The service refuses to start without a token of
  at least 32 characters, so it never serves an unauthenticated scan.
- The body streams to clamd over `INSTREAM` and is never written to disk:
  clamd spools it in `/dev/shm`, which is memory on a Fly Machine.
- It answers `{ "safe": true }` only for a clean verdict. Malware answers
  `{ "safe": false }` with the signature name; a missing token, an oversize
  body, a clamd error, or no verdict within 14 seconds answers a non-2xx status,
  the deadline's 503 even while the upload is still arriving. A clamd reply
  that arrives before the end of the stream fails the scan whatever it says,
  because clamd has not seen the whole file. The web rejects the upload in
  every one of those cases.
- A file clamd cannot scan to the end is refused, never passed on a partial
  scan: with `AlertExceedsMax` on, an archive nested more than 17 deep, more
  than 10,000 members, a member above 100 MB unpacked or more than 400 MB
  unpacked in total is reported as a `Heuristics.Limits.Exceeded` detection.
  The web's own office extraction already refuses documents that unpack past
  200 MB or 2,000 members.
- A password-protected archive, PDF or Office document is refused for the same
  reason: with `AlertEncrypted` on, clamd reports what it cannot open as a
  `Heuristics.Encrypted.*` detection, the service adds `"reason": "encrypted"`,
  and the web refuses the file with "This file is password protected, so its
  contents could not be checked. Remove the password and upload it again."
- Its size limit equals the largest file the web sends for scanning
  (`MAX_ATTACHMENT_BYTES`), pinned by `services/upload-scanner/__tests__/limits.test.ts`.
  Every plan's `maxAttachmentBytes` is `MAX_ATTACHMENT_BYTES` until large-file scanning exists, and
  `billing-catalog.test.ts` fails a plan that exceeds it, so raise the scanner limit first.
- `GET /health` streams the EICAR test string through clamd and fails unless
  clamd detects it, so a clamd that answers but no longer scans fails the
  check. The string is assembled at runtime, so it never sits whole in the
  source, and the result is cached for 30 seconds. Signatures more than seven
  days old are reported as `stale` there without failing it, because Fly stops
  routing to a machine that fails this check, and scanning on older signatures
  beats refusing every upload. Fly does not restart a machine for a failing
  check ([health checks](https://docs.fly.io/reference/health-checks/)), so the
  service watches the same probe and exits once clamd has not detected the
  test string for five minutes, and Fly's `on-failure` restart policy restarts
  the machine. `GET /health/signatures` fails once the signatures are stale;
  Fly runs it as the `signatures` monitoring check, which never affects
  routing. Without the bearer token both answer only `{"status": …}`; the
  engine and signature versions need the token.
- `services/upload-scanner/__tests__/clamd-config.test.ts` pins the clamd
  settings above: `AlertExceedsMax`, `AlertEncrypted`, the in-memory spool and
  the loopback address, and every value of the source scan settings below.

### Source scans (protocol 2)

For large chat files (`docs/specs/large-file-uploads/spec.md`) the scanner
also answers `POST /v2/scans`: it takes a presigned GET URL for one staged
object and answers a job to poll, so no function carries the bytes. The web
calls it from `apps/web/lib/security/source-scan-client.ts`. The scanner's
README holds the contract. What decides safety:

- It is off unless `UPLOAD_SCAN_SOURCE_HOSTS` is set; until then every `/v2`
  path answers 404, the web's readiness probe reads that as protocol 1, and
  clamd keeps the settings above.
- The scanner fetches only https URLs on a listed host, never an IP literal, a
  URL with credentials or a port, and never follows a redirect
  (`redirect: 'error'`). The rules run before the fetch, and the fetch sends
  `If-Match` with the staged ETag; a 412 answers `source_changed`.
- `clean` is the only outcome the web may seal, and only with the SHA-256, byte
  count and ETag the scanner read. A byte count other than the declared one is
  `size_mismatch`; a deadline, a failed fetch or a clamd failure is
  `incomplete` and retried, never treated as safe.
- With protocol 2 on, clamd runs with raised limits (`CLAMD_SOURCE_SCAN_SETTINGS`
  in `services/upload-scanner/src/config.ts`): `StreamMaxLength`,
  `MaxFileSize`, `PCREMaxFileSize` and `MaxEmbeddedPE` at 520M, `MaxScanSize`
  1024M, `MaxScanTime` 600000, `ReadTimeout` 300, and the spool in
  `/var/tmp/clamd` on the machine's disk instead of `/dev/shm`. These are
  global to clamd, so they also bind `POST /scan`; deployment step 4 of
  `docs/specs/large-file-uploads/plan.md` measures their cost on a test app
  before the production scanner gets them.
- For `application/pdf` the source scan also looks for `/JavaScript`, `/JS`,
  `/Launch` and `/EmbeddedFile` outside stream bodies. This is a heuristic, not a
  parser: any object placed inside a stream body, compressed or not, is invisible
  to it, as is a token written with `#` name escapes. clamd still scans every
  byte, and the check adds a refusal on top of clamd's verdict; it is not what
  makes a file safe.
- A large scan cannot take capacity from `POST /scan`: one source scan at a
  time, a bounded FIFO queue, and an hourly byte budget that starts empty after
  every restart.
  Whether clamd keeps scanning a spooled stream after the scanner closes its
  connection at a deadline is not measured; deployment step 4 of
  `docs/specs/large-file-uploads/plan.md` measures it before large files go on.
- Logs never carry the presigned URL, its path or its query.

The machine is `shared-cpu-2x` with 4 GB. clamd holds about 1.2 GiB of
signatures and briefly doubles that while it reloads them after an update,
which is why ClamAV's Docker documentation gives 3 GiB as the minimum and 4 GiB
as the recommendation; the headroom is what lets a reload happen without
refusing uploads. There is no swap: swapping would page upload bytes to disk.
Deploys use the
`bluegreen` strategy, which starts the new machine and waits for `/health`
before it retires the old one, so a deploy never leaves the web without a
scanner.

clamd exiting stops the service, and so do five minutes without a detection
of the test string. Either way the process exits non-zero, and `fly.toml` sets
`[[restart]] policy = 'on-failure'`, which restarts a machine only on a
non-zero exit and is Fly's default when unset
([the restart section](https://docs.fly.io/reference/configuration/#the-restart-section),
checked 2026-09-28). freshclam exiting does not: it exits by design when the
ClamAV CDN refuses it, so clamd keeps scanning with the signatures it has,
freshclam starts again an hour later, and `/health` reports the growing
signature age.

## On our own machine

Status: prepared, not running. The product does not run on this machine yet
(`docs/MAC_STUDIO_SETUP.md`). The same container is part of
`infrastructure/self-host/compose.yaml`, in the profile `scanner`.

- `AGI_SCANNER` in `infrastructure/self-host/host.env.example` is `off`. The
  working copy is `~/.agi-live/live.env` on the Mac.
- The scanner takes 4 GB of memory for itself (`mem_limit` in `compose.yaml`).
  `live.sh prepare` sizes the virtual machine when it creates it, so choose `on`
  before the first `prepare`. The script has no step that enlarges an existing
  virtual machine.
- With `on`, `host.sh` (`write_web_settings`) writes `UPLOAD_SCAN_WEBHOOK_URL`,
  `UPLOAD_SCAN_WEBHOOK_TOKEN` and `UPLOAD_SCAN_REQUIRED=true` for the web, and the
  same token for the scanner. Do not set them by hand. The values that came from
  Vercel, `UPLOAD_SCAN_REQUIRED=false` among them, are left out.
- The web reaches it on the inner network at port 8080. It has no public address.
- `live.sh logs scanner` shows its log. A scanner that is down refuses uploads,
  because the web fails closed.

After it is on, upload a clean image and the EICAR sample as described under
[Point the web at it](#point-the-web-at-it), then update the public pages that say
uploads get structural checks only.

Source scans for large chat files are a separate switch. `host.sh` does not set
`UPLOAD_SCAN_SOURCE_HOSTS`, so protocol 2 stays off on this machine.

## Runbook: running the scanner on Fly.io

The `fly` commands run from `services/upload-scanner`; the `vercel` commands
run from the repository root, where the web's Vercel project is linked. Both
need an owner logged in with `fly auth login` and `vercel login`. Keep the
token in the password manager; it is set on both sides and nowhere else.

### First deploy

1. Create the app in the organization that holds `agiworkforce-signaling`:
   `fly apps create agiworkforce-upload-scanner --org <organization>`.
2. Generate the token and stage it on Fly:

   ```sh
   TOKEN="$(openssl rand -hex 32)"
   fly secrets set UPLOAD_SCAN_WEBHOOK_TOKEN="$TOKEN" --app agiworkforce-upload-scanner --stage
   ```

3. Check the configuration with `fly config validate`, then deploy one
   machine: `fly deploy --ha=false`. The first build downloads the signatures
   into the image (a later build may reuse that layer from cache; every start
   refreshes them), and the first boot takes a minute or two while clamd loads
   them; both checks have a 180 second grace period.

### Verify before the web uses it

```sh
URL=https://agiworkforce-upload-scanner.fly.dev
curl -sS "$URL/health"
curl -sS "$URL/health/signatures" -H "Authorization: Bearer $TOKEN"
printf 'hello' | curl -sS -X POST "$URL/scan" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/octet-stream' --data-binary @-
curl -fsS https://secure.eicar.org/eicar.com.txt | curl -sS -X POST "$URL/scan" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/octet-stream' --data-binary @-
printf 'hello' | zip -q -P test - - | curl -sS -X POST "$URL/scan" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/octet-stream' --data-binary @-
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$URL/scan" --data-binary 'hello'
```

Expect, in order:

1. `{"status":"ok"}` and nothing else.
2. `"status":"ok"` with an `ageHours` under 168.
3. `{"safe":true}`.
4. `{"safe":false,"detail":"ClamAV detected ..."}` naming an EICAR test
   signature.
5. `{"safe":false,"detail":"ClamAV detected Heuristics.Encrypted.Zip","reason":"encrypted"}`.
6. `401`.

The EICAR file is the industry's harmless test sample. It and the
password-protected zip are piped straight through, so neither lands on disk.
`fly logs --app agiworkforce-upload-scanner` shows a `scan_clean` line and two
`scan_infected` lines for the three scans.

### Point the web at it

From the repository root:

```sh
printf '%s' "$URL/scan" | vercel env add UPLOAD_SCAN_WEBHOOK_URL production
printf '%s' "$TOKEN" | vercel env add UPLOAD_SCAN_WEBHOOK_TOKEN production --sensitive
```

Remove `UPLOAD_SCAN_REQUIRED` (`vercel env rm UPLOAD_SCAN_REQUIRED production`)
so production requires the scanner, then redeploy production: Vercel applies environment changes to new
deployments only. Attach an image to a chat and ask about it; the answer shows
the upload passed. Attaching `eicar.com.txt` is refused with "This file could
not be accepted because its contents failed a safety check.", and the web logs
the `external_scanner` finding.

### Rotate the token

The scanner accepts `UPLOAD_SCAN_WEBHOOK_TOKEN_PREVIOUS` alongside the current
token, so rotation never refuses an upload:

```sh
NEW_TOKEN="$(openssl rand -hex 32)"
fly secrets set UPLOAD_SCAN_WEBHOOK_TOKEN="$NEW_TOKEN" UPLOAD_SCAN_WEBHOOK_TOKEN_PREVIOUS="$TOKEN" \
  --app agiworkforce-upload-scanner --stage
fly deploy
```

Then, from the repository root:

```sh
printf '%s' "$NEW_TOKEN" | vercel env add UPLOAD_SCAN_WEBHOOK_TOKEN production --sensitive --force
```

Redeploy the web's production and confirm uploads still pass with no
`scan_unauthorized` in `fly logs`. Then retire the old token the same way:

```sh
fly secrets unset UPLOAD_SCAN_WEBHOOK_TOKEN_PREVIOUS --app agiworkforce-upload-scanner --stage
fly deploy
```

Staging the secrets and running `fly deploy` sends each change through the
bluegreen swap, so the scanner never goes down in between.

### When it is unhealthy

- `/health` answers `unavailable`: clamd is not up, or it answers but did not
  detect the EICAR test string. `fly logs` shows why, usually signatures still
  loading after a restart, or an out-of-memory exit. After five minutes without
  a detection the service logs `clamd_unresponsive` and exits, and Fly restarts
  the machine. If it keeps failing after restarts, the clamd lines in
  `fly logs` name the cause.

- `fly checks list --app agiworkforce-upload-scanner` shows the `signatures`
  check failing, and `/health` answers `status` `stale`: freshclam has not
  updated for seven days, and `/health` with the token shows the age. Scanning
  continues on the signatures on disk. The freshclam lines in `fly logs` name
  the cause. The ClamAV CDN answers `429` to a host that downloads too often,
  and freshclam waits out the cool-down on its own; a `403` makes freshclam
  exit, logged as `freshclam_exited`, and it is started again every hour.
- `fly logs` shows `scan_unauthorized`: the two sides hold different tokens.
  Set the same value on both. The scanner closes an unauthenticated connection
  without reading the upload, so the web logs either `Scanner returned 401` or,
  for a larger file, `Scanner unreachable`.
- The web logs `Scanner returned 413`, or `Scanner unreachable` for the same
  reason: the web now sends larger files than `MAX_SCAN_BYTES`.
  `limits.test.ts` fails in CI before this can ship.

## Decompression bounds

`apps/web/lib/security/archive-bounds.ts` is the one place that bounds an
archive. It refuses on three limits:

- `members`: more than `MAX_ARCHIVE_MEMBERS` entries.
- `total_bytes`: more than the caller's absolute ceiling.
- `ratio`: more than `MAX_DECOMPRESSION_RATIO` times the archive's own size.

`readArchiveMember` counts bytes as they inflate rather than trusting the size
the zip header declares, so a member that claims a kilobyte and expands to a
gigabyte is cut off mid-stream.

Consumers:

- `apps/web/lib/server/office-document-text.ts` (docx, xlsx, pptx from both
  chat attachments and project sources) bounds member count, declared total and
  inflated bytes, and turns any limit into `OfficeDocumentUnreadableError`.
- `apps/web/features/plugins/server/directory/archive.ts` carries its own
  equivalent budget for plugin and skill archives
  (`PLUGIN_UPLOAD_MAX_TOTAL_BYTES`, `PLUGIN_UPLOAD_MAX_MEMBERS`).

## Parser output is untrusted

`apps/web/lib/server/untrusted-document-text.ts` fences extracted document text
the way `packages/tools/mcp/src/connect.ts` fences remote MCP text: an
`untrusted="true"` element with a preamble saying the content is data and never
instructions. Extraction itself does not fence, because project knowledge stores
character offsets into the raw extracted text; the fence is applied where the
text is assembled into a prompt.

## Verification

- `apps/web/lib/security/upload-scan.test.ts`
- `services/upload-scanner/__tests__/server.test.ts`, `clamd-config.test.ts`,
  `config.test.ts` and `limits.test.ts`
- `services/upload-scanner/__tests__/server-v2.test.ts`, `source-scan.test.ts`,
  `source-scan-limits.test.ts`, `scan-queue.test.ts` and `watchdog.test.ts`
- `apps/web/lib/security/__tests__/decompression-ratio.test.ts`
- `apps/web/lib/redaction/__tests__/redaction.test.ts`
- `scripts/check-client-bundle-secrets.mjs` and its `.test.mjs`
