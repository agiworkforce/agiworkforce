# Chrome Web Store release blockers

Lifted on 2026-09-27 from "Release blockers and required evidence" in `docs/runbooks/chrome-web-store-publish.md`, whose release steps now point here. `audit/prior-audits/chrome-extension-public-release-audit.md` holds the wider audit of the same surface. Delete this file when a tagged ZIP has passed every row below and the extension is public.

A candidate is not release-ready until every item below has current evidence for
the exact tagged ZIP. Source review, unit tests, or an unpacked development build
do not substitute for these checks.

- **Stable identity:** `CHROME_EXTENSION_PUBLIC_KEY` must be the Store item's
  single-line base64 DER public key. The packaged manifest-derived extension ID,
  `CWS_EXTENSION_ID`, the public listing item, and Clerk's allowed
  `chrome-extension://<id>` origin must all match. Without this value the exact
  Store ZIP and its production authentication origin cannot be proven.
- **Production authentication and subscription:** use a clean Chrome profile to
  verify signed-out, successful Clerk sign-in, entitled Managed Cloud chat,
  exhausted/inactive-plan recovery, Manage usage/upgrade navigation, sign-out,
  and return sign-in. Development bearer-token fallback is not release evidence.
- **Conversation persistence truth:** with the same live account on Chrome, Web,
  Mobile Cloud, Tauri Cloud, and Electron Cloud, verify that an all-Managed-Cloud
  conversation mirrors append-only, survives reload, and propagates deletion.
  Verify separately that any Local, BYOK, or unknown-provenance turn permanently
  prevents cloud persistence while `chrome.storage.local` remains authoritative.
- **Browser-control boundary:** on an approved ordinary HTTPS site, verify the
  default Ask-before-acting gate, Allow, Skip, 30-second expiry, Stop, tab close,
  navigation, debugger detach, recording/replay origin binding, and typed-value
  capture acknowledgement. Repeat native-host pairing plus missing/disconnected
  host recovery; Chrome-internal pages and the Web Store must fail closed.
- **Responsive and accessible UI:** check side-panel widths 320, 390, and 500 px
  and Options at narrow/tablet/desktop widths in light and dark modes, 200% zoom,
  reduced motion, keyboard-only navigation, visible focus, menu/dialog focus
  return, screen-reader names/status announcements, long content, and empty,
  loading, error, disabled, and success states. Confirm Chrome's user-rebound
  command values, not only manifest defaults, are shown in Options.
- **Permissions and privacy:** manually compare every packaged permission, host,
  approved-site capture disclosure, debugger use, native messaging boundary,
  Managed Cloud endpoint, local storage record, and deletion behavior with
  `manifest.json`, `apps/extension/docs/threat-model.md`, the Store Privacy tab, and listing copy.

Record the Chrome version, OS, account/plan state, tagged commit, ZIP SHA-256,
Store item ID, and pass/fail evidence. A failure must be fixed and the entire
affected row repeated on the newly packaged artifact.

## State on 2026-12-12 (first read 2026-12-04)

Re-checked 2026-12-12 at `241fadb64b`: source is still 0.0.6 (`apps/extension/manifest.json:4`), the remote still has no `v-ext-*` tag above `v-ext-0.0.3`, and the store item and variables are as read on 2026-12-04 (not re-read). One thing changed: decision D-2026-12-09-10 (`docs/decisions/2026-12-09-extension-all-sites-at-install.md`, merged in PR #688) moved `http://*/*` and `https://*/*` into required `host_permissions`, so the narrowing option below is settled against and `EXT-CONTENT-SCRIPT-ALL-SITES-01` should be re-read against that decision. Decision D-2026-12-09-13 adds a gate: before the tag, run the runbook's update check (install the published 0.0.5, update to the candidate, confirm Chrome keeps it enabled with no new warning). The workload-identity re-bind is still an open founder action (`audit/decisions/founder-actions.md`, "[Release] Re-bind what trusts the old repository path").

The store item exists and is public at 0.0.5 (store listing read 2026-12-04; updated 2026-11-25).
The repository variables `CWS_EXTENSION_ID` and `CHROME_EXTENSION_PUBLIC_KEY` are set and the
`chrome-web-store` environment exists with the owner as required reviewer, administrator bypass off
and a `v-ext-*` tag policy (GitHub API, 2026-12-04). The live 0.0.5 was uploaded by hand, so no live
version has passed the gates above. Source is at 0.0.6. None of the release-evidence rows above has a
record for the live ZIP; sign-in with the store identity has never been seen
(EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01).

Two independent blockers stand in front of the tagged pipeline, and clearing the first does not clear
the second:

- **Google sign-in.** The workload-identity provider admits only the repository's old owner (read
  2026-12-03 with `gcloud`, not re-read since), so the next `v-ext-*` run fails at Google sign-in. The
  reading and the exact update command are recorded in `audit/decisions/founder-actions.md`, "[Release] Re-bind what trusts the old
  repository path", step 1 (founder action).
