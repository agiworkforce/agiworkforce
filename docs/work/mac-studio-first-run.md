# First run on the Mac Studio

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-29

What only the founder's Mac Studio can do, because it needs macOS, `.env.local`, real accounts or
more power than the cloud container had. Work through it from the top. Delete an item in the commit
that settles it, move a fault you find to `audit/registers/known-flaws.md`, and delete this file when
it is empty.

## Rules for this work

- Read `AGENTS.md` first. Commits carry only the owner's name.
- Do these only when the founder asks for them in that session: a production deploy or migration, a
  change of DNS, of the live address or of Vercel's schedule, anything in Stripe's live mode, a store
  submission, a message to anyone, anything that costs money.
- `docs/MAC_STUDIO_SETUP.md` is the one list of steps for the machine and the server on it. Steps
  marked "You" are the founder's. Nothing in it has run on a Mac: stop at the first thing that
  differs, fix it at its owner and correct the document in the same commit.
- The server runs in a Mac account of its own, AGI Server (`docs/MAC_STUDIO_SETUP.md`, step 1). No agent signs in there:
  the founder runs section 1's steps for the server, and an agent reads what they paste.
- The live database is paused until about 2027-01-01. Before that, test on local data only.

## 1. The machine and the server

1. Follow `docs/MAC_STUDIO_SETUP.md`, steps 1 to 7. They end with "the database is empty". Steps 8,
   10, 11 and 12 wait for the live database.
2. Measure `docker stats` inside the live machine during a long chat, a file upload and a backup.
   Correct `share_memory` in `infrastructure/self-host/host.sh` and the memory line in
   `docs/runbooks/self-host.md`.
3. In Cloudflare, the lock and the lifecycle rule of `agi-backups` name the prefix `backups/` only,
   never the whole bucket: `erasures/` must stay writable and must not expire.
4. After the first two real backups read `live.sh check`. It gives the oldest backup's age and says
   nothing of a cut listing, a foreign file or a small backup. If it does, the real storage answers
   differently from our stand-in: fix `scripts/lib/object-store.mjs` first.
5. Rehearse the restore once before the switch: `live.sh recover`, then `live.sh migrate <commit>` and `live.sh update <commit>`. It
   stays shut until deleted accounts are gone and then says "The product is open". Its scheduled jobs must still wait.
6. Break a version on purpose once and check that the old one returns. Restart with
   `sudo fdesetup authrestart` and check that the product returns without a login.

## 2. Everything that needs `.env.local`

1. The whole suites on this machine: web, phone, both extensions, packages, Desktop, and
   `cargo test --workspace`. Eleven tests of the command line need `bwrap` or a normal user and could
   not pass in the container; the sandbox tests of macOS have never run.
2. `docs/qa/README.md`, then every document it lists, in the order of `docs/qa/INDEX.md`. Nobody has
   run a step yet, so each flow says "First run: to confirm". Record results as the README says.
   Needed accounts: the seeded ones (`pnpm dev:accounts`), a Todoist test account, and the GitHub
   account `agi-qa-test` with the repository `agi-qa-sandbox`.
3. The signed-in journeys nobody has seen since the December changes: side chat, tabs and settings in
   Desktop, unsent words after a session ran out, the upgrade page, the delete question.
4. Stripe in test mode: buy $10 of credits on a Free account, spend it, refund it, dispute it, read
   the reminder before it expires; upgrade a plan and compare the charge with the page.
5. The command line with real keys: an address of one's own for a built-in provider, one model each of
   NVIDIA, Perplexity and Ollama Cloud, and one sentence of dictation from a build with the `voice`
   feature, whose change was never compiled.
6. The evaluation gate of prompt `chat.system@41`, then its pin.
7. Free turns, measured before 2027-01-01: is an allowance of 50 credits a day enough for a first hour
   of normal chat with one file? Calculated: 6 to 18 credits, at worst 39 to 59.
8. Load, never against the live service: `tools/load-test` (chat-streaming, search, durable-runs)
   against a copy of the self-hosted setup. Goal: 100 answers streaming at once, 100 messages a
   minute, two web servers. Record it with `pnpm evidence:record`.
