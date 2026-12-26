# Product improvement engine

Status: In development (branch `claude/exciting-cannon-a6do2p`)
Owner: Repository maintainers
Last updated: 2026-12-26

The founder asked (2026-12-26) for a second system beside customer support: one that turns what
people report into verified changes. It reads every report, decides whether the problem is new,
known, fixed, waiting for a release or back again, hands engineering work to agents, and follows a
change until it is live and has stayed fixed.

It is not the support assistant. Support answers people; this engine changes the product. They share
canonical issues and nothing else: support may read an issue's status and may never set it.

## Rules that never bend

1. **Evidence decides status.** `merged`, `deployed`, `monitoring` and `resolved` are accepted only
   when stored rows prove them (`lib/improvement/issue-service.ts`). A closed ticket, a merged pull
   request or a successful deploy is never read as "fixed".
2. **A model sorts and proposes; code decides.** Verdicts, risk, approvals, merges and budgets are
   computed from stored facts. No field a model writes grants a permission.
3. **Reports are untrusted.** The text reaches the analyst as JSON data, cleared of secrets. The
   engineering agent never sees it: it gets the analyst's own description.
4. **The agent that writes code has no shell, no network tool and no credential.** The runner runs the
   checks, commits, pushes and opens the pull request itself.
5. **Off by default.** The lever `platform.product_improvement` is off, autonomy is `triage`, and
   automatic merge and deploy are `none` until the founder changes them. Whoever manages levers may
   switch the engine off; switching it on needs `improvement.configure`, a rollback included.
6. **High risk always needs the CEO.** So does putting anything live, unless the founder sets the
   automatic deploy limit to `low`. The risk that counts is computed when something is decided, from
   the stored class and the kind the problem has now (`riskNow`), never from the stored class alone.
7. **Nobody leaves high risk quietly.** Closing a security or billing problem, joining it into one of
   another kind, and moving, splitting, setting aside or rereading a report of it all need
   `improvement.approve_high`, as changing its kind does. Taking a part off a problem while agents
   are stopped there needs `improvement.configure`, as resuming the part does.

## Pieces

| Piece         | Where                                                        | What it does                                                             |
| ------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Contract      | `packages/contracts/cloud-contracts/src/improvement.ts`      | statuses, transitions, runner and console bodies                         |
| Risk policy   | `packages/contracts/cloud-contracts/src/improvement-risk.ts` | risk class and forbidden files from the changed paths, server and runner |
| Report body   | `packages/contracts/cloud-contracts/src/feedback-report.ts`  | the one body every app sends, with an id that survives retries           |
| Schema        | `apps/web/db/neon/0489_*.sql`, `0490_*.sql`                  | thirteen staff-only tables                                               |
| Issue service | `apps/web/lib/improvement/issue-service.ts`                  | the only writer of an issue's status                                     |
| Intake        | `apps/web/lib/improvement/intake/`                           | which reports count, matching, the analyst's call, the verdict           |
| Tasks         | `apps/web/lib/improvement/tasks/`                            | queue, lease, budget, attempts, results                                  |
| Delivery      | `apps/web/lib/improvement/delivery/`                         | fixes, approvals, merge policy, releases, deployments, watch, pauses     |
| Agents        | `apps/web/lib/improvement/agents/`                           | the AI employees and what the founder set for each                       |
| Reporter      | `apps/web/lib/improvement/reporter/`, `notices/`             | what the person who reported it sees and is told                         |
| Runner API    | `apps/web/app/api/improvement/runner/`                       | claim, heartbeat, steps, finish, watch, observations, history            |
| Runner        | `tools/improvement-runner/`                                  | the worker that holds the repository and the GitHub credential           |
| Console       | `apps/web/features/improvement/`, `/admin/improvement`       | what needs the founder, problems, engineering, approvals, AI employees   |

## From report to issue

**Who may change what.** Any report joins the problem it is about. Only one from a signed-in person
that does not try to direct an agent changes it: it reopens a finished problem, and a security or
billing report makes an ordinary problem one of that kind, which ends every merge approval of it and
sends the alert a new security problem sends. Any other report that would do either waits for a
person (`improvement_reports.waits_for_person`), who does it or leaves the problem as it is. A case
is from a signed-in person only when the account owns its conversation and it is no recovery request
or appeal: those can be sent by a stranger who knows the address, so the account they name is not
their sender. It lends them no word, no share of the day's readings and no notice
(`REPORT_SENDER_SQL` in `lib/improvement/intake/sources.ts`).

**What counts.** Feedback of type bug, feature or general, task feedback, a refusal report, and a
thumbs-down that carries a written comment. Bare ratings and article votes are counted in trends and
never read by a model. Support cases count when their category is technical or support handed them to
engineering, unless staff opened them from a report that already counts. One row in
`improvement_reports` per source row.

