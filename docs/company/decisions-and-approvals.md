# Decisions and approvals

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-26

Who may decide what, what always needs the founder, who approves each kind of outward step, how to
escalate, and what a handover must contain.

This page owns the approval matrix, the escalation table and the handoff contract for the whole
company. It does not own the procedures. How to deploy, release, refund or answer an incident is in
the runbook each row names. The rules behind this page are `AGENTS.md` sections 2, 6, 10 and 13.

## Who decides

| Level              | Decides                                                                                                                  | Example                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Founder            | Direction, money, legal exposure, access to people's data, and everything that leaves the repository                     | Opening paid plans; publishing a blog post; applying a production migration              |
| Main agent session | How work is split and in which order, which specialist does it, and what happens when two specialists disagree           | Accepting one of two designs after reading the evidence for both                         |
| Specialist role    | Everything inside its own scope that research can settle, with the reason written down                                   | An engineer picks the data structure; the QA lead decides which journeys a release needs |
| A staff member     | What their staff role allows, inside its limits                                                                          | A support specialist resets one account's usage                                          |
| An automatic check | Whether a change meets a written rule. A person cannot argue with it, only fix the change or change the rule in the open | `pnpm check:secrets` fails when a file holds a key                                       |

Decide at the lowest level that has the facts. An established solution is not a question for the
founder: research it, choose, and record why (`AGENTS.md` section 10).

Two limits hold for every level. Nobody lowers a requirement, a test or a check so that a wrong
implementation looks right (`AGENTS.md` section 2). No level overrides security, privacy or law: the
strictest rule wins.

## What always needs the founder

Ask only when one of these is true:

1. Research is exhausted and the answer is a business preference nobody recorded.
2. It adds a new or recurring cost, a paid service or a purchase. State the cost and a cheaper option.
3. It changes a price, opens checkout, or starts selling something (D-2026-11-30-30).
4. It cannot be undone and matters to the business.
5. It needs an account, a signature, a credential or an approval outside the company.
6. It leaves the repository: a push, a deploy, a production migration, a release, a store
   submission, a post, a message to anyone, or a change to customer data or a production setting.

For item 6 the approval counts **only for the request in which it was given** (`AGENTS.md`
section 6, R-01). An approval last week, or for a similar step, is not an approval now. Merging to
`main` is not a request to deploy.

```mermaid
flowchart TD
  Q["You need a decision"] --> F{"Is it on the list above?"}
  F -- yes --> A["Ask the founder: decision, options, consequences, recommendation"]
  F -- no --> S{"Is it your subject?"}
  S -- yes --> D["Decide from evidence"]
  S -- no --> O["Ask the accountable role"]
  O --> D
  A --> W["Record it where the last section says, then act"]
  D --> W
```

A question to the founder has four parts: the decision needed, two or three options, the consequence
of each, and a recommendation. The founder-chief-of-staff role keeps the queues.

## Approval matrix

