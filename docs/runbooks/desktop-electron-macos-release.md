# AGI Desktop macOS Release Runbook

Status: Current
Owner: Platform lead
Last updated: 2026-12-30

The defect gate was added on 2026-12-26. The rest was last read on
2026-12-12.

How to build, sign, notarize and verify the public AGI Desktop (Electron)
installers for macOS. The retained Tauri app has its own procedure in
`desktop-macos-release.md`; never mix the two tag or asset namespaces.

## What a release contains

- Two DMG installers and two ZIP update archives, one each for Apple silicon
  (arm64) and Intel (x64), named `AGI-Cloud-<version>-<arch>.<ext>`.
- Each app is signed with `Developer ID Application: AGI AUTOMATION LLC (D2PR62RLT4)`
  with the hardened runtime, notarized, and stapled. Each DMG is notarized and
  stapled on its own.
- `SHA256SUMS` for every installer and archive, which `/api/download/checksums`
  serves.

## Release from this Mac

This is the only way AGI Desktop is released (D-2026-12-30-01). GitHub holds no key and publishes
nothing; files and updates come from the downloads address on Cloudflare.

Before a public release, `node scripts/check-audit-progress.mjs` must show no release-blocking row for this app
(`docs/standards/qa-governance.md`, section 16).

One-time setup, complete on the Mac Studio since 2026-12-30. `scripts/release/mac-release.sh check` says what is
missing and changes nothing:

1. The certificate: in Xcode, **Settings**, **Accounts**, AGI AUTOMATION LLC, **Manage Certificates**,
   **+**, **Developer ID Application**. Only the account holder can make it; anyone else gets
   "Communication with Apple failed". From a Mac that has it: Keychain Access, **My Certificates**, export it
   as a `.p12` with a password and open that file on the new Mac. A `.cer` file lacks the private key.
   At the first build macOS asks whether **codesign** may use the key. **Allow** is asked again for every
   program in the app, dozens of times. **Always Allow** is asked once, and from then on any program
   of this Mac account can sign as the company without a question. The founder chose it on 2026-12-30;
   it holds for this certificate only, not for the store's key below.
2. Apple's checking key: `scripts/release/mac-release.sh notary <AuthKey file> <key id> <issuer id>`
   with an App Store Connect API key. It tries the key with Apple before it keeps it. The issuer id stands
   above the list of keys in App Store Connect, **Users and Access**, **Integrations**.
3. The downloads store's key: `scripts/release/mac-release.sh store`
   (`docs/runbooks/private-repository.md`, Part 1). The keychain entry trusts no program, so macOS asks
   you for it at each release: choose **Allow**, never **Always Allow**.
4. Optional, for crash reports of the CLI inside the app: a line `AGI_CLI_SENTRY_DSN=<address>` in
   `~/.agi-release/notary.env`. Without it the build warns, and that CLI sends none.

To put AGI Code into the apps, build and sign its archives for arm64 and x64 first and name their folder in
`AGI_CODE_ARCHIVE_DIR` (`docs/architecture/desktop.md`, "In a build of the app"). Without it the apps carry none.

Each release, from a clean checkout of the commit being released, on an Apple
silicon Mac:

```bash
scripts/release/build-desktop-mac-local.sh 1.0.0
```

That builds, signs, has Apple check and verifies both architectures
(`scripts/release/verify-desktop-mac-release.sh`) and publishes nothing; the files stay in the desktop
app's build output folder. Use it for a build to try. To publish, tag the commit on `main`:

```bash
git tag v-cloud-desktop-1.0.0 && git push origin v-cloud-desktop-1.0.0
scripts/release/publish-desktop-mac-local.sh 1.0.0
```

It refuses a commit that is not on `origin/main` or not tagged and a Mac that lacks a key, runs the
desktop checks and the build above, compares every file with `SHA256SUMS`, uploads, reads each file
back, and offers the version last. If it stops during the upload, run it again: it compares the files of
the same build with `SHA256SUMS`, verifies them and sends the rest. Installed copies look for a newer version every day and install it after a
restart; the person's Mac checks Apple's signature, the notarization and the updater's own check.

To stop offering a version: `scripts/release/mac-release.sh withdraw v-cloud-desktop-1.0.0`. Its files
stay, and copies that already have it are not changed; publish a higher version for those. A withdrawn
version is never offered again.

## After a release

1. On a Mac that did not build it, download the published DMG, install, and run
   `codesign --verify --deep --strict --verbose=2`, `spctl --assess --type execute --verbose=4`
   and `xcrun stapler validate` against the installed app.
2. Launch from Finder, sign in, and check that an update check reports the new
   version.
3. Never replace a published file in place. Fix forward with a higher version.
