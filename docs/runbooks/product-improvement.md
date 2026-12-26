# Running the product improvement engine

Status: Current
Owner: Founder
Last updated: 2026-12-26

How to switch on the engine that turns what people report into verified changes, how to give it a
runner, and what to do when something is wrong. What it does and why is in
`docs/specs/product-improvement-engine/README.md`; support is a separate system
(`docs/runbooks/support-operations.md`). Everything here is off until you switch it on.

**You** means the founder. The console is `/admin/improvement`.

## Before the first switch

1. The migrations 0489 and 0490 are applied, and the code that ships with them is live, in that
   order (`docs/runbooks/release-rollback.md`).
2. The privacy policy and the subprocessor list that name the reading of feedback by a model are
   live. They are part of the same release. Do not switch the engine on before customers can read
   them.
3. `ANTHROPIC_API_KEY` is set in production. The analyst uses the same route as the support
   assistant, and refuses to read a report when no allowed route exists.

## Switch it on, one step at a time

Each step is safe on its own. Stay on a step for some days and read what it did before the next.

| Step                  | Where                                                                                         | What changes                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1. Sort reports       | Console, **Platform levers**, **Product improvement agents**, on                              | Reports of the last 14 days are read and grouped into problems. Nobody works on them.             |
| 2. Find causes        | **Limits and settings**, How far agents go on their own: `investigate`                        | A runner reads the code for the cause of a problem. It changes nothing.                           |
| 3. Write fixes        | The same setting: `fix`                                                                       | A runner opens pull requests. Every merge asks you.                                               |
| 4. Merge small things | Highest risk merged without approval: `low`                                                   | A change to text, styling or one component merges by itself once every required check passed.     |
| 5. Tell people        | Tell people when their problem is fixed: on                                                   | Somebody who reported a problem gets one notice when the fix is live in their app.                |
| 6. Release by itself  | Highest risk deployed without approval: `low`. Only with a runner that holds a deploy command | A low-risk commit goes live, is checked, and is taken back when production serves something else. |

Money, accounts, security, personal data, database changes and settings of the platform are high
risk. They always ask you, on every step, before the work starts and before it merges.

## Give it a runner

Steps 1 and 5 need none. From step 2 on, a machine with a clone does the work. Two choices:

- **GitHub Actions**: `.github/workflows/improvement-runner.yml`. It works twice an hour, and the timer
  does nothing until the repository variable `IMPROVEMENT_RUNNER` is `on`. A run started by hand works
  without it.
- **Your Mac**: a clone that nobody works in, and one command that keeps running.

Both are set up in `tools/improvement-runner/README.md`, with the GitHub permissions and what they
must never include. In production set `IMPROVEMENT_RUNNER_TOKEN` to the same value the runner has,
32 characters or more, and `IMPROVEMENT_GITHUB_REPOSITORY` to the repository it works in
(`owner/name`); without the second one no fix is handed out. Run the runner's `doctor` first: it
lists everything that is missing on either side and starts nothing.

## What it costs

You set the limits, and it stops at them. The defaults: the analyst $5 a day, the investigator $20,
the engineer $40, the reviewer $15, and $5 for one task. In the rehearsal of 2026-12-26 with real
model calls, reading one report cost about $0.001, finding a cause $0.18 to $0.58, and one finished
fix with its review $2.59. The console shows the cost per report, per cause and per problem fixed.

## Every day

Open **Needs you**. It holds what waits for a decision: a fix to approve, a release, a problem no
agent may touch, a pull request that is stuck, a report nobody could sort. An empty list means that
nothing waits for you.

Before you approve a change, read three things on its card: what changed, whether the new test was
seen to fail without it, and why it asks. An approval holds for that one commit.

## When something is wrong

| What you see                                   | What to do                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anything you do not trust                      | **Pause everything**. Running tasks stop within half a minute, nothing starts, merges or goes live. Reports are still stored.                                                                                                                                                                                                                         |
| The console cannot be reached                  | Set `PRODUCT_IMPROVEMENT_ENABLED` to `0` in production and restart. It wins over the console.                                                                                                                                                                                                                                                         |
| Agents keep failing in one part of the product | Problem, **Stop agents here**. They work elsewhere. Only you resume it.                                                                                                                                                                                                                                                                               |
| A fix came back                                | The problem reopens by itself and agents stop in that part. Read the new report on the problem, then resume the part or do the work by hand.                                                                                                                                                                                                          |
| Two problems are one, or one is two            | On the problem, **Join to another**, or on a report, **Move** or **Split**.                                                                                                                                                                                                                                                                           |
| "The rollback did not work"                    | Production serves an unknown commit. Follow `docs/runbooks/release-rollback.md` now; the engine deploys nothing until you settle it.                                                                                                                                                                                                                  |
| The runner's token leaked                      | **Pause everything**, then set a new `IMPROVEMENT_RUNNER_TOKEN` in production and at the runner. With the old one somebody could read open problems, use up budgets and report a merge or a release that did not happen, so compare the merges and releases since the leak with GitHub and `/api/version`. It cannot change code or approve anything. |
| A customer's words show up in a problem        | If they are in the title, change it. The console cannot change the description (`WEB-IMPROVEMENT-DESCRIPTION-NOT-EDITABLE-01`), so tell engineering which problem and which report it was, to have both cleared and the clearing rule fixed.                                                                                                          |
| A pull request is not what the agent handed in | Somebody added files to it. The engine never merges it. Read it on GitHub, then merge or close it there.                                                                                                                                                                                                                                              |
| A model provider is down                       | Nothing. Reports wait and are read when it is back; a task fails, is tried again, and stops at its limit.                                                                                                                                                                                                                                             |

## What stays true whatever the settings say

- A merged pull request is not a fixed problem. **Fixed** is said only after a build with the change
  was seen serving the app, and after the watch time passed without a new report.
- The support assistant can read a problem's state and never sets it.
- The agent that writes code has no shell, no network and no credential, and never sees what a
  customer wrote, only the analyst's description.
- A report that tries to give orders to an agent is marked and starts nothing by itself.