How to read it. The **requester** prepares the step and its evidence. The **reviewer** looks for
mistakes and must not be the author. The **approver** is one person who can say no. Role names are in
[organization.md](organization.md#ownership-matrix).

Approvers come from recorded rules: `AGENTS.md`, the decision named in the row, or the console's own
permissions. Reviewers come from the handoff rules in the roster. "None set" means that no rule names
a reviewer. It does not mean that a second look is unwelcome.

### Code and releases

| Step                        | Requester                                                      | Reviewer                                                                                     | Approver                        | Evidence needed                                                                                            | Recorded in                                                                                                    |
| --------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Merge to `main`             | Main session, for the role that did the work                   | independent-quality-auditor, or another specialist, when the brief asks for one              | Founder                         | Green `CI complete`, resolved threads, checks named in the pull request                                    | The pull request                                                                                               |
| High-risk merge             | The same                                                       | The specialist for the risk (table below), and security-auditor for a security fix           | Founder, after reading the diff | The same, plus the security or release template filled in: tests that try to break it, and the way back    | The pull request, from `.github/PULL_REQUEST_TEMPLATE/`                                                        |
| Production deploy           | infrastructure-engineer or devops-engineer                     | release-readiness-auditor, when a go or no-go is asked for                                   | Founder, in the current request | The exact commit, its required checks, the migrations it needs, and the version to go back to              | `/api/version` on the live site; the deployment platform                                                       |
| Production migration        | database-engineer                                              | application-security-engineer for access rules; privacy-engineer for personal data           | Founder, in the current request | Clean local apply, `pnpm check:migration-dependencies`, a build that works, and the order against the code | `scripts/config/production-migrations-applied.json`                                                            |
| Release: command line app   | release-manager                                                | cli-engineer; release-readiness-auditor                                                      | Founder creates the tag         | `docs/runbooks/cli-release.md`, and no open blocker for the surface                                        | The downloads index; `CHANGELOG.md`                                                                            |
| Release: Desktop            | release-manager                                                | desktop-test-engineer on the packaged app; release-readiness-auditor                         | Founder                         | `docs/runbooks/desktop-electron-macos-release.md`; `audit/blockers/38-desktop-public-release.md` closed    | The release; `CHANGELOG.md`                                                                                    |
| Release: phone apps         | app-store-release-specialist                                   | mobile-test-engineer on a store build; legal-compliance-reviewer for the store privacy forms | Founder submits                 | `docs/runbooks/mobile-store-first-release.md`                                                              | The store consoles; `CHANGELOG.md`                                                                             |
| Release: Chrome and VS Code | release-manager with app-store-release-specialist              | The extension's engineer; release-readiness-auditor                                          | Founder                         | `docs/runbooks/chrome-web-store-publish.md`, `docs/runbooks/vscode-marketplace-publish.md`                 | The store listing; `CHANGELOG.md`                                                                              |
| Rollback                    | site-reliability-engineer or backup-disaster-recovery-engineer | None set. Speed matters more                                                                 | Founder                         | What is wrong and which version was good. A rollback never undoes a migration                              | `release_events`, only when the rollback script has the database address (`docs/runbooks/release-rollback.md`) |

Which role reviews a high-risk change. Among the agents, security-auditor does these reviews, because
the agent that wrote a change never reviews it:

| The change touches                                                                                 | Reviewer                                                               |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Sign-in, sessions, credentials, scopes, separation of workspaces                                   | identity-access-security-engineer                                      |
| Secrets, content security policy, outbound traffic, tools, sandboxes, migrations, row access rules | application-security-engineer                                          |
| Consent, retention, deletion, export                                                               | privacy-engineer                                                       |
| Prices, credits, refunds, usage counting                                                           | billing-subscription-engineer                                          |
| A move of data between Local, own key and Managed Cloud                                            | application-security-engineer, with ai-platform-engineer for the route |
| Workflows, signing, store settings                                                                 | devops-engineer, cloud-security-engineer for permissions               |

The full list of high-risk areas is `docs/development/agent-workflow.md`, "High-Risk Merge Gates".
Those changes need a human review before they merge. Today the only human reviewer is the founder,
and **GitHub does not enforce it**: the live branch rule asks for no approving review, because the
author of a pull request cannot approve it (`.github/rulesets/README.md`, "One maintainer"). A filled
in reviewer line in the pull request is the only trace. A blank line is a reason to hold the merge.

A pull request that changes only files under `docs/` or Markdown files in the root starts no `CI` run
(`paths-ignore` in `.github/workflows/ci.yml`), so it cannot join the merge queue. It merges through
the break-glass window, which the founder opens and closes (`.github/rulesets/README.md`, "Break
glass").

### What the product improvement engine asks

The engine that turns what people report into changes is on `main`, not deployed, and switched off
(`docs/specs/product-improvement-engine/README.md`). Its AI employees are part of the product, not the
roles in `.claude/agents`. When it is on, code decides whom it asks:

| Step                                                                                | Always the founder?                                                                                                                          | Where the code says so                                                   |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Switch the engine on                                                                | Yes. Operations and Engineering staff may only switch it off                                                                                 | `needs` in `apps/web/lib/feature-flags/platform-levers.ts`               |
| Set its limits, change an AI employee, stop agents in an area or let them back in   | Yes. The engine also stops agents in an area by itself when a fix came back or was taken back                                                | The capability `improvement.configure`, which no staff role holds        |
| Start or merge a high-risk change, and any change for a security or billing problem | Yes, whatever the settings say                                                                                                               | `startNeedsApproval`, `decideMerge` and `riskNow`                        |
| Close a security or billing problem, or turn it into an ordinary one                | Yes                                                                                                                                          | `assertMayLeaveHighRisk` in `apps/web/lib/improvement/high-risk-kind.ts` |
| Put a merged change live                                                            | Yes, unless the founder set the automatic limit to `low` and only low-risk changes of the engine would go live                               | `decideDeploy` in `apps/web/lib/improvement/delivery/deploy-policy.ts`   |
| Merge a change of low or medium risk                                                | No. Engineering staff may approve it too, and it merges by itself when the founder raised the automatic limit that far and the checks passed | `decideMerge` in `apps/web/lib/improvement/delivery/merge-policy.ts`     |

An approval of a merge or a release holds for one commit. Both automatic limits are `none` until the
founder raises them. Raising one is a standing approval, unlike the approvals for item 6 above, which
count for one request. Lowering it takes the approval back for what has not started yet.

### Product, money and words

| Step                                        | Requester                                                           | Reviewer                                                                                                               | Approver                                                                                                                                 | Evidence needed                                                                                            | Recorded in                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Promote or roll back a model                | ai-platform-engineer                                                | ai-evaluation-engineer; application-security-engineer for a new route                                                  | Founder (D-2026-12-08-06)                                                                                                                | Gate results from `pnpm evals:gate`, or a dated founder decision, recorded as `ownerExemption` on the slot | `packages/ai/model-registry/catalog/model-families.json`; steps in `docs/runbooks/model-lifecycle.md` |
| Change which route serves a model, live     | Staff role Engineering, or ai-platform-engineer                     | None set                                                                                                               | Founder applies it                                                                                                                       | Health of the new route, a staged start, and the route to return to                                        | The console's audit log                                                                               |
| Price, plan or allowance                    | product-strategist                                                  | billing-subscription-engineer; finance-cost-analyst, in private                                                        | Founder (D-2026-11-30-30)                                                                                                                | The proposal, its effect on existing subscribers, and the notice they get (D-2026-12-02-21)                | `docs/decisions/`; then `packages/contracts/types/src/billing-catalog.ts`                             |
| Spend, a paid service, a paid test run      | The role that needs it                                              | founder-chief-of-staff writes the brief; finance-cost-analyst checks the figures in private                            | Founder                                                                                                                                  | Cost, how often, what happens without it, and a cheaper option                                             | `audit/decisions/founder-actions.md`; amounts stay private                                            |
| Credits and refunds for one account         | Staff role Support or Finance for credits; Finance only for refunds | The person's own limit is checked by the server                                                                        | The staff member inside the limit; the founder above it                                                                                  | The case and the reason                                                                                    | The console's audit log; `docs/runbooks/billing-support-and-refunds.md`                               |
| Legal and policy text                       | legal-compliance-reviewer                                           | privacy-engineer for facts about data; application-security-engineer for security claims                               | Founder. No lawyer is retained (D-2026-12-02-24)                                                                                         | Each statement provable from the code; the dated sources read                                              | `docs/compliance/policy-versions.json`, checked by `pnpm check:policy-versions`                       |
| Publish content: blog, video, post, listing | content-creator or another marketing role                           | product-marketing-strategist, through the claims gate; legal-compliance-reviewer for privacy, security or legal claims | Founder, one item at a time (D-2026-12-02-20)                                                                                            | A record that the feature was seen working on the build shown                                              | `docs/marketing/content-calendar.md`; approval list in `docs/marketing/README.md`                     |
| Help article                                | documentation-specialist                                            | None set                                                                                                               | Founder, through the merge and the deploy                                                                                                | The code or a test behind each claim (`pnpm check:support-claims`)                                         | `apps/web/content/support/`                                                                           |
| Switch a finished feature on or off         | The role that owns the feature                                      | None set. Switching off in an emergency waits for nobody                                                               | Founder. Operations and Engineering staff may use kill switches and platform controls, and Engineering may change ordinary feature flags | The conditions written for that switch                                                                     | The console's audit log                                                                               |

### Data and access

| Step                                      | Requester                                              | Reviewer                                                                   | Approver                                                          | Evidence needed                                                                       | Recorded in                                                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Give or remove a staff role               | Founder                                                | None set                                                                   | Founder only                                                      | The job that needs it                                                                 | `staff_roles` and the security audit log                                                                                                             |
| Read a customer's workspace (break-glass) | An operator, with a case and a written reason          | None                                                                       | A second, different operator. The server refuses your own request | The workspace, what will be read, for how long                                        | `support_access_events`; `docs/runbooks/break-glass-production-access.md`                                                                            |
| Open the production database by hand      | The operator                                           | None set                                                                   | Founder                                                           | One of the allowed reasons in that runbook                                            | Today, a ticket or incident record the person writes before and after, because nothing records it by itself. After the move, the server's access log |
| Delete one person's data                  | The person, from the account settings, or by a request | privacy-engineer, for a request                                            | The person. For a request, the founder after the identity check   | The account, any legal hold, and what remains by law                                  | The privacy request queue in the console; `docs/runbooks/legal-hold.md`                                                                              |
| Delete shared or production data          | The role that owns the store                           | None set. Ask backup-disaster-recovery-engineer whether it can be restored | Founder, in the current request                                   | What is lost, whether it can be restored, and proof of the backup                     | The decision or incident record                                                                                                                      |
| Delete code or documents                  | The owner of the path                                  | None set                                                                   | Founder, through the merge                                        | A search showing nothing depends on it, and where the content that is still true went | The pull request                                                                                                                                     |

With one operator, a break-glass request cannot be approved. Until a second operator exists, a
customer's workspace is not read. Ask its owner to send what you need.

## When the repository becomes private

Going private is decided and not done (D-2026-12-24-08, D-2027-01-01-02). GitHub's Free plan drops
four protections of the way we approve work. `docs/runbooks/private-repository.md` owns the switch
and lists what else stops, such as GitHub's own code and secret scanning.

| Protection today                                                                                                                                                             | After the switch                                                                                                      | State                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A pull request, green `CI complete` and the merge queue for `main`                                                                                                           | Nothing on GitHub forces it. The written rule is to merge only when `pnpm checks` is green on the commit              | **Open**: no replacement is decided that would stop a bad merge                        |
| The `release-tags` rule, which covers command line, VS Code and Chrome tags but not Desktop or phone tags                                                                    | Stops as well                                                                                                         | **Open**: who may create a release tag is a rule without a check                       |
| A required reviewer on the production environments (declared in `.github/rulesets/environments.json`). It guards only GitHub deploys, and those workflows are disabled today | A deploy through GitHub is refused unless the founder set the variable `AGI_DEPLOY_APPROVED_SHA` to that exact commit | Prepared: `scripts/production-deploy-scope.mjs`, `scripts/config/deploy-gates.json`    |
| Release keys as environment secrets                                                                                                                                          | Releases are signed on our own Mac, with the keys in its keychain                                                     | Decided (D-2026-12-25-01). Built for Desktop, designed for the other apps, not yet run |

A deploy on our own machine does not pass through GitHub at all. There the gate is that only the
founder can use the server's account (`docs/MAC_STUDIO_SETUP.md`, step 1). A paid GitHub plan would
bring the protections back. The founder decided to stay on the Free plan.

What this means for the matrix: the approvals do not change. What changes is that they are held by
discipline and by the machine, not by GitHub. Whoever approves a merge must open the pull request and
see the output of `pnpm checks --status` for its last commit: `GREEN`, and a list of what was not checked that the change does not need
(`docs/development/ci-and-deploys.md`, "Who runs what before a merge").

## Escalation by situation

Escalate early, to one owner, with the facts. Do not work around a refusal.

| Situation                                              | First                                                                                                       | Then                                                                                             | Procedure                                                                                                   |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Work is blocked by a missing access, key or approval   | Finish everything else, then hand the lead the exact step and its consequence                               | The founder queue: `audit/decisions/founder-actions.md`                                          | This page                                                                                                   |
| It is unclear who owns a file or a behaviour           | The roster, "Write-scope precedence"                                                                        | principal-software-architect                                                                     | `.agents/skills/agent-workforce/references/roster.md`                                                       |
| Two specialists disagree                               | Both report their position with evidence                                                                    | The main session decides. The founder decides only if it is a business preference                | `.agents/skills/agent-workforce/SKILL.md`, section 11                                                       |
| Two documents, or a document and the code, disagree    | The owner of the subject. The answer is found, not negotiated (`AGENTS.md` section 2)                       | `audit/registers/contradictions.md`; a conflict of intent to `audit/decisions/open-questions.md` | `audit/README.md`                                                                                           |
| A security weakness is found                           | application-security-engineer, at once. Do not write how to use it in a public place                        | The founder, if it can be used in production today                                               | `docs/security/security.md`; `docs/security/vulnerability-management.md`                                    |
| Personal data may have reached the wrong person        | The founder, immediately. The clock starts when anybody first becomes aware, so write the time down at once | privacy-engineer and legal-compliance-reviewer                                                   | `docs/runbooks/personal-data-breach.md`                                                                     |
| The product is down or badly degraded                  | The person on call. None is recorded today, so the founder                                                  | site-reliability-engineer; a rollback if a release caused it                                     | `docs/runbooks/incident-response.md`                                                                        |
| A provider fails or refuses our traffic                | site-reliability-engineer                                                                                   | ai-platform-engineer; the founder if an account needs money or a decision                        | `docs/runbooks/provider-outage.md`                                                                          |
| A customer case support cannot solve                   | The founder escalates it from the support desk                                                              | The engineer for the area; on call for the two highest severities                                | `docs/runbooks/support-operations.md`, section 4                                                            |
| A bill, a charge or a refund is wrong                  | Staff role Finance, today the founder                                                                       | billing-subscription-engineer if the system counted wrongly                                      | `docs/runbooks/billing-support-and-refunds.md`                                                              |
| A legal letter, an authority or a rights holder writes | The founder. Do not answer it                                                                               | legal-compliance-reviewer prepares the reply. `docs/runbooks/legal-hold.md` if data must be kept | `docs/runbooks/support-operations.md`, section 4, for the first step. No procedure for the reply is written |
| A rule in this folder stops sensible work              | Follow it now                                                                                               | Propose the change to the owner of the rule                                                      | `AGENTS.md` section 11                                                                                      |

## The handoff contract

Work moves between roles, sessions and people. The next one was not there, so the handover must stand
alone. Anybody who hands work over gives:

| Part            | What it says                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| Goal            | The result wanted, and what it is not                                                                           |
| Owner           | Who is accountable now, and who takes the next step                                                             |
| State           | What is done, what is not done and what is not verified. Not done comes first                                   |
| Evidence level  | Implemented, statically checked, tested, seen working, deployed, or seen in production (`AGENTS.md` section 13) |
| Files           | The paths changed, the branch or pull request, and anything not committed                                       |
| Decisions       | What was decided and why, with the decision ID if there is one                                                  |
| Risks and flaws | Known-flaws IDs, what could break, and how to undo it                                                           |
| Open questions  | One decision each, with options and a recommendation                                                            |
| Next step       | The first command to run or document to open                                                                    |

The receiver confirms the goal and the state in their own words before starting. If a part is
missing, ask for it. Do not guess.

Forms that already follow this contract: the task templates in `docs/development/agent-workflow.md`,
the report format in `.agents/skills/agent-workforce/SKILL.md` (section 12), and the Handoffs table in
the roster, which says which agent takes over in each situation. State that must survive a break goes
to `docs/work/`, not into a chat.

## Where decisions are recorded

A decision that is only in a chat or in an agent's private notes does not exist (`AGENTS.md`
section 11).

| What                                                         | Where                                                           | Who writes it               |
| ------------------------------------------------------------ | --------------------------------------------------------------- | --------------------------- |
| A decision that was made, by anyone, that others must follow | `docs/decisions/`, with an ID                                   | technical-decision-recorder |
| A choice waiting for the founder                             | `audit/decisions/founder-decisions.md`                          | founder-chief-of-staff      |
| A step only the founder can take                             | `audit/decisions/founder-actions.md`                            | founder-chief-of-staff      |
| A question nobody can answer yet                             | `audit/decisions/open-questions.md`                             | product-manager             |
| Two owners that contradict each other                        | `audit/registers/contradictions.md`                             | The wave's register writer  |
| A small choice inside one change                             | The pull request, or a comment where the code would surprise    | The author                  |
| A choice with business figures                               | The private archive. The public record says only that it exists | The founder                 |

A decision record says what was decided, on which date, by whom, why, and what it replaces. A newer
record wins over an older one, so mark the old one as superseded in the same change.
`docs/decisions/README.md` lists every record.

## Known gaps

- A human review of a high-risk change is a rule without a check, now and after the switch.
- No substitute is named for the founder. If the founder cannot be reached, nothing outward happens,
  and an incident has no commander (`audit/blockers/32-incident-response-open-gaps.md`,
  `audit/blockers/34-business-continuity-open-gaps.md`).
- No spending limit is recorded below which a role may decide alone. Every purchase is the founder's.
- A production deploy by hand runs no check that the migrations came first
  (`docs/runbooks/release-rollback.md`, "Deploying by hand").

## Related documents

- [organization.md](organization.md): who is accountable for each subject.
- `docs/architecture/release-architecture.md`, section 7: the credentials a release needs.
- `docs/runbooks/public-launch.md`: the order of steps for the launch.
- `docs/runbooks/admin-surfaces.md`: what the console can do, and who may open it.
