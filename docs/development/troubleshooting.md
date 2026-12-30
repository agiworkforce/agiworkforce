# Troubleshooting

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

The Vitest entry was checked against the package manifests on 2026-12-26 and the entry about the phone app's tests was
added on 2026-12-27; the other entries were last read on 2026-12-20.

Symptoms whose cause is not where the error points. Each entry names what to
check first, so the usual half hour of chasing the wrong layer is skipped.

This file does not restate the validation rules; those are `AGENTS.md` section 12. It holds the traps behind them.

## Validation traps

**A guard failed beside others in `pnpm check:llm-operability`.**
`scripts/run-guard-chain.mjs` runs four at a time (`AGI_GUARD_CONCURRENCY` to
change it) and lists every failure at its end; a guard that fails beside others
counts as green only if it then passes alone. Run the single guard to diagnose.

**A guard needs more than it looks like.** Some run cargo or jest
(`check:trust-boundaries` does both). Read a check's command in `package.json`
before running it on a loaded machine.

**`commitlint` rejects a subject that looks lowercase.** It rejects any capitalised
token in the subject, filenames included; put those in the body.

**A priority tier exits 1 having run nothing.** Tiers match a token against
`apps/*/__tests__` paths, and a tier matching nothing fails. Only
`priority-level-1` and `security` resolve.

**Some packages' tests behave differently from the root runner.** `apps/web`, `apps/desktop` and
`packages/ui/unified-chat` declare a newer Vitest major than the root and the other packages (`vitest` in each
`package.json`). Run their tests through the package script or `pnpm exec vitest` inside the package, never the
root binary; mixed runs break `.rejects`.

**A test file of the phone app says "Test suite failed to run", yet all its tests pass.** The error is not its own.
Under Jest 30 a file that breaks while it loads can leave a late error behind, and Jest writes it on the next file in the
same process. Repair the first file that failed in that process, then run the other one alone.

**`apps/web`'s `tsc --noEmit` dies with SIGABRT.** It exhausts Node's default
heap; run it with `NODE_OPTIONS=--max-old-space-size=10240`. The whole program, tests included,
keeps about 8.3 GB live (WEB-TYPECHECK-PROGRAM-AT-HEAP-CAP-01); the pre-push hook sets that heap
itself.

**`check:agent-context-indexes` fails.** The generator crashed, its render misses a tracked
file, or a copy under `docs/agent-context/generated/` was staged (`git rm -r --cached` it). It
no longer fails because main moved: since decision E39 the render is not committed and there is
nothing to regenerate before a push. `evidence:affected`, `evidence:record` and
`scripts/query-knowledge-graph.mjs` render the graph themselves when it is missing or the tree
has moved; the render needs installed `node_modules` and `cargo` on the path.

**The 40-minute pre-push hook fails at the end on a generated file.** Three
pushes on 2026-12-04 failed this way after the whole chain had run. Before
`git push`, regenerate and commit what the change made stale:
`node scripts/generate-surface-feature-matrix.mjs` after new evidence records, the
README surface table after a version bump (`node scripts/check-readme-facts.mjs`),
`scripts/config/package-runtimes.json` after a new package export, and
`scripts/config/config-keys.json` after an environment read moves. Then run
those guards alone (seconds each) before the hook.

**CI's Repository guards job fails after a green pre-push hook.** The job runs steps the hook's
guard chain does not: `check-no-conflict-markers.py`, `check-security-gates.mjs`,
`check-release-gates.mjs`, `check-no-hardcoded-models.sh`, `check:rust-egress-boundary`,
`check:web-ui-invariants`, the extension's `check:no-cloud-ipc` and `check:hardcoded-arrays`
(`.github/workflows/ci.yml`, job Repository guards). On 2026-12-05 PR #658 passed all 235
hook guards and then failed `check:web-ui-invariants`. Run those steps before pushing a UI
change.