9. [ ] Before going live, and only after the founder says yes: make one short clip in the web chat with
       each video model the composer lists (it lists those the server has a key for). At the shortest and
       smallest setting, by the catalog's prices of 2026-12-25, the three cost about $0.21, $0.41 and
       $1.01, together $1.63. A model that does not deliver gets `"availability": "unavailable"`
       in `packages/ai/model-registry/catalog/models.curation.json`, then `pnpm sync:models`: that is the
       switch, for the app and the site alike. If none delivers, all are switched off and
       `apps/web/lib/served-capabilities.ts` answers `none`, so the site says "Not available at the
       moment". Correct `VIDEO-VEO-SLOTS-SHUTDOWN-2026-10-22` with the result.

## 3. The apps on macOS

1. AGI Desktop: build, sign, notarize, open, run a real task, update from one version to the next
   (`scripts/release/publish-desktop-mac-local.sh --save-keys` once, then a tagged version).
2. The phone app in the iOS simulator and the Android emulator; the Swift and Kotlin builds.
3. The command line: `docs/runbooks/private-repository.md`, "Releases without GitHub's secrets", says
   how to split the signing job of `release-cli.yml`. The released version is older than the trust and
   address fixes, so a new release matters.

## 4. AGI Code inside AGI Desktop

Design and limits: "AGI Code view" in `docs/architecture/desktop.md`. Code:
`apps/desktop/electron/agiCode`. It is off by default.

`CODE` is the AGI Code repository (`~/agi-code`; `docs/MAC_STUDIO_SETUP.md` says how it gets to the
Mac), `AGI` is this one. AGI Code needs Node 26.15.1 exactly.

1. AGI Code itself for arm64: follow `MAC-BUILD.md` in its repository, first the unsigned archive for a
   trial. Done on 2026-12-29, unsigned: it builds, starts and works inside an unpackaged AGI Desktop.
2. Packaging, none of it written yet:
   - `apps/desktop/electron/bundleBinaries.mjs`: unpack the archive to `electron/dist/bin/<arch>/agi-code`, and rename its program from `t3` to `agi-code-server` (`.exe` on Windows). `agiCode/program.ts` looks for `Resources/agi-code/agi-code-server`.
   - `apps/desktop/electron-builder.yml`, under `extraResources`: `- from: electron/dist/bin/${arch}/agi-code` with `to: agi-code`.
   - Sign every Mach-O file under `Resources/agi-code` with our identity, hardened runtime and timestamp. AGI Code's own archive script already signs its files with its entitlements (`MAC-BUILD.md`) when it is given an identity; keep those entitlements if electron-builder signs them again. `verifyReleaseArtifact.mjs` must fail on any unsigned file there.
   - Build Desktop with it for arm64, on this Mac only: `cd AGI && pnpm install --frozen-lockfile && cd apps/desktop && pnpm run dist:electron --mac --arm64 --publish never`. `beforePack` builds `agi` with cargo and the input helper with swiftc by itself. The app is in `apps/desktop/release/mac-arm64`.
   - The release build is `scripts/release/build-desktop-mac-local.sh <version>`, from a clean commit, with the certificate in the login keychain and `~/.agi-release/notary.env` (mode 600). It always makes arm64 and x64, so the x64 archive of step 1 must be in place too. It publishes nothing.
   - Check: `find "AGI Desktop.app/Contents/Resources/agi-code" -type f -exec sh -c 'file -b "$1" | grep -q Mach-O && ! codesign --verify --strict "$1" && echo "$1"' _ {} \;` prints nothing. Then `spctl -a -vv "AGI Desktop.app"` and `xcrun stapler validate "AGI Desktop.app"`.
   - `runAsNode` stays false: `npx @electron/fuses read --app "AGI Desktop.app"`.
   - Licence notices: AGI Code's THIRD_PARTY file, with the LGPL texts and source links, goes beside ours.
   - `pnpm check:desktop-release-integrity && pnpm --filter @agiworkforce/desktop check:release-binary && pnpm --filter @agiworkforce/desktop check:no-devtools`