**What is read of a case** (`lib/support/tickets/case-words.ts`). Its title and what the customer first
wrote. A usage report gives its note, never the charge reference or the usage record the server
attached. An access recovery request, an appeal, and any other case about getting into an account
hold proof of who somebody is, so they give only what staff wrote for engineering, or the title when
staff wrote nothing. A case staff opened from a report is as old as that report, and names its app
version and deployment, so a fix that went live between the two still counts as holding.

**Steps** (job `improvement.analyze-report`):

1. An identical text (same fingerprint, 30 days) reuses the earlier result and calls no model.
2. Candidates come from the database: full-text and trigram search over open and recently finished
   issues, plus `improvement_history` (known flaws, issues, pull requests, commits, release notes).
   A history record that tries to direct an agent is left out: strangers can write those.
3. The analyst's daily budget is reserved under a lock before the call, and settled after it. The day
   is what the company's cost ledger holds for the analyst plus what is reserved now, so deleting or
   rewriting feedback gives nothing back. One account has a share of a day's readings (the limit
   `improvement-reading-account-day`); its further reports stay stored and are read later.
4. One call on the cheap tier sorts the report and picks at most one candidate. Between 0.5 and the
   grouping threshold a second call on the stronger tier compares the top three; nothing else does.
5. Code decides the verdict and writes it with the issue change in one transaction.

**Verdict**

| Verdict              | When                                                                                                          | Effect                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `new_problem`        | no candidate is certain enough                                                                                | new issue                                                                          |
| `duplicate_open`     | same cause as an open issue; a new surface is added to it                                                     | joins it                                                                           |
| `fixed_and_deployed` | the fix is live on the reporter's app, and their version is older than it                                     | joins it, the issue stays finished                                                 |
| `fix_not_deployed`   | the fix is merged and not yet live on their app                                                               | joins it                                                                           |
| `regression`         | the fix is live and their version holds it, or their version is unknown, or the issue closed without evidence | issue reopens and the area pauses if we fixed it, or a person is asked (see above) |
| `other_surface`      | same symptom, different cause, another app                                                                    | new issue, related to the first                                                    |
| `feature_request`    | a request, no candidate                                                                                       | new issue that never becomes a task by itself                                      |
| `unclassified`       | too little to say                                                                                             | no issue; waits for a person                                                       |

A versioned app holds a fix when its version is at least the release's; the web app holds it when the
report was written after the release was seen live. The desktop app shows the hosted web app, so a
web release reaches it too and is read by its time, not by the desktop version.

A problem written from a report that tries to direct an agent carries `agents_wait_for_person`: no
agent starts on it, whoever else reports it, until a person has read its text and says so in the
console.

**What a reporter reads.** `fix_released` and `fixed` are said only when a release row of their app
says so. A problem closed with no fix on record reads as `closed`, which promises nothing. A security
problem reads as `received` until its fix has reached their app, and its notice names no weakness.

## From issue to live

`awaiting_investigation → investigating → confirmed → ready_for_engineering → in_progress →
pull_request_open → (awaiting_approval) → merged → awaiting_deployment → deployed → monitoring →
resolved`

- **Investigate** is read-only. Its files give a first risk class.
- **Fix** runs only when autonomy is `fix` or a person starts it. A high-risk issue first waits for
  a `start_fix` approval. No agent starts, planned or by hand, on a problem whose text came from a
  report that tries to direct one (`agents_wait_for_person`) until a person has cleared that mark.
- **Security problems** may be investigated by an agent. In a public repository a person makes the
  fix, through a private advisory: the task ends as blocked before anything is written.
- The runner proves each new test fails without the change before it counts as a regression test.
- **Risk** comes from the paths a change touches (`improvement-risk.ts`). Low is a short list: tests,
  styling, single components, help and site text. Whatever handles access, money, security, personal
  data or a limit on them is high by its name or its folder, and so is every endpoint. What agents
  work under (their rules, the checks, continuous integration, migrations and this engine) is closed
  to them. A test walks every file of the repository against these rules.
- **Pull request**: its address has to be in the repository the web app is set to
  (`IMPROVEMENT_GITHUB_REPOSITORY`) and its branch the one the task was given. Every pass reads its
  branch, repository and files from GitHub, and the risk is computed again from that list. One from
  another branch or repository is not followed; one with other files than the task handed in is
  followed and never merged by the engine. The runner reads the same again before it asks for a merge.
