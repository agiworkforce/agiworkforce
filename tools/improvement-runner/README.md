# Improvement runner

Status: Implemented on main, switched off
Owner: Repository maintainers
Last updated: 2026-12-26

The worker of the product improvement engine (`docs/specs/product-improvement-engine/README.md`). The
web server decides what is done. This program does it on a machine that holds a clone and a GitHub
token: it investigates and fixes problems, opens pull requests, follows them until they are live, and
deploys when it was given a command for that and the server hands it a commit.

It runs on Node 24 as it is, with no build and no package of its own:

```bash
node tools/improvement-runner/src/main.ts doctor
```

| Command         | What it does                                                                       |
| --------------- | ---------------------------------------------------------------------------------- |
| `run`           | takes tasks and follows fixes until it is stopped                                  |
| `once`          | takes one task, does it and exits; for a scheduled job                             |
| `watch-once`    | looks at every open and merged fix once, and deploys one commit if it was told to  |
| `index-history` | sends known flaws, issues, pull requests, commits and release notes to match with  |
| `doctor`        | says everything that is missing; changes nothing and takes no work; exits 1 if any |

`index-history` sends an issue or a pull request only when an owner, a member or a collaborator wrote
it, or when it comes from a branch of the repository itself, because a model reads it later.

## Settings

All of them come from the environment.

| Name                            | Needed | What it is                                                                 |
| ------------------------------- | ------ | -------------------------------------------------------------------------- |
| `IMPROVEMENT_API_URL`           | yes    | the web app, such as the production address                                |
| `IMPROVEMENT_RUNNER_TOKEN`      | yes    | the value the web app has under the same name, 32 characters or more       |
| `IMPROVEMENT_RUNNER_ID`         | yes    | a name of its own for each runner: small letters, digits, dots and dashes  |
| `IMPROVEMENT_REPOSITORY`        | yes    | full path of a clone with its whole history                                |
| `IMPROVEMENT_GITHUB_REPOSITORY` | yes    | `owner/name`, the same as the web app has under this name                  |
| `IMPROVEMENT_GITHUB_TOKEN`      | yes    | see below                                                                  |
| `IMPROVEMENT_ENGINE`            | yes    | `claude`                                                                   |
| `IMPROVEMENT_PRODUCTION_URL`    | no     | read at `/api/version`; without it no web release is ever seen             |
| `IMPROVEMENT_DEPLOY_COMMAND`    | no     | program and arguments; `{sha}` in an argument becomes the commit. No shell |
| `IMPROVEMENT_ROLLBACK_COMMAND`  | no     | the same, with the commit production served before                         |
| `IMPROVEMENT_ALLOW_UNSANDBOXED` | no     | `1` runs checks without a sandbox where there is none                      |

`GITHUB_API_URL`, `GITHUB_GRAPHQL_URL` and `GITHUB_SERVER_URL` are read when they are set, as GitHub
Actions sets them.

The web app needs two of these too, in its own environment: `IMPROVEMENT_RUNNER_TOKEN` and
`IMPROVEMENT_GITHUB_REPOSITORY`. Without the second it hands out no fix and takes no pull request,
and a runner set to another repository stops. `doctor` says which of the two is wrong.

The `claude` engine uses the sign-in of the `claude` program on the machine, or `ANTHROPIC_API_KEY`
or `CLAUDE_CODE_OAUTH_TOKEN`. The tier the founder chose picks its model: fast is `haiku`, balanced is
`sonnet`, frontier is `opus`.

`agi` is refused. The engine has to run without the settings, hooks and instructions of the machine
and of the repository, and `agi` always reads them: its `--settings` flag is accepted and ignored
(`apps/cli/src/lib.rs`), and nothing switches off `hooks.json`. It can come back when it has a way.

## The GitHub token

A fine-grained token, or a GitHub App, for this one repository with:

- Contents: read and write
- Pull requests: read and write
- Checks: read

