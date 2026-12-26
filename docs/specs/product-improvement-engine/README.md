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
   automatic merge and deploy are `none` until the founder changes them.
6. **High risk always needs the CEO.** So does putting anything live, unless the founder sets the
   automatic deploy limit to `low`.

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

**What counts.** Feedback of type bug, feature or general, task feedback, a refusal report, and a
thumbs-down that carries a written comment. Bare ratings and article votes are counted in trends and
never read by a model. Support cases count when their category is technical. One row in
`improvement_reports` per source row.

**Steps** (job `improvement.analyze-report`):

1. An identical text (same fingerprint, 30 days) reuses the earlier result and calls no model.
2. Candidates come from the database: full-text and trigram search over open and recently finished
   issues, plus `improvement_history` (known flaws, issues, pull requests, commits, release notes).
3. The analyst's daily budget is reserved under a lock before the call, and settled after it.
4. One call on the cheap tier sorts the report and picks at most one candidate. Between 0.5 and the
   grouping threshold a second call on the stronger tier compares the top three; nothing else does.
5. Code decides the verdict and writes it with the issue change in one transaction.

**Verdict**

| Verdict              | When                                                                                                          | Effect                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `new_problem`        | no candidate is certain enough                                                                                | new issue                                     |
| `duplicate_open`     | same cause as an open issue; a new surface is added to it                                                     | joins it                                      |
| `fixed_and_deployed` | the fix is live on the reporter's app, and their version is older than it                                     | joins it, the issue stays finished            |
| `fix_not_deployed`   | the fix is merged and not yet live on their app                                                               | joins it                                      |
| `regression`         | the fix is live and their version holds it, or their version is unknown, or the issue closed without evidence | issue reopens, the area pauses if we fixed it |
| `other_surface`      | same symptom, different cause, another app                                                                    | new issue, related to the first               |
| `feature_request`    | a request, no candidate                                                                                       | new issue that never becomes a task by itself |
| `unclassified`       | too little to say                                                                                             | no issue; waits for a person                  |

A versioned app holds a fix when its version is at least the release's; the web app holds it when the
report was written after the release was seen live.

## From issue to live

`awaiting_investigation → investigating → confirmed → ready_for_engineering → in_progress →
pull_request_open → (awaiting_approval) → merged → awaiting_deployment → deployed → monitoring →
resolved`

- **Investigate** is read-only. Its files give a first risk class.
- **Fix** runs only when autonomy is `fix` or a person starts it. A high-risk issue first waits for
  a `start_fix` approval.
- The runner proves each new test fails without the change before it counts as a regression test.
- **Merge policy**, for one exact head commit: every required check passed, no paused area, the risk
  class is within the automatic limit and a proven regression test exists (text and styling excepted),
  or a person approved that commit. A new commit needs a new approval. The merge goes through
  GitHub's queue and is never a direct push.
- **Deployment** exists only where a runner holds a deploy command. The runner checks the required
  checks again, deploys, reads the commit production reports, and runs the rollback command when it
  is wrong.
- **Watch**: a released fix is watched for the set hours. A report from a build that holds the fix
  reopens the issue and pauses autonomous work in that area until a person resumes it.
- **Limits**: attempts per issue, tasks at once, spend per task and per agent per day, a lease that
  expires, and one active task per issue.

## Interfaces between the parts

```ts
// intake (lib/improvement/intake/)
queueReportAnalysis(db, source: { feedbackId: string } | { ticketId: string }): Promise<void>
sweepUnanalysedReports(db, options?: { limit?: number }): Promise<{ queued: number }>
analyzeReportJob: JobHandler                    // intake/analyze-report-job.ts
moveReport / splitReport / retryReport / skipReport(tx, { reportId, ..., actor })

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