**A commit made during a push goes up without the hook having checked it.** Over HTTPS, git
hands the push to its remote helper by branch name, and the helper reads the branch again after
the pre-push hook returns. The hook validates the commit the branch pointed at when the push
began; a commit added to that branch while the hook ran is sent with it, and the summary line
still names the older commit. On 2026-12-19 a push of PR #700 reported `..173a35a493` while
GitHub recorded `..82d7972391`, a commit made ten minutes into the hook. Commit nothing on a
branch whose push is still running; if it happened, the next push's hook covers it.

**The CI guardrail tests fail on `sysconfig.get_preferred_scheme`.** `scripts/run-semgrep.test.mjs`
runs `python3` from `PATH` and needs Python 3.10 or later; macOS's `/usr/bin/python3` is older.
Put a newer interpreter first on `PATH` for the push.

**The Semgrep gate says a scan has scanner errors.** Semgrep could not parse a file and skipped
from there on, so the gate refuses the report. `pnpm check:test-hygiene` names the forms known to do
this (a pattern on the line of its `case ... in`, a variable called `using`, and others) with the
form to write instead. For a new one, scan the file alone with the packs `ci.yml` names, `--json`
and `--metrics=off`, read `errors[].spans`, and add the form to `scripts/check-test-hygiene.mjs`.
To repeat the whole scan and its gate, keep `--jobs=1` as CI does: with more workers more files reach
Semgrep's own time limit, and the gate then refuses the report for that.

**Tests time out that pass alone.** Long suites time out under concurrent browser
or build work and report as assertion failures. Check `uptime` and rerun in
isolation before chasing an intermittent red.

**`pnpm check:retired-paths` passes a file that names a moved file.** The guard
(`scripts/check-retired-paths.mjs`, paths in `scripts/config/retired-paths.json`)
reads a citation as the full repository path anywhere in the text, also after
`./`, `../` or a diff header's `a/` or `b/`; a Markdown link target resolved from
the citing file; or a path in backticks resolved from the citing file's folder
and each folder above it. A bare file name with no folder, such as
`known-flaws.md` alone, is deliberately not a citation: it does not say which
file, and many unrelated files share a name. Write the folder or link the file.

**A commit picks up files nobody staged.** `lint-staged` adds every file that
changes while the pre-commit hook runs, so another agent's half-written file can
land in your commit. Name the files, `git commit -F <message> -- <paths>`: then
the hook adds only those. Read `git show --stat` afterwards.

## Install and dependencies

**`pnpm install --frozen-lockfile` fails right after a dependency merge.** A
merged dependency update changes a manifest without regenerating the lock, and a
frozen install is the first thing to notice. Regenerate the lock with the package
manager. Never hand-edit it; `AGENTS.md` section 12 and a local hook both refuse
that.

**A dependency bump lands and nothing changes.** Root `pnpm.overrides` wins over
a workspace's own range, so bumping a package that is overridden at the root is
cosmetic. Check the root `package.json` overrides block before believing a
version bump took effect.

**A version that exists on the registry will not install.** pnpm refuses a release
younger than seven days (`minimumReleaseAge` in `pnpm-workspace.yaml`, in
minutes), and Dependabot waits the same seven days before it opens a
version-update pull request (`cooldown` in `.github/dependabot.yml`). Wait out
the week. A release that must go in early is listed in
`minimumReleaseAgeExclude` by exact version, with a reason in the commit.

**An install fails with `ERR_PNPM_TRUST_DOWNGRADE` on a package nobody changed.**
`trustPolicy: no-downgrade` in `pnpm-workspace.yaml` refuses a version published
with weaker evidence than an earlier release of the same package, for example
from a maintainer account after a trusted publisher. A frozen install does not
run the check; any change that makes pnpm resolve again does, across the whole
lockfile, so the package named is often unrelated to your change. Compare the
publisher of the named version with its recent releases on the registry. Only
when they match, list that exact version in `trustPolicyExclude` with the reason
beside it; never turn the policy off. `blockExoticSubdeps` likewise refuses a
transitive dependency that resolves from a git or tarball URL.