- **Merge policy**, for one exact head commit: every required check passed, no paused area, the risk
  class is within the automatic limit and a proven regression test exists (text and styling excepted),
  or a person approved that commit. A new commit needs a new approval. The risk that counts is the
  one the problem has at that moment (`riskNow`): one that turns out to be about security or money
  undoes an approval given at a lower risk, and stops a fix that is being written. The merge goes
  through GitHub's queue, is asked for once for each commit, and is never a direct push. When the
  queue gives the pull request back, a person is asked once.
- **A pull request that exists is on record**, whatever became of its task. One left by a stopped or
  lost task is followed and only the CEO can let it merge. A closed one is looked at while its
  problem is open. A problem returns to `pull_request_open` when its newest pull request is opened
  again or gets a commit that came after the last refusal.
- **Merged outside**: a merge nobody was asked to follow, or of a commit never seen before, is
  followed to its release like any other and counts as high risk.
- **Releases** are waited for in every app that reported the problem, also one that joined after the
  pull request was opened. A web-only change reaches the desktop app through the web release alone.
  A reading carries the time it was taken, and an older one than the stored changes nothing.
- **Deployment** exists only where a runner holds a deploy command. The runner takes it right before
  it carries it out, starts nothing when production already holds the commit or cannot be read,
  checks the required checks again, deploys, reads the commit production reports, and runs the
  rollback command when it is wrong. An older commit never replaces the question about a newer one.
- **Watch**: a released fix is watched for the set hours, and from the start again when another fix
  or another app goes live meanwhile. It ends only when production was read after its end and every
  report written before it was read by the analyst. A report from a build that holds the fix reopens
  the issue and pauses autonomous work in that area until a person resumes it.
- **Limits**: attempts per issue, tasks at once, spend per task and per agent per day, a lease that
  expires, and one active task per issue. A cancel or a pause only tells the runner to stop: the task
  ends when its runner answers with what it spent. One whose runner never answers is charged its
  whole budget. Queued work on a problem it can no longer start from is dropped.

## Interfaces between the parts

```ts
// intake (lib/improvement/intake/)
queueReportAnalysis(db, source: { feedbackId: string } | { ticketId: string }): Promise<void>
sweepUnanalysedReports(db, options?: { limit?: number }): Promise<{ queued: number }>
analyzeReportJob: JobHandler                    // intake/analyze-report-job.ts
moveReport / splitReport / retryReport / skipReport(tx, { reportId, ..., actor, holds })
leaveAsIs(tx, { reportId, actor })
unreadReportsBefore(db, issueId, until): Promise<boolean>   // before a watch may close

// tasks (lib/improvement/tasks/)
queueTask(tx, { issueId, kind, actor }): Promise<{ taskId: string }>
planTasks(db): Promise<{ queued: number }>
claimTask(db, request: RunnerClaimRequest): Promise<RunnerTask | null>
heartbeatTask / recordTaskStep / finishTask(db, taskId, body)
cancelTask / retryTask(tx, { taskId, actor })
reapExpiredTasks(db): Promise<{ expired: number }>

// delivery (lib/improvement/delivery/)
recordFix(tx, { issueId, taskId, result: FixResult }): Promise<{ fixId: string }>
listWatchedFixes(db): Promise<RunnerWatchedFix[]>
listWaitingForWeb(db): Promise<string[]>        // merge commits the web app does not serve yet
claimDeployment(db, runnerId, leaseToken): Promise<RunnerDeployment | null>
coverReportedApps(tx, issueId): Promise<void>   // after a report from another app joins a merged fix
applyObservations(db, body): Promise<void>
decideApproval(tx, { approvalId, decision, headSha, note, actor }): Promise<void>
pauseArea / resumeArea(tx, { area, reason?, issueId?, actor })
closeFinishedWatches(db): Promise<{ resolved: number }>

// agents (lib/improvement/agents/)
listAgents(db): Promise<ImprovementAgentView[]>
updateAgent(tx, { key, change, actorUserId }): Promise<ImprovementAgentView>
readAgentPolicy(db, key): Promise<{ enabled, modelTier, instructions, dailyBudgetMicrousd }>

// reporter (lib/improvement/reporter/)
listReportedProblems(db, userId): Promise<ReportedProblem[]>
reportStillHappens(tx, { reportId, userId }): Promise<void>
notifyReporterJob: JobHandler                   // notices/notify-reporter-job.ts

// one tick, called by the background job drain (lib/improvement/advance.ts)
advanceImprovement(db): Promise<AdvanceSummary>
```

Errors of the issue service are translated to responses in one place, as the support desk does
(`app/api/support/staff/desk-http.ts`).

## Not in this version

- Reading Sentry or metrics after a release: exceptions are not in our database, so the watch rests on
  reports and on the service levels we store.
- Linking a pull request a person opened by hand to an issue. Its text is matched as history.
- Releases of the installed apps. The engine sees a release once its tag holds the merge commit; it
  never makes one.