3. The same acceptance run as on Linux, on macOS and Windows. macOS, unpackaged, passes since 2026-12-29:
   43 checks with the real server and 48 with the stand-in.
   - `cd AGI/apps/desktop && pnpm build:electron && node electron/agiCode/__tests__/agi-code-acceptance.mjs --pictures /tmp/agi-code`
   - With the real server: put `AGI_DESKTOP_CODE_SERVER=<absolute path to agi-code-server>` in front.
4. By hand in the built, signed app, on macOS, Windows and Linux:
   - New install: turn AGI Code on in Settings, open a folder, run a turn, approve a write, decline one.
   - The whole journey, signed in through the web app. Seen on macOS on 2026-12-29 in the unpackaged app with a local website and a test account: turn it on, add a folder, trust it, a change shown and allowed, a command allowed, a change refused, Home and back, quit during a turn with both answers, `kill -9` during a turn, an unsent message after a restart, and turn it off. Still open: the signed app and the live address. From source: `cd AGI && pnpm --filter @agiworkforce/web dev`, then in `AGI/apps/desktop`: `AGI_CLOUD_APP_ORIGIN=http://localhost:3000 AGI_DESKTOP_CODE_SERVER=<the unpacked folder>/t3 pnpm run dev:electron`. A packaged app ignores both and opens the live address, so do it there again once the live service answers. Sign in, open Settings, Desktop, turn on "AGI Code" and confirm. Open Code in the sidebar: a start line shows, then AGI Code, in light and in dark. Press F6 to go into it and back. Open Chat and Code again: the same thread. Choose "Earlier sessions": the old sessions read as before. Turn the setting off: the Code tab is the old one.
   - The view has no microphone, so its microphone button is not there, and Settings, Voice says that dictation works in a browser. Open the same AGI Code in Chrome and dictate one sentence.
   - Quit during a turn: Cancel keeps it, Quit stops it, and the history is there after a restart.
   - End Desktop by force during a turn (`kill -9`, or Task Manager). `pgrep -fl agi-code-server` must be empty within 10 seconds.
   - Update from one version to the next with threads in place; then open the older version and read what it says about the newer database.
   - AGI Code's own app and Desktop open together: the tab says so and opens the app. Quit the app, press Try again.
   - Offline, with a local model. Sleep and wake during a turn. A firewall or security program that blocks the port.
   - Signed out, signed in, and signed in to another account than the terminal's `agi` (`agi status`).
   - VoiceOver and Narrator through the view, Tab from the page into it and back, zoom, dark and light, two windows.
   - macOS log out and Windows shut down while AGI Code runs and is idle: the system must not be held up for more than a few seconds.
5. Only when 4 is clean on all three: ask the founder before the setting's default changes.

## 5. When the live database answers again

1. Release order: migration 0488 before the code that uses it. Pay per use stays switched off until
   the founder opens it.
2. Bought credits that a plan call may have taken: the released settlement (0415) could charge a call
   that went over the month against credits the person had bought, even with extra usage off. 0488
   ends it. Read only: list the accounts with a paid plan whose bought credits fell through a
   `managed_usage_finalization` while `usage_credits_enabled` was false, with the amounts. Giving
   credits back is the founder's decision.
3. Stripe: check that nobody subscribes to the old Basic plan; archiving `agi_basic_monthly` needs the
   founder's yes.
4. The switch for the final deletion of soft-deleted data, and the notice to business customers about
   the new host.

## 6. The founder's own actions

- Four credentials from 2026-12-04 to rotate (GitHub, Cloudflare, the Apple app password, the Desktop
  update key): `audit/decisions/founder-actions.md`.
- Cloudflare: the bucket for downloads at `downloads.agiworkforce.com` with one token for it alone.
- A Better Stack account for the outside check of the live address.
- Continuous checks on this Mac: `scripts/ci-mac-runner.sh check`, `prepare`, `connect`, only after
  the repository is private, then the variable `AGI_RUNNERS=own`.
- The full history was scanned for keys on 2026-12-25 (22,309 commits, 18 kinds). One was real, of a
  service the founder no longer has; the other findings are samples.