**A lockfile-only install passes and the build then breaks.** Installing from the
lock alone resolves what the lock says, not what the manifests now ask for. When
a dependency change is suspected, install without the lock once and compare.

## Typecheck and build

**`pnpm check:protocol-types` is red and you did not touch the protocol.** The
generated TypeScript bindings come from `crates/agiworkforce-protocol` through
`pnpm generate:protocol-types`. A stale build output in a package the check reads
produces the same failure as a real drift. Rebuild the workspace's outputs before
investigating the exporter.

**`tsc -b` fails locally and CI is green.** A torn or partial `dist` from an
interrupted build. Delete the affected package's build output and rebuild.

**A shared package compiles for its own tests and fails inside `apps/web`.** The
web app compiles shared sources under its own TypeScript target, which is older
than the one the package's tests use. Syntax the package accepted can be rejected
there. Fix it in the package rather than loosening the web target.

## Running the app locally

**Every authenticated page redirects somewhere that never resolves.** A Clerk
development publishable key (`pk_test_`) forces a handshake redirect. Use a live
format key for anything automated, which is what CI fixtures do.

**Sign-in fails locally with no useful error.** `CLERK_AUTHORIZED_PARTIES` is
an important variable; `apps/web/lib/validate-env.ts` warns when it is unset.
Unset, only the deployment origin is accepted, so a session from another origin
is rejected as coming from an unrecognised party.

**With test keys, about one sign-in in twelve lands back on the login page.**
Clerk's browser script rewrites its test-mode cookie (`__clerk_db_jwt`) right
after a sign-in. When the page moves from `/login/complete` to `/chat` in that
instant, the server sees no test browser, starts a new empty one and the session
is gone. Sign in again. Clerk's server code takes that branch only for a
development instance, so a live key is not affected.

**An environment variable in `.env.local` has no effect.** A value already
exported in the shell wins: the loader does not override `process.env`. Check the
shell first (`env | grep AGI_`), then the file. `pnpm check:env-contract` checks
the example files, not your shell.

**Chat answers with a closed-lane error and the model is fine.** The key-value
provider is a hard dependency of the completion path. When the shared instance is
over quota or unreachable, every completion fails the same way. Point
`AGI_KV_PROVIDER` at `memory` for local work; the container drill does exactly
that.

**The dev server gets slower over an afternoon and then wedges.** Build caches
grow without bound under repeated edits. Deleting `apps/web/.next` and the Turbo
cache is safe while the server is stopped. A dependency reinstall under a running
dev server also wedges it; stop the server, install, restart.

## Database

**A migration says it has not been applied and you believe it has.** The applied
state is whatever the target database's migration table says, not what a
changelog claims. `pnpm db:migrate -- status` against that target is the only
answer that counts. Production apply needs `--confirm-production`.

**`pnpm db:rls-probe` fails on a table you just added.** A new table needs its row
level security policy and its erasure and export classification in the same
change. `pnpm check:rls-boundary` names which is missing.

## Tests

**A test suite dies with an out-of-memory error.** In a component suite this is
usually a render loop, not a large fixture: an effect whose dependency is
recreated every render. Look for the loop before raising the heap.

**A test passes alone and fails in the suite.** State leaking between cases, or a
process-wide operation that reaps something a sibling test owns. Run the file
alone, then with `--test-concurrency=1` equivalent for the runner in use, and
compare.

**A route's contract test lives somewhere other than the route.** Co-located
tests under a route's own `__tests__` are not necessarily its whole test surface;
a cross-cutting contract may be asserted from a central suite. Grep for the route
path across the repository before concluding a behaviour is untested.

**A mocked module breaks after a new export.** A `vi.mock()` factory that omits a
real export its subject imports fails `check:mock-exports`; add the export to the
factory.

**A database fake hides a production bug.** A fake must refuse what the real
dependency refuses: the real transaction handle throws on a nested
`.transaction()`, so a fake that passes the same handle into the callback hides
nested-transaction bugs.

