# AGI Desktop (Electron) has never been released

Opened 2026-12-04 (wave 7) after the first Free-plan run of the desktop shell on a local build. Delete
this file when a signed, notarized `v-cloud-desktop-<version>` release is published, installs on a
Mac that did not build it, passes the Free journey below on that installed build, and
`SURFACE_STATUS.desktop` in `apps/web/lib/surface-status.ts` says "Available now". The installer compiles the `agi` CLI from
the tagged commit (`apps/desktop/electron/bundleBinaries.mjs`), so the tag must carry the CLI
fixes that blocker [14](14-desktop-and-vscode-need-unpublished-cli.md) waits on.

Re-checked 2026-12-12 at `241fadb64b`: nothing in this file has changed. No `v-cloud-desktop-*` tag or release exists (`git ls-remote`, `gh release list`), `SURFACE_STATUS.desktop` is still "Coming soon" (`apps/web/lib/surface-status.ts:8`), `productName` is `AGI Desktop` (`apps/desktop/electron-builder.yml:12`), `RELEASE-TAG-PROBE-RUNBOOK-CONFLICT-01` is still a row in `audit/registers/known-flaws.md`, and `audit/registers/release-classification.csv` holds only 3 `DESKTOP-*` rows. The only desktop change since is the CLI fix merged for blocker 14, which the tag must still carry as part of a released CLI floor.

## What is proven (2026-12-04, local builds only)

- **The Free journey works in the unpackaged shell** against a local compiled web build:
  signed-out screen, Continue in browser, sign-in as the seeded Free account in a separate
  browser, the `agiworkforce-cloud` sign-in link delivered through the shell's `open-url`
  handler, a streamed answer from the Free picker's Anthropic model, the chat in Recents and the
  session intact after a graceful quit and relaunch, the Free limit refusal in plain words with
  Upgrade only, Settings, Usage with Upgrade only, Log out back to the shell's sign-in screen that
  survives a relaunch. Records (surface `desktop`, `audit/ledger/verification-records.jsonl`):
  S17.02, S5.10, S10.28, S4.39 and S86.09 pass; S70.01 and S81.02 partial (the OS never routed
  the link; no locked model or paid tool was tried); S70.30 blocked (no navigation link or
  notification click was sent).
- **Not proven then:** a packaged, signed or installed build and any production check. Steps 3 to 5 say what was
  proven on 2026-12-30.

## Engineering steps, in order

1. **Ship the app under its decided name.** Done in wave 9 (2026-12-04): `PRODUCT_NAMES` holds
   the AGI-prefixed names of D-2026-12-02-15, `electron-builder.yml` says `productName: AGI
Desktop`, and an unsigned arm64 `--dir` package is `AGI Desktop.app` with executable
   `Contents/MacOS/AGI Desktop`, bundle id `com.agiworkforce.desktop.cloud` and the
   `agiworkforce-cloud` scheme, the names the release script and `verify-desktop-candidate.yml`
   check. The data folder stays `AGI Cloud`. Not yet run: the signed build through
   `verify-desktop-mac-release.sh` (step 3).
2. **Close the release-blocking desktop rows** in `audit/registers/known-flaws.md`:
   the browser handoff of `/login/verify` was seen twice in a packaged app on 2026-12-29. Left: classify the Critical and High `DESKTOP-*` rows whose
   cited code is the retained Tauri renderer, which the Electron window never shows, in
   `audit/registers/release-classification.csv`.
3. **Build the candidate without publishing it.** A published file is never replaced
   (`docs/runbooks/desktop-electron-macos-release.md`). Build the candidate on the founder's Mac
   with `scripts/release/build-desktop-mac-local.sh <version>` from a clean checkout of the commit
   to be tagged (signing prerequisites: founder step 1); it signs, notarizes and verifies and
   publishes nothing. The script empties `apps/desktop/release` at start, so copy each build out
   before the next. Build `<version>-rc.1` first and `<version>` second: the second build's files
   are the ones accepted and later uploaded. Publishing an `-rc.N` version puts it on the downloads
   address as a prerelease, ignored by the stable feed but not private.
   Rehearsed unsigned on 2026-12-30 on the Mac Studio (`0.0.1-rc.0`, seven and a half minutes): installers and
   archives for both Mac kinds are made, 501 MB together, each with programs of its own kind.
   Signed on 2026-12-30: `0.0.1-rc.1` and `0.0.1-rc.2`, both kinds, five and a half minutes each, signed as
   `D2PR62RLT4` and accepted by Apple. The build's last check had to be repaired first
   (`scripts/release/verify-cli-protocol-handshake.mjs`); `rc.2` went through from start to end.

4. **Accept the packaged builds.** On Apple silicon, install the `<version>-rc.1` app under a
   temporary folder whose name starts with `agi-`, then run, with `AGI_ACCEPTANCE_OUTPUT_DIR` set:

   ```sh
   node apps/desktop/electron/__tests__/packaged-acceptance.mjs "<that AGI Desktop.app>" \
     --update-zip "<the <version> arm64 zip>" --update-version <version>
   ```

   Done on 2026-12-30 for Apple silicon with `rc.1` and `rc.2`: `rc.1` found, downloaded and installed `rc.2` after a
   quit and kept its settings, the updated app passed again, and an `rc.2` signed by nobody was refused. Open: the
   same with `<version>`, and Intel, which the Mac Studio cannot run without Rosetta.

   It checks the signature, Gatekeeper and the notarization ticket, and that the shell
   downloads, verifies and installs the signed update after a normal quit. Run it once more without the update options on the
   `<version>` app itself. For Intel, `verify-desktop-candidate.yml` runs the same acceptance on
   `macos-26-intel` against an x64 zip held in an unpublished draft release and named in
   `releaseContinuation.intelCandidate` of `audit/ledger/claude-desktop-implementation.json`.

5. **Run the Free journey on the installed candidate.** Done on 2026-12-30 with `0.0.1-rc.1` in Applications: the
   sign-in screen, Continue in browser, the link macOS hands back to the app, an answer from Claude, quit, the same
   data opened by `rc.2` with the session and the chat kept, Usage, Log out. The default browser opened the page; a
   test browser finished the sign-in there. On the live site only the signed-out start was looked at. Repeat it with
   `<version>`, and add the Free limit's refusal.
   How: `HOME` and `CFFIXED_USER_HOME` at an empty folder with a keychain of its own (`prepareProfile` in
   `packaged-acceptance.mjs`), `--agi-cloud-app-origin=` at a local server, and `VITE_CLERK_PUBLISHABLE_KEY` with the
   test instance's key, without which the app refuses the test sign-in service and says "Can't reach AGI".
6. **After publication**, set `SURFACE_STATUS.desktop` to "Available now" with its test, and
   check `/api/download?platform=mac&app=cloud` and the update feed answer with the new release.

## Founder steps

1. **Give the Mac Studio its keys.** Done on 2026-12-30. The app is signed there and nowhere else
   (D-2026-12-30-01).
2. **Say publish.** An agent then tags the accepted commit and runs
   `scripts/release/publish-desktop-mac-local.sh <version>`, which sends the accepted files to the downloads
   address (`docs/runbooks/desktop-electron-macos-release.md`).
3. **Order the production deploy** that marks Desktop available, after engineering step 5.