Never give it Workflows, Administration or Secrets. The token GitHub Actions makes for a job does not
work here: a pull request it opens starts no workflow, so `CI complete` would never report.

The rules of the main branch stay in force. The runner cannot approve its own pull request, so a
branch rule that asks for an approval waits for a person, whatever the engine's settings allow.

## On GitHub Actions

The workflow `improvement-runner.yml` runs `watch-once` and then `once` twice an hour. The timer does
nothing until the repository variable `IMPROVEMENT_RUNNER` is `on`, because tasks spend model credit. A run
started by hand works without it.

1. Make an environment named `improvement-runner` that only the main branch may use, with the secrets
   `IMPROVEMENT_RUNNER_TOKEN`, `IMPROVEMENT_GITHUB_TOKEN` and `IMPROVEMENT_ANTHROPIC_API_KEY`.
2. Set the variables `IMPROVEMENT_API_URL`, `PRODUCTION_WEB_URL`, `IMPROVEMENT_AUTHOR_NAME` and
   `IMPROVEMENT_AUTHOR_EMAIL`.
3. Start the workflow by hand with `doctor`, then set `IMPROVEMENT_RUNNER` to `on`.

The tests of a pull request run its code with `sudo`, so that job is on a GitHub-hosted machine
whatever `AGI_RUNNERS` says.

It checks out the whole history, because releases are proven from it, and leaves no credential in the
checkout. It also switches off a setting of Ubuntu 24.04 that refuses the sandbox
(`kernel.apparmor_restrict_unprivileged_userns`).

The log of a run in a public repository is public. It names tasks, steps and results, and never the
text of a problem or an answer of the model.

## On a Mac

1. Make a clone that nobody works in, install pnpm and `claude`, and run `claude` once to sign in.
2. Set `user.name` and `user.email` in that clone.
3. Put the settings in a file only your account can read, and load it before the start:

   ```bash
   chmod 600 ~/.improvement-runner.env
   set -a; source ~/.improvement-runner.env; set +a
   caffeinate -i node tools/improvement-runner/src/main.ts run
   ```

4. Run `doctor` first. It tries to break out of the sandbox and says whether that worked.

Stop it with Ctrl-C or `SIGTERM`: it ends the task, gives the copy back and tells the server. A
deployment that already started is finished first. What a crash leaves behind is removed at the next
start.

## What happens to a task

A fix for a security problem starts only when GitHub says the repository is private. In a public one
the task ends as blocked before anything is written, because the change would show the weakness: a
person makes it through a private advisory. Investigating is allowed, since nothing of it is
published. In a private repository the commit and the pull request do not say what they are about.

1. A new worktree of `origin/main` is made outside the clone, and the packages are installed there.
2. The engine reads, and for a fix edits, inside that folder with file tools only: no shell, no
   network, no MCP server, and no settings, hooks or instructions of the machine or the repository.
   It gets `AGENTS.md`, the lane and the specialist's file as text, as they are on main.
3. Git records what changed. Everything after this works on that recorded content, and it is what is
   committed, so nothing a check writes can reach the commit.
4. `packages/contracts/cloud-contracts/src/improvement-risk.ts` decides the risk. A forbidden file, a
   link, the settings of a test program, or a test that was deleted, moved to where nothing is known
   to run it, switched off or made to check less ends the task. So does a credential: every added
   line and file name is searched for the values this runner and its engine hold, also in base64,
   hex, percent signs, backwards or cut in pieces, and for the shapes `scripts/check-secrets.mjs`
   knows. The commit message and the pull request are searched the same way before the commit.
5. The change is taken away, its tests stay, and they have to fail.
6. The changed tests and up to 40 of the same package that reach the changed files, ESLint and Prettier or rustfmt run in a sandbox. A failure
   goes back to the engine at most twice. A test that also fails on main is named and not blamed.
