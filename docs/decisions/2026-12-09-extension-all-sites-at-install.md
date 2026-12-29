# The Chrome extension holds all-sites access from install

Status: Current
Owner: Founder
Last updated: 2026-12-09

The founder's direction of 2026-12-09 on how the Chrome extension asks for access to websites, and
the engineering rules that keep that access safe. Until this record, the extension held all-sites
access as an optional permission and asked Chrome for it site by site or once from a card, and a
task that moved to another page or site stopped with a permission error.

The founder's words, 2026-12-09: "I want a dramatically less restrictive permission experience."
"Request the broadest reasonable Chrome permissions during initial installation or onboarding,
rather than repeatedly asking users while executing tasks." "Persist granted permissions and avoid
requesting the same permission repeatedly." "Do not interrupt workflows with confirmation dialogs
for routine, reversible browser actions." "Do not claim that Chrome-required installation warnings
or operating-system security restrictions can be bypassed."

Read for this record on 2026-12-09: Chrome's extension documentation on declaring permissions
(`developer.chrome.com/docs/extensions/develop/concepts/declare-permissions`: a match pattern in
`host_permissions` and one in `content_scripts.matches` each can trigger a warning) and on
permission warnings (`.../concepts/permission-warnings`: an update that adds a warning-triggering
permission is disabled until the person accepts it). The `debugger` permission is listed with the
same all-websites warning (`.../reference/permissions-list`).

## Decisions

- **D-2026-12-09-10 Every http and https site is a required host permission.** `http://*/*` and
  `https://*/*` move from `optional_host_permissions` to `host_permissions`, so Chrome grants them
  when the extension is installed and the extension does not ask Chrome for them again. If the
  person later turns Site access off or limits it in `chrome://extensions`, the panel says so and
  offers one button, Allow all websites. `<all_urls>` is not used: it also covers `file:`
  addresses, and the release guard always refuses it. The guard refuses `http://*/*` and
  `https://*/*` in `host_permissions` unless `scripts/release/chrome-permissions-baseline.json`
  lists them under `install_time_blanket_hosts` (which carries this record's path; the guard reads
  the hosts, not the path) and approves them as `host_permissions:` entries for the release that adds
  them.
- **D-2026-12-09-11 Holding the permission is not consent to read.** After sign-in, nothing on a page
  is read or sent until the person presses Continue on the first-run card, or Allow all websites
  when Chrome's access was limited. Not now leaves it unanswered, and asking about "this page" shows
  the card again. The approval is kept until sign-out, an account switch or Chrome's access being
  removed; after it an ordinary site needs no further prompt. This is the product's own gate;
  Chrome's install dialog is not treated as that consent.
- **D-2026-12-09-12 What still asks, and what never happens.** (What Auto asks before is replaced by
  D-2026-12-12-02 in `2026-12-12-extension-autonomous-auto.md`; the rest stands.) A sensitive site (a listed banking,
  health, identity-provider or password-manager brand, or a host named for one) and a local address
  (loopback, private network, single-label names) are approved once per site; the all-sites
  approval never covers them. A site the person blocked, or the organization's policy denies, stops
  the task and names the rule, and the product's own account and sign-in pages are handed to the
  person. In a browser task, a move to another site made by the person, not the agent, pauses with
  "Continue on <site>?". A form the person asks to submit is sent after one confirmation that names
  the action and the site; other consequential steps (sending, deleting, accepting terms, uploads)
  still ask, a purchase is never completed, and in YOLO consequential steps are left for the person.
  The agent never types a password, a card number, a security code, a one-time code or a government
  identifier, and types a sign-in username or email only after one confirmation. A download the
  person's own words did not ask for asks first; one they asked for proceeds, except a file type that
  can run code, which asks anyway. Text on a page never grants any of this.
  Amended 2026-12-29: no answer never saves the file. A page's download that Chrome would finish by
  itself is cancelled before Chrome stops waiting for its name (about 12 of 15 seconds) and whenever
  the question ends without an answer; the card stays open, and a later yes fetches the same address
  again under the same block rules, or tells the person to press the button again where that cannot
  be done (a file made in the page, a posted form). A large file still coming in stays paused.
  The late yes covers the file the card named: one that comes back under another name, from another
  site or as another kind of file is asked about again. A download that a page the person has open
  outside the task started is their own: only a blocked site ends it.
- **D-2026-12-09-13 The release that makes this change is gated on an update test.** Source at
  0.0.5 (commit `57a7e61f0b`) and at `v-ext-0.0.3` already matches every http and https site in its
  content script and holds `debugger`, so by Chrome's documented rule the warning should not change
  and the update should not be disabled. That is a reading of the documentation and of the source,
  not an observation: 0.0.5 was uploaded by hand and its ZIP is not in the repository. Before the
  release tag is pushed (the tag starts the upload), the runbook's update check installs the
  published 0.0.5, updates it to the candidate, and confirms that Chrome keeps the extension enabled
  and shows no new warning. If Chrome disables it, the change does not ship as an update without
  the founder's word.

## Where this is enforced

- The manifest and baseline: `apps/extension/manifest.json`,
  `scripts/release/chrome-permissions-baseline.json`.
- The release guard: `scripts/lib/rollout/chrome-manifest.mjs` and
  `scripts/release/check-chrome-permissions.mjs`.
- Site classes, the all-sites approval, task navigation and tab rules:
  `apps/extension/src/features/computer-use/` (`siteAccess.ts`, `hostClass.ts`,
  `browserControlConsent.ts`, `taskNavigation.ts`, `approvalPolicy.ts`, `askBeforeActing.ts`) and
  `apps/extension/src/features/side-panel/otherTabs.ts`; the behaviour is described in
  `apps/extension/docs/threat-model.md`.
- The update check: `docs/runbooks/chrome-web-store-publish.md`, "Update check".

## Going back

Move the two patterns back to `optional_host_permissions` and remove `install_time_blanket_hosts`
and the two `host_permissions:` approvals from the baseline. A user who already updated may keep the
grant, so a rollback release must not rely on it being gone; whether Chrome keeps it was not
verified.
