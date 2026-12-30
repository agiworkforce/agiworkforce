# AGI Desktop and the CLI are signed on the Mac and delivered by Cloudflare

Status: Current
Owner: Founder
Last updated: 2026-12-30

On 2026-12-30 the founder asked for a signed Desktop app for users, and for updates "through cloudflare and
not through github, same for cli".

- **D-2026-12-30-01 GitHub builds and checks; the owner's Mac signs; Cloudflare delivers.** No GitHub release
  is made for AGI Desktop or the CLI any more, and no key that signs or publishes them is on GitHub. AGI
  Desktop is built, signed, checked by Apple and published by
  `scripts/release/publish-desktop-mac-local.sh`. GitHub builds the CLI's six archives from the tag, because
  Windows and Linux programs need their own systems, and `scripts/release/publish-cli-local.sh` signs and
  publishes them. The macOS programs in them carry the company's Developer ID signature, which 0.0.1 did not.
  Files and updates come from `downloads.agiworkforce.com`, the store
  `docs/runbooks/private-repository.md` describes.

## Why this way

- A private repository on GitHub's Free plan answers 404 for its releases and gives no environment secrets to a
  job (D-2026-12-25-02), so the old path would have ended with the switch.
- Installed CLIs need no new version for it: they take each download link from the website's release feed, and
  they trust the same signing key as before.
- `install.sh` keeps both signatures. Sigstore's is made by the `attest` job of `release-cli.yml`, which refuses
  a list that the pinned release key did not sign.

- The keys a script reads are keychain entries that trust no program, so macOS asks the owner at each release.
  Otherwise any program of the account, an installed package or an agent, could take the key that every installed
  CLI trusts without anyone noticing.
- A withdrawn version stays withdrawn. Running its release again would otherwise offer the bad build once more.

## What this changes

- `release-desktop-cloud.yml` is removed. It published in the run that built, and would have raced the Mac.
- D-2026-12-24-08 (downloads leave GitHub before the repository goes private) stands; this names the only path.
- The retained Tauri workflows are off and unchanged. If that app is released, it follows this decision too.
