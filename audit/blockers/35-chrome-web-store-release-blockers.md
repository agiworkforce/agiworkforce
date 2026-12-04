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

## State on 2026-12-04

The store item exists and is public at 0.0.5 (store listing read 2026-12-04; updated 2026-11-25).
The repository variables `CWS_EXTENSION_ID` and `CHROME_EXTENSION_PUBLIC_KEY` are set and the
`chrome-web-store` environment exists with two protection rules (GitHub API, 2026-12-04). The live
0.0.5 was uploaded by hand: the tagged workflow's store submit for `v-ext-0.0.3` returned HTTP 400
"Validation", so no live version has passed the gates above. Source is at 0.0.6. None of the
release-evidence rows above has a record for the live ZIP; sign-in with the store identity has never
been seen (EXT-CRX-KEY). The 2026-12-04 release discovery also reports that Google workload
identity is still bound to the repository's old owner path after the move to the `agiworkforce`
organization, which would block the tagged pipeline until the founder re-binds it (from the GitHub
side only; the Google configuration was not read). The items below were read on 2026-11-11 and are not re-checked; the store-item item
is superseded by this section.

## Open before the first submission

Read on 2026-11-11 against the working tree. The owner steps, in order, are
"First submission" in `docs/runbooks/chrome-web-store-publish.md`.

- **Release scan refuses the desktop bridge address.** The bundle ships
  `http://localhost:8787` (`DEFAULT_AGI_BRIDGE_URL` in
  `apps/extension/src/background/policy.ts`; port 8787 is
  `BROWSER_BRIDGE_DEFAULT_PORT` in `packages/contracts/types/src/browser-bridge.ts`),
  and the `dev-server-origin` rule in `scripts/lib/rollout/artifact-scan.mjs`
  lists port 8787, so the workflow step "Scan the packaged extension for secrets
  and dev endpoints" fails on every build today. Needs a reviewed entry in
  `scripts/release/release-scan-allowlist.json` stating the value is the
  loopback Desktop bridge, or a narrower rule.
- **Sentry step fails when Sentry is configured.** `apps/extension/vite.config.ts`
  builds production without sourcemaps (`sourcemap: mode !== 'production'`),
  and the workflow's Sentry step exits 1 when `SENTRY_AUTH_TOKEN`,
  `SENTRY_ORG` and `SENTRY_PROJECT_CHROME_EXTENSION` are set but no `*.map`
  exists. Hidden production maps (excluded from the ZIP already) would satisfy
  it. With those values unset the step warns and passes.
- **Store item and identity.** No item, no `CWS_EXTENSION_ID`, no
  `CHROME_EXTENSION_PUBLIC_KEY`, no Clerk repository variables and no protected
  `chrome-web-store` environment exist (lead, 2026-11-11). The first-draft
  package (`prepare-package.mjs --first-draft`, `verify-package.mjs --first-draft`)
  creates the item without a key.
- **First store version.** Source is `0.0.1`; the first-draft upload carries it,
  so the first tagged release must be higher.
- **Listing images.** The store needs the 128x128 icon and at least one
  1280x800 or 640x400 screenshot; the listing document's "Store assets" names
  them.
- **Permission baseline.** `scripts/release/chrome-permissions-baseline.json`
  approves `optional_permissions:history`, which the manifest gained after the
  baseline was written; rewrite the baseline from the published manifest after
  the first approval.