7. Another model call reviews the change. It sees the change, the problem and the rules. A finding
   that blocks goes back once.
8. The commit goes to a new branch, never by force and never to main, and the pull request says what
   was measured.

The pull request is handed in even when the task was stopped or taken away while it was opened. The
server then follows it and leaves the merge to the CEO.

A merge is asked for only when the server names the exact commit and its files, and the runner reads
the same facts again: the pull request comes from the task's own branch in this repository and holds
exactly those files, `CI complete` passed on that commit, no open review conversation, no conflict. It
goes through the merge queue with that commit in the request. Without a queue it is merged directly,
and only when the branch already holds main. It is asked for once for each commit. When the queue
gives the pull request back, the runner says so and the server asks a person.

A deployment is taken from the server right before it is carried out, after everything else in the
pass. It runs only for a commit that is on main with `CI complete` passed. Production is read first:
when it already serves a commit that holds this one, nothing is started and the deployment ends as
already live, and when it cannot be read, nothing is started either. The result is what `/api/version`
says twice in a row afterwards. If production does not serve the commit, the rollback command runs and
production is read again.

## What a stolen runner token can do

`IMPROVEMENT_RUNNER_TOKEN` opens the web app's runner addresses and nothing else. It is no GitHub
credential, so whoever has only this token cannot push, merge or deploy. They can:

- read the problems that wait for an agent, with the cause of ones that are not fixed yet, security
  problems among them
- take tasks and never do them, which uses up the day's budget and holds up the others
- hand in an invented cause, which an engineering agent then reads, inside its sandbox and before a
  review
- say that a followed fix is merged, live or taken back, that its checks passed, or that a deployment
  ended well. This moves the problem in the console, and with notices switched on it can tell a
  customer that something is fixed
- take an allowed deployment and never carry it out, which holds up the next for an hour
- say that only the engine's own changes would go live with a fix, so that with the deploy limit at
  `low` other commits already on main go live without a question
- fill the history that reports are matched with

They cannot have anybody else's pull request merged or shown as harmless. Its address has to be in the
repository the web app is set to, its branch has to be the one the task was given, and the honest
runner reads the branch, the repository, the files, the checks and the commit from GitHub before it
asks for a merge.

Change the token in both places when it may have leaked, and read the history of the problems that
moved since.

## Limits

- The sandbox is Linux namespaces (`unshare`) or `sandbox-exec` on a Mac: no network, a copy that can
  be written, and no home folder, clone, socket or process of the machine. On Linux it is tested here;
  the Mac profile is written from the documentation and only `doctor` has proven it on a given
  machine. Windows has none.
- Inside the sandbox there is no git repository and no database, so tests that need one are skipped or
  count as failing on main too.
- Types are not checked here, and tests of other packages that use a changed one are not run. The
  whole suite is `CI complete`'s work.
- Rust tests run with `cargo test --offline` and need the crates in the cargo folder already.
- Weakened tests are found by reading the text: cases, assertions and ways to run nothing are counted
  (skips, empty tables and loops, a return before anything, a condition that never holds). What the
  text does not show is for the review and the person who approves: a check of something easier, a
  table that is empty only when it runs or comes from another file, cases inside a function nobody
  calls, a return further on, or a test runner under another name.
- A credential is found by its value or its shape. One that was changed in another way, such as
  encrypted or spelt out, is not.
- A model call that ends without saying what it cost is counted at everything it was allowed.
- A runner that is killed in the seconds between opening a pull request and handing it in leaves one
  the server does not know. The task's record names the branch.
- A release of an installed app is a tag `v-<app>-X.Y.Z` that holds the merge. A tag whose release
  failed later still counts.

## Tests

```bash
scripts/dev/light-job.sh pnpm exec vitest run --root tools/improvement-runner
```

They use real git repositories, the real sandbox where the machine allows it, a server that holds
every body to the contract's schemas, and an engine that does what each test wrote down.
