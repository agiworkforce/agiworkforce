# Remote CI lanes in E2B

Status: Current
Owner: Platform lead
Last updated: 2026-12-02

`pnpm remote:verify` runs this repository's Linux CI lanes for one commit in
parallel E2B sandboxes, before you push. GitHub passes on its first run, and the
laptop stays free. GitHub Actions stays the record. This is a mirror run before
the push and replaces no required check.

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