## Mobile

**A mobile Node test or the privacy check fails with "invalid privacy manifest or unavailable plist
parser".** The hash-pinned XML parser is not set up in this checkout. Run
`pnpm --filter @agiworkforce/mobile setup:privacy-parser` once. It installs into the ignored
`apps/mobile/.cache/privacy-parser`; validation never installs it for you.

**Every `className` stops applying after a dependency change.** A stale Metro
cache. Clear it and restart the bundler; nothing in the styling code needs
changing.

**The iOS project looks wrong after a dependency change.** The native projects are
generated and gitignored. Re-run prebuild rather than editing them; a hand edit
is discarded by the next one. `apps/mobile/README.md` has the commands.

**A local Release build talks to production.** The app bundle can lack every
`EXPO_PUBLIC_*` value even when the build log shows `env: load .env.local`; then
`API_URL` falls back to `https://agiworkforce.com` and no Clerk key is present.
Seen on 2026-12-08 with the Xcode bundle phase. Before signing in, check the JS
bundle in the build products for the local URL. To recover, run `expo export:embed`
with `TMPDIR` pointing at an empty folder so Metro starts from a fresh cache, then
compile the output with `hermesc`. In a test copy, also set `EXUpdatesEnabled` to
false in the app's `Expo.plist`, or a hosted update can replace the local bundle.

## CI

**A Vercel deploy prints "Building..." and then "Not authorized" after many minutes.** The
deployment is blocked before building because the commit author's address is not verified on the
deploying Vercel account (the API shows `readyState: BLOCKED`, `TEAM_ACCESS_REQUIRED`). Retrying
does not help; verify that address in the account's settings, and never rewrite commit authorship
to get past it. Read the deployment state from the API within a minute instead of waiting.

**A job fails in about three seconds with no logs and an empty step list.** That
is the platform refusing to run the job, not the job failing. Check the account's
Actions billing state before reading the workflow.

**A Rust job dies with "The runner has received a shutdown signal" or "lost communication",
only sometimes.** Suspect a test that signalled every process the runner user owns, not the
platform. Find the test that is always in flight when the log stops: libtest starts tests in
name order, so the next name after the last one finished is the suspect. One cause has been
`kill -TERM -<pid>` run through procps-ng `kill`, which reads the unguarded negative PID as an
option and signals `-(first digit)`, so a PID starting with 1 became `kill(-1)`. Pass a process
group as `/bin/kill -SIG -- -<pid>`, as `kill_process_group` in the hook executor does.

**A green run tested less than it looks like.** Affected-scope selection can skip
a package entirely, and a superseded run leaves its commit range untested. When a
result matters, check what the `scope` job classified before trusting the colour.

**A guard passes locally and fails in CI.** Guards read the working tree. An
untracked or unstaged file can satisfy a guard locally that CI, which only has
what was committed, will fail. Stage first, then run, then commit.

**A lane passes in `pnpm remote:verify` and fails on GitHub, or the reverse.** First check
whether the run had the same inputs. A pull request run tests your commit, while GitHub tests
its merge into main. A secret used in `env` is empty in the sandbox, and the sandbox has
8 GiB of RAM where GitHub's runner has 16. A lane killed with exit 137 or 134 ran out of
memory. If the inputs match, the translation is wrong: read the lane's
`~/.cache/agi-remote/runs/<run-id>/<lane>.log`, find the step that diverged, and fix
`scripts/remote-ci/lanes.mjs` with a case in `lanes.test.mjs`. `docs/development/remote-jobs.md`
lists every difference.

**`pnpm remote:verify` sits at "waiting".** The E2B team is shared with the product, so the
runner waits while the team's running sandboxes reach `AGI_REMOTE_TEAM_LIMIT` minus
`AGI_REMOTE_RESERVE`. Check for strays with `pnpm remote:cleanup`, which kills only sandboxes
tagged `agi-remote-ci`. Never lower the reserve to get past a busy product.
