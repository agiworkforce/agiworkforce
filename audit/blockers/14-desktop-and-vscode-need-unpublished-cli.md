# The published CLI is not yet safe to announce

Found by the code audit of `21d4395` on 2026-09-26; re-checked 2026-12-12 at `241fadb64b`. Delete this file after a CLI release that carries the never-run fixes (merged, not yet released) installs cleanly from `install.sh` and the CLI is announced, and mark S72.35 cli `done` in `audit/ledger/ecosystem-capability-ledger.jsonl`.

- **Done.** `v-cli-0.0.1` was published on 2026-11-21 by `release-cli.yml` (run 44937288716, tag push, green): six archives (macOS arm64 and x64, Linux arm64 and x64, Windows arm64 and x64) with a signed `SHA256SUMS` and a Sigstore bundle. The desktop installer bundles the CLI (`apps/desktop/electron/bundleBinaries.mjs`), local sessions run it (`apps/desktop/electron/runtime/developerSessionService.ts`), and the installer and updater accept only a signed manifest (`apps/web/public/install.sh`, `apps/cli/src/update_check.rs`).
- **Blocking.** The published 0.0.1 predates the fixes now on `origin/main`. Closed on main: a shell option before `-c` hiding the script from the never-run check (`f591148829`, PR #648, decision E33, which makes the floor a best-effort tripwire behind the default sandbox), and a shell comment hiding the next command (`d39e2257fb`, PR #671); both rows are gone from `audit/registers/known-flaws.md`. Source is at 0.0.11 (`apps/cli/Cargo.toml`), but the only tag is `v-cli-0.0.1` (`git ls-remote`, 2026-12-12) and the only GitHub release is that one, so no release carries the fixes. Until one does, 0.0.1 should not be announced. A candidate of 0.0.11 was built, scanned and installed on macOS on 2026-12-29. Still open in the CLI's checks: what is left of `CLI-NEVER-RUN-FLOOR-SPELLINGS-01` (High, best-effort floor); 26 plain spellings were closed on 2026-12-29.
- **Then.** Release the fixed version through `release-cli.yml` (`docs/runbooks/cli-release.md`; pushing the tag is the founder's call), smoke `install.sh` on macOS and Linux, record the runs with `pnpm evidence:record`, and only then announce the CLI. The site label no longer waits for that release: D-2026-12-01-11 marks the CLI available once it has been exercised in a real terminal against localhost, which records S72.10, S78.19 and S15.28 show. Read 2026-12-12: `SURFACE_STATUS.cli` is Available now on `origin/main` (`apps/web/lib/surface-status.ts:9`, from `131d10bdc9`). Whether production serves it yet is not read; the row `WEB-CLI-DISTRIBUTION-STATUS-COPY-01` still says main shows Coming soon and needs refreshing.
- **AGI Code 0.0.2 needs a CLI built from the 2026-12-13 tree (checked 2026-12-13).** The VS Code
  readiness effort (`docs/decisions/2026-12-13-vscode-readiness-decisions.md`,
  `agiworkforce-archive/2026-12-13-vscode-readiness/`) put its safety and capability fixes in the CLI:
  the command read scope with its ask rules (E56), project MCP approval, turn-attributed restore
  (E57), the read-only checkpoint diff, Stop handling, the token issuer binding and the skills budget.
  The VSIX built from this tree (b4) still runs on the published CLI 0.0.1: sign-in, an edit
  turn, the checkpoint list and Stop with a queued message work; Review changes falls back to a plain
  patch; restore and project MCP approval were not driven on 0.0.1; none of those CLI fixes apply. Release order: publish the CLI from this tree first (it reports 0.0.11), then raise
  `MINIMUM_SUPPORTED_RUNTIME_VERSION` in `packages/contracts/types/src/developer-session-versioning.ts`
  to that release in the same change that updates the desktop's bundled CLI (the constant is shared
  with Desktop and web observability) and the CLI line in `apps/extension-vscode/README.md`, then
  publish AGI Code 0.0.2.
- **A rewind that also reaches the account needs that CLI too (2026-12-25).** VS Code and the desktop
  app now say that a rewind removes messages from the account. The CLI does the removing, and the
  published 0.0.1 does not, so raise `MINIMUM_SUPPORTED_RUNTIME_VERSION` to the first release with it
  before either app ships the new sentence.
- **Not yet proven.** No runtime evidence record exists for the published release or for `install.sh` on any platform; the CLI records that exist ran local builds on macOS arm64 (S72.10, S78.19 and S15.28, 2026-12-04 and 2026-12-05, `audit/ledger/verification-records.jsonl`). The release smoke in `release-cli.yml` sets `smoke: false` for three of the six archives (`.github/workflows/release-cli.yml`, re-read 2026-12-12), macOS x64, Linux arm64 and Windows arm64, and no record shows any of the three run on real hardware (`WEB-CLI-ARCHIVE-SMOKE-COVERAGE-01`); the smoke starts only macOS arm64, Linux x64 and Windows x64.