- **Store warning refused.** The only tagged run that reached the store, `v-ext-0.0.3` (run
  44929130411, 2026-11-21; `v-ext-0.0.2` failed source validation before submitting), passed Google sign-in and failed on the store's `:publish` call: HTTP 400 FAILED_PRECONDITION,
  reason MANUAL_CONFIRMATION_REQUIRED, warning BROAD_HOST_USAGE, because
  `apps/extension/scripts/publish-chrome-web-store.mjs` sends `blockOnWarnings: true`. The flag and
  the manifest's all-sites host declarations are unchanged since that tag
  (EXT-STORE-PUBLISH-BLOCKS-ON-WARNINGS-01, EXT-CONTENT-SCRIPT-ALL-SITES-01). It needs a decision:
  narrow the host declarations, or accept store warnings deliberately through a reviewed change to
  the pinned flag. Whether the store raises the warning again after the hand-uploaded 0.0.5 is
  unknown.

### Local rehearsal, 2026-12-04 (wave 8)

Not release evidence for any row above: nothing was tagged, uploaded or run against production.

- **Free journey on a local build.** Extension 0.0.6 built for a local compiled web server and the
  Clerk development instance, unpacked in Playwright Chromium 156, seeded Free account (decision
  E35): signed-out Sign in gate, sign-in through the web tab and the bridge page, a streamed Claude
  turn, the chat in the panel Recents and on the web, a web follow-up shown in the panel (on the
  build before this wave's fixes), Log out, and sign-in again all worked. At the Free limit the gate
  card was one line with the reset time and Upgrade only; the failed turn's own notice was not (the
  server's four-sentence copy, which also offers an own key, plus Retry, partly covered by the card
  at 420 px). The docked panel loaded after `chrome.sidePanel.open` but was driven as the same page
  in a tab; the toolbar button was not pressed; a Clerk sign-in ticket stood in for the password
  step. Records S3.01, S19.10, S18.28 and S86.09 pass, S74.03 and S10.28 partial, for chrome.
- **Fixed on the way.** Log out with a second extension page open (the welcome page, or the docked
  panel and a tab) ended on "Couldn't check your Cloud access" with the old greeting instead of
  Sign in: overlapping forced session reads failed each other in
  `apps/extension/src/features/cloud-bridge/clerkAuth.ts`. The inline notice of a turn refused at
  the Free limit now names the server's reset time (`resets_at`), as the gate card already did.
- **Package job.** Every step of the workflow's package job passed on the same tree with the
  repository's public production values, except the smoke test's Sync Host probe, which needs the
  production Clerk host and was blocked on purpose. The ZIP carries version 0.0.6, which is above
  the live 0.0.5, and its key derives `CWS_EXTENSION_ID` (`cmjndabmlffdjbjpkhdkofcaigjcegaa`).
  The remote has no `v-ext-*` tag above `v-ext-0.0.3` (`git ls-remote`, 2026-12-04), so 0.0.6 is
  the next tag; whether a 0.0.6 draft already sits in the store dashboard is unknown.

### Re-checked on 2026-12-04

These were open on 2026-11-11 and are closed now:

- The release scan's `dev-server-origin` rule no longer fails on the Desktop bridge address:
  `scripts/release/release-scan-allowlist.json` has a reviewed `http://localhost:8787` entry, and
  the scan passed on the packaged ZIP.
- The Sentry job has maps to upload: the production package build left 298 `*.map` files in
  `apps/extension/dist` (`vite.config.ts` builds production with hidden sourcemaps), and the ZIP
  still excludes them (`verify-package.mjs` passed).
- The store item, its identity variables, the protected environment and the live 0.0.5 exist
  (section above).
- `scripts/release/chrome-permissions-baseline.json` approves `optional_permissions:history`, and
  the baseline check passed. After the next version is approved, rewrite the baseline from the
  published manifest so the approval becomes part of what the item already holds.

### What is left before a tagged release can publish

Engineering:

1. Settle EXT-STORE-PUBLISH-BLOCKS-ON-WARNINGS-01. Narrowing the hosts is no longer on the table:
   D-2026-12-09-10 made all-sites access a required install-time permission. What remains is to
   accept the store's broad-host warning through a reviewed change to the pinned
   `blockOnWarnings: true` flag (`apps/extension/scripts/publish-chrome-web-store.mjs:184`,
   needs security-privacy-reviewer), or to submit by hand again. Until one lands, the tagged
   publish stops at the store.
2. Run the update check of D-2026-12-09-13, then push `v-ext-0.0.6` (or the next version) from the merged commit when the owner asks.
3. Run the release rows above on the tagged ZIP once production is ready (founder steps 2 to 4).

Founder:

1. Re-bind the workload-identity provider to the organization-owned repository
   (`audit/decisions/founder-actions.md`, "[Release] Re-bind what trusts the old repository
   path", step 1); without it the publish job fails at Google sign-in.
2. Confirm, or set, `chrome-extension://cmjndabmlffdjbjpkhdkofcaigjcegaa` in the production Clerk
   instance's allowed origins and in `CLERK_AUTHORIZED_PARTIES` on the production web deployment,
   keeping the web origin (runbook, "First submission" step 8); neither was read for this record. Without it, store installs appear signed in and every
   API call answers 401.
3. Deploy production web from a commit that carries this extension's web contracts, with
   `CWS_EXTENSION_ID` reaching the artifact renderer (runbook steps 9 and 12).
4. Review the Store listing and Privacy tabs against the packaged manifest (runbook step 10), then
   approve the `chrome-web-store` environment for the `v-ext-0.0.6` run after checking the ZIP
   name and SHA-256 the package job prints.
