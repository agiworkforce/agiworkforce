# Remote CI lanes in E2B

Status: Current
Owner: Platform lead
Last updated: 2027-01-01

`pnpm remote:verify` runs this repository's Linux CI lanes for one commit in
parallel E2B sandboxes, before you push. `scripts/dev/remote-job.sh` runs one
heavy command of your own there instead ([One command in a sandbox](#one-command-in-a-sandbox)). GitHub passes on its first run, and the
laptop stays free. This is a mirror run before the push and replaces no check.

The same lanes run on your own machine, without E2B, a key or a bill, with `pnpm checks`
([`ci-and-deploys.md`](./ci-and-deploys.md#checks-without-github)). That is the command whose result counts once the
repository is private (D-2027-01-01-02). E2B bills by the second, so this stays an optional extra. The template clones the repository without a sign-in, so
once the repository is private neither command can fetch it until the runner is given a read-only
credential.

## Before a push

```bash
pnpm remote:verify                     # HEAD as a pull request into main
pnpm remote:verify --lane ci/js-verify # only lanes whose id contains the text
pnpm remote:verify --event push        # as a push to main: every lane, base "all"
pnpm remote:verify --json              # result for agents on stdout, progress on stderr
pnpm remote:list                       # every lane, supported or not, and why
```

The command exits non-zero when a lane fails. It prints each lane's live
progress, then a table of lane, result, minutes and failing step, with that
step's last 30 lines. Each lane's full log is in
`~/.cache/agi-remote/runs/<run-id>/<lane>.log`, and the run's result is in
`summary.json` beside it.

## How a lane is built

The runner (`scripts/remote-ci/`) reads `ci.yml`, `test-l1.yml` and
`repo-operability.yml` from the tested commit with `git show`, so the lanes are
the workflows themselves, not a copy of them. A lane is one job, or one matrix
combination of a job.

- **Planning jobs run first.** A planning job has `outputs:`, needs nothing and
  is needed by other jobs (each workflow's `scope`). These jobs run in one
  sandbox, and their `$GITHUB_OUTPUT` then decides each job's `if:` and expands
  matrices such as `fromJSON(needs.scope.outputs.js_test_matrix)`. As a
  `pull_request` they select lanes from the merge base, as GitHub does. As a
  `push` to main they have no token for the baseline lookup, so they select
  every lane with base `all`. That is a superset of what GitHub ran.
- **Steps run in order**, with the workflow, job and step `env`, the default
  shells (`bash -e`, or `bash --noprofile --norc -eo pipefail` for
  `shell: bash`), `working-directory`, `if:` conditions (`success()` implied;
  `!cancelled()` and `always()` run after a failure) and `continue-on-error`.
  `$GITHUB_OUTPUT`, `$GITHUB_ENV`, `$GITHUB_PATH`, `$GITHUB_STEP_SUMMARY` and
  `$RUNNER_TEMP` are files in the sandbox, and `${{ matrix.* }}`, `env.*`,
  `github.*`, `needs.*`, `steps.*` and `strategy.*` are evaluated as on GitHub.
  `scripts/remote-ci/lanes.test.mjs` holds the translation.
- **Setup actions map to the template.** `actions/checkout`,
  `pnpm/action-setup`, `actions/setup-node` and `actions/setup-python` check that
  the template's version matches. `actions-rust-lang/setup-rust-toolchain` writes
  the pinned version's defaults (`CARGO_BUILD_WARNINGS=deny`,
  `CARGO_INCREMENTAL=0` and the rest) unless the job already set them.
  Caches do nothing, and `upload-artifact` leaves the files in the sandbox.
- **Postgres services** (`pgvector/pgvector:pg16` on port 5432) run on the
  template's Postgres 16, with the service's database, user and password.
- **Each step runs detached** (`setsid`) and writes its log and exit code to
  files that the runner polls every 5 seconds, so a dropped connection loses no
  result.

## Which lanes stay on GitHub

`pnpm remote:list` prints the live verdict. A lane is unsupported when it:

| Rule                                                                                           | Lanes today                                                                      |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| runs on macOS or Windows                                                                       | mobile-e2e, macos-smoke, windows-smoke, native-gpui (Windows)                    |
| installs system packages the template lacks (GTK, WebKit, Tesseract)                           | rust-desktop-cli, clippy-all-features, native-gpui (Linux), vscode-extension-e2e |
| needs `xvfb`                                                                                   | rust-desktop-cli, vscode-extension-e2e                                           |
| needs a browser other than Chromium                                                            | desktop-e2e                                                                      |
| needs another lane's result or artifacts                                                       | ci-complete, test-l1 coverage-merge, upload-coverage, complete                   |
| reads `secrets.*` in a command, uses a service other than Postgres, or uses an unmapped action | none today                                                                       |

A secret used only in `env` (test-l1's `NEON_DATABASE_URL_TEST`) is set to an
empty value, as on a pull request from a fork, and the lane notes it. Lanes
that a run shows to exceed the sandbox are recorded with their evidence in
`MEASURED_LIMITS` in `scripts/remote-ci/lanes.mjs`. Today that holds the
unsharded `test-l1` coverage job of commits before the coverage slices. It took
95 minutes on GitHub, more than a lane's 55.

Two differences from GitHub are deliberate. A pull request run checks out your
commit, not GitHub's merge of it into main, so rebase first if main has moved.
And every checkout has full history, where GitHub's default checkout is one
commit deep.

## Limits and cost controls

The runner keeps to the E2B Hobby plan's CPU, memory, runtime and concurrency
limits, because the account's plan is not recorded here: 8 vCPU, 8 GiB of RAM,
1 hour of runtime and 10 concurrent sandboxes. It does not fit Hobby's 10 GiB
disk. The template alone takes 9.2 GiB, and lanes peak at 12 to 19 GiB with
swap. The team's measured sandbox disk is 30 GiB, so the account is on a plan
with more disk than Hobby. A Hobby account needs the template trimmed first.

The sandbox mirrors GitHub's public ubuntu runner where it can:

- **4 vCPU, as on GitHub.** Test runners size their worker pools from the CPU
  count. On 8 vCPU one timing-sensitive unified-chat test failed that passes on
  GitHub, and it passed on 4. Each result comes from a single run, so the
  worker pools are the likely cause, not a proven one.
- **16 GiB of memory, 8 of it swap.** GitHub has 16 GiB of RAM. Without swap,
  the type check peaked at 7.9 GiB and the sandbox stopped answering, so each
  lane gets an 8 GiB swap file instead of being marked unsupported.
- **Steps run at `nice 5`,** so the sandbox agent stays responsive while a step
  saturates the CPUs.

| Setting                           | Default | Meaning                                                                                            |
| --------------------------------- | ------- | -------------------------------------------------------------------------------------------------- |
| `AGI_REMOTE_TEAM_LIMIT`           | 10      | the team's concurrent sandbox limit                                                                |
| `AGI_REMOTE_RESERVE`              | 4       | slots always left for product sandboxes: no create while the team runs `LIMIT - RESERVE` or more   |
| `AGI_REMOTE_MAX`                  | 6       | this runner's own concurrency cap                                                                  |
| `AGI_REMOTE_LANE_TIMEOUT_MINUTES` | 55      | per lane, capped at 55; each sandbox's own E2B timeout is the lane timeout plus 3 minutes          |
| `AGI_REMOTE_MONTHLY_VCPU_HOURS`   | 1500    | refuse to start once this calendar month (UTC) reached it; `0` disables                            |
| `AGI_REMOTE_SWAP_GIB`             | 8       | swap file on the sandbox disk, so a lane has GitHub's 16 GiB of memory, 8 of it slow; `0` disables |

- **The E2B team is shared with the product.** The `agi-office`,
  `agi-agent-home` and ssh templates live there, and product sandboxes come
  first. Before each create, the runner counts the team's running sandboxes and
  waits while the reserve would be touched. It creates at most one sandbox per
  second.
- **Kill.** Every sandbox is killed in `finally` and on SIGINT or SIGTERM.
  `pnpm remote:cleanup` kills stray sandboxes whose metadata `purpose` is
  `agi-remote-ci`, and never any other.
- **Ledger.** Billing is per vCPU-second and per GiB-second while a sandbox
  runs. Each sandbox appends its seconds, vCPU-seconds, GiB-seconds and peak
  memory and disk to `~/.cache/agi-remote/usage.jsonl`. The monthly cap reads
  that file.
- A full `--event push` run on one commit takes about 20 sandboxes. Its
  measured cost is in the latest `summary.json`, in vCPU-hours.

## The template

`pnpm remote:template` builds or refreshes the `agi-remote-ci` template in E2B's
cloud (`scripts/remote-ci/template.mjs`; log in
`~/.cache/agi-remote/template-build.log`). The template has 4 vCPU and 8 GiB of
RAM and contains:

- Ubuntu 24.04 with git, build tools, python3 and Postgres 16 with pgvector
- Node from `.nvmrc`, pnpm from `packageManager` through corepack, and Rust from
  `rust-toolchain.toml` (clippy and rustfmt)
- Playwright's Chromium with its system libraries
- the public repository cloned at main, with its pnpm store warm

The template records the lockfile's hash. When the tested commit's
`pnpm-lock.yaml` differs from it, the sandbox deletes every `node_modules` and
runs `pnpm install --frozen-lockfile` from the warm store before the lane.
Installing over the template's tree once left a newly patched package
(node-gyp) unpatched, which failed tests that pass on a fresh install. Refresh the template when main's lockfile
has moved far, because each lane otherwise downloads the difference. The clone
step names main's commit, so a refresh reuses the cached toolchain layers and
reclones only when main moved. Pass `--no-cache` for a full rebuild.

## The key

The key is `E2B_API_KEY` in the environment or in the main checkout's
`.env.local`, and it belongs to the same E2B team as the product. The runner
reads that one line in the local process and passes it to the SDK as `apiKey`.
It never puts the key in `process.env`, a sandbox environment, a command, a
file or a log. Every command and environment sent to a sandbox goes through
`assertNoKey`, which refuses one that contains the key or any `E2B_` or
`AGI_REMOTE_` variable. Lanes get `CI=true`, GitHub's runner variables and the
workflow's own non-secret env.

## What a sandbox receives

Only committed objects reach a sandbox. The template already holds the public
repository. At run time the sandbox fetches origin, and the runner uploads a
`git bundle` of the commits that `refs/remotes/origin/main` lacks. The bundle
is cut from a throwaway `refs/agi-remote/<run-id>` ref, which the runner deletes
at once. The sandbox then checks out the commit and runs `git clean -ffdx`,
keeping `node_modules`. The working tree, ignored files and `.env*` never
leave the laptop. The runner warns when the tree is dirty, because uncommitted
changes are not tested.

## One command in a sandbox

`scripts/dev/remote-job.sh` moves one heavy local job off the laptop. It takes
the command the way `heavy-job.sh` does, runs it at the repository root of a
sandbox started from the `agi-remote-ci` template above, streams its output and
exits with its code. Output arrives in chunks every 5 seconds, the way lane steps do,
with the command's stderr merged into stdout; the runner's own messages go to
stderr.

```bash
scripts/dev/remote-job.sh pnpm typecheck:all
scripts/dev/remote-job.sh --timeout-minutes 30 -- pnpm check:llm-operability
scripts/dev/remote-job.sh --dry-run pnpm build   # the plan as JSON; no key, no E2B call
scripts/dev/remote-job.sh --usage                # this month's use from the local ledger
scripts/dev/remote-job.sh --cleanup              # kill stray sandboxes this runner tagged
```

The sandbox receives the worktree's `HEAD` plus its uncommitted changes to
tracked files. Commits that `origin/main` lacks go up as a `git bundle`, as in
`remote:verify`. The uncommitted changes go up as one binary patch against
the planned commit, so a commit another agent makes meanwhile cannot shift its
base. The sandbox applies it with `git apply --index` after the checkout, so
staged renames, deletions and additions look the same to `git ls-files` there
as here. Then, if
`pnpm-lock.yaml` differs from the template's, the sandbox reinstalls with
`pnpm install --frozen-lockfile`.

- **What is never sent.** Untracked files are never sent. To include a new
  file, run `git add -N <file>`. Never sent, even when tracked: `.env` files
  (except public `*.example` templates), anything under `.vercel` or
  `node_modules`, `.netrc`, SSH private keys, and `*.pem`, `*.p12`, `*.pfx` and
  `*.key` files, the credential files `.gitignore` names (`.mcp.json`,
  `.sentryclirc`, `.neon*`, `.playwright-cli/`, `tauri-signing`), and any path
  `.gitignore` ignores (asked of `git check-ignore`, so `.gitignore` stays the
  one list). A changed file of that kind is held back and named in the
  output. The runner refuses when an object the bundle would carry (every
  object `git rev-list --objects HEAD ^origin/main` lists, merge commits
  included) has such a path. It also reads the paths back from the patch
  headers before upload, with the diff prefixes and quoting pinned against
  local git config, and refuses a patch whose header it cannot read.
- **What the command gets.** No environment from the laptop: the sandbox's own
  `PATH` and toolchains, and no secrets. A command that carries the key, an
  `E2B_` variable or a `NAME=value` whose name looks like a secret
  (`KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `CREDENTIAL`, `PRIVATE`) is refused,
  because the command is written to the usage ledger.
- **Exit codes.** The command's own code, `124` when the time limit ends it,
  `125` when the runner refused or failed, `141` when its output was closed
  (piped into `head`), and `130`, `143` or `129` on SIGINT, SIGTERM or SIGHUP.

### Caps

| Setting                             | Default | Meaning                                                                                                    |
| ----------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| `AGI_REMOTE_JOB_MAX`                | 2       | sandboxes at once, counted on this machine and on the key; it can lower the cap of 2, never raise it       |
| `AGI_REMOTE_JOB_TIMEOUT_MINUTES`    | 55      | per run, including the checkout and install, capped at 55; the sandbox's own E2B timeout is 3 minutes more |
| `AGI_REMOTE_JOB_MONTHLY_VCPU_HOURS` | 300     | refuse once this UTC month reached it; `0` disables                                                        |

The runner refuses to start, and does not queue, when a cap is hit. It also
refuses when the project's running sandboxes would touch the product's reserve
(`AGI_REMOTE_TEAM_LIMIT` and `AGI_REMOTE_RESERVE` above). Each running job
holds one slot directory under `~/.cache/agi-remote/jobs/slots`. Because
`mkdir` is atomic, two runners never share a slot. The slot of a dead runner,
or of a run past its sandbox timeout, is reclaimed, and a runner frees only a
slot it still owns. The sandbox is killed when the run ends or fails, on
SIGINT, SIGTERM and SIGHUP (a signal during creation waits up to 60 seconds for
the sandbox and kills it, then points to `--cleanup`; a second Ctrl-C does not cut the kill short), when stdout or stderr
is closed, and on an uncaught error. Its own E2B timeout ends it even if the
runner is killed with SIGKILL. A kill that fails is reported and recorded at the
full sandbox timeout. The run's bundle directory is removed when it ends.

The ledger is `~/.cache/agi-remote/jobs/usage.jsonl`, apart from the CI
mirror's. Each run appends a start line (time, run id, sandbox id, commit,
command, time limit) as soon as the sandbox exists, and an end line (time,
result, exit code, seconds, vCPU-seconds, GiB-seconds, and `killFailed` when the
kill failed). It holds no key and no environment. A run with no
end line counts at its full sandbox timeout, because E2B bills it until that
timeout ends it. E2B bills per vCPU-second and per GiB-second of RAM while a
sandbox runs, so `--usage` reports those units. Prices are on E2B's pricing
page, not here.

### What to send, what stays local

Send the jobs that load the laptop but need nothing from it:

- `pnpm typecheck:all`, `pnpm build`
- the full web and mobile suites
- `cargo test` and `cargo clippy` for crates that build without GTK or WebKit
- `pnpm check:llm-operability`

The template lacks the desktop's GTK and WebKit stack, as the unsupported CI
lanes above show, so the Tauri crates stay local.

Keep local:

- **The git pre-push hook.** It always runs on the laptop and is never bypassed
  or replaced by a remote run. A remote pass is not a CI proof
  (`pnpm ci:prove`) and not evidence for the pre-push gate.
- Scoped tests and lint on touched files, through `light-job.sh`.
- Anything that needs the local database, seeded accounts, `.env` values or
  other secrets, a dev server or a browser driving the local app, simulators,
  emulators, and macOS or Windows builds.

### The key: a founder step

The runner reads `E2B_DEV_API_KEY` from the environment and nothing else. It
never reads `E2B_API_KEY` or any `.env.local`. Until that variable is set,
every run except `--dry-run` and `--usage` stops and names it. To create the
key:

1. In the E2B console (console.e2b.dev, Keys tab), choose the project. Per
   E2B's documentation, every key, sandbox and template belongs to one
   project, and the plan's concurrency limit covers the whole project.
   - **The project that holds `agi-remote-ci`** (simplest). It reuses the
     template, and `AGI_REMOTE_RESERVE` keeps product slots free.
   - **A separate project in the same workspace.** It keeps the product's
     concurrency and gets its own spending limit. Build the template there
     once with `E2B_API_KEY="$E2B_DEV_API_KEY" pnpm remote:template`.
2. Create a key named for laptop dev jobs.
3. Export it as `E2B_DEV_API_KEY` from your shell profile or a password
   manager, never from a file in the repository.

Deleting the key in the console stops new remote jobs without touching the
product's key. A sandbox already running lives until its own timeout (at most
58 minutes), and `--cleanup` cannot reach it without the key, so run
`--cleanup` before deleting the key.

As in `remote:verify`, the key stays in the runner's process. It is passed to
the SDK as `apiKey` and never placed in a sandbox environment, a command, the
patch, the ledger or a log.

`scripts/dev/remote-job.test.mjs` covers:

- file selection, the patch and the bundle check, merge commits included
- the caps, and the slots with six-process races for free and dead slots
- argument handling, the ledger and the dry run
- a full run against a stand-in for the E2B SDK: exit codes, one kill on
  every path, ledger lines, and no key in anything sent

No live sandbox run has been recorded yet, because no dev key exists.
