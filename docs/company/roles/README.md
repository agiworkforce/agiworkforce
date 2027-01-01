# Role pages

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-31

How to read a role in this company, what a complete role description contains, and where each part
of it is written. Read this before you open a department page, take over a role, or define a new one.

This page owns the format. It does not own who is accountable for what
([../organization.md](../organization.md)), who approves what
([../decisions-and-approvals.md](../decisions-and-approvals.md)), or the instructions an AI
specialist works from (its file in `.claude/agents/`).

The "AI employees" in the product improvement console are not these roles. They are part of the product,
the founder sets them there, and `docs/specs/product-improvement-engine/README.md` describes them.

## A role is not an agent

A role is a responsibility that somebody answers for. An agent is a worker with instructions. Until
2026-12-31 each of the 90 roles had an agent file of its own, and every session loaded all of them.
Now 16 agents do the same work, and the roles, their decision rights and their approvals are
unchanged.

| File                                        | Read by                        | Holds                                                                                     |
| ------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| The agent file, `.claude/agents/<agent>.md` | The agent, each time it starts | The code it writes, the traps and the checks                                              |
| The department page in this folder          | People, and the main session   | What each role answers for: inputs, decision rights, dependencies, completion, escalation |

| Agent                                                                                     | Roles whose work it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [web-frontend-engineer](../../../.claude/agents/web-frontend-engineer.md)                 | web-frontend-engineer, cross-platform-integration-engineer, product-design-engineer, design-system-engineer, accessibility-specialist, localization-specialist, ux-researcher, user-onboarding-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [backend-engineer](../../../.claude/agents/backend-engineer.md)                           | backend-engineer, api-integration-engineer, data-engineer, identity-access-security-engineer, privacy-engineer, trust-safety-specialist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [billing-subscription-engineer](../../../.claude/agents/billing-subscription-engineer.md) | billing-subscription-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [database-engineer](../../../.claude/agents/database-engineer.md)                         | database-engineer, database-administrator                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [ai-platform-engineer](../../../.claude/agents/ai-platform-engineer.md)                   | ai-platform-engineer, ai-evaluation-engineer, llm-engineer, agent-systems-engineer, memory-rag-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [mobile-engineer](../../../.claude/agents/mobile-engineer.md)                             | mobile-engineer, ios-engineer, android-engineer, app-store-release-specialist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [native-engineer](../../../.claude/agents/native-engineer.md)                             | desktop-engineer, cli-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [extension-engineer](../../../.claude/agents/extension-engineer.md)                       | chrome-extension-engineer, vscode-extension-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [devops-engineer](../../../.claude/agents/devops-engineer.md)                             | devops-engineer, infrastructure-engineer, site-reliability-engineer, backup-disaster-recovery-engineer, cloud-security-engineer, release-manager, engineering-process-manager, developer-experience-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [qa-engineer](../../../.claude/agents/qa-engineer.md)                                     | qa-lead, test-evidence-analyst, frontend-test-engineer, api-test-engineer, integration-test-engineer, cross-platform-e2e-engineer, desktop-test-engineer, mobile-test-engineer, performance-test-engineer, regression-test-engineer, reliability-test-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| [security-auditor](../../../.claude/agents/security-auditor.md)                           | security-auditor, application-security-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| [content-and-policy-writer](../../../.claude/agents/content-and-policy-writer.md)         | legal-compliance-reviewer, product-manager, product-strategist, product-analyst, product-prioritization-specialist, market-competitor-researcher, customer-feedback-analyst, brand-strategist, content-creator, demo-video-producer, developer-advocate, growth-experiment-specialist, product-hunt-launch-specialist, product-marketing-strategist, reddit-community-manager, seo-aeo-geo-specialist, social-media-manager, app-store-optimization-specialist, customer-support-specialist, documentation-specialist, support-analytics-reporter, business-operations-analyst, experiment-tracker, finance-cost-analyst, product-analytics-reporter, beta-testing-coordinator, launch-operations-manager |
| [orch-principal](../../../.claude/agents/orch-principal.md)                               | founder-chief-of-staff, principal-software-architect, principal-software-engineer, technical-program-manager, sprint-planner, project-knowledge-manager, technical-decision-recorder, technical-documentation-engineer, performance-optimization-engineer                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| [orch-assessor](../../../.claude/agents/orch-assessor.md)                                 | independent-quality-auditor, engineering-standards-auditor, release-readiness-auditor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

[Explore](../../../.claude/agents/Explore.md) (read-only search) and
[orch-builder](../../../.claude/agents/orch-builder.md) (a scoped task no specialist covers) hold no role.

A change to an agent file changes how the agent behaves. The product improvement runner also hands the
matching agent file to its own model as text (`repositoryRules` in
`tools/improvement-runner/src/rules.ts`). devops-engineer owns those files.

## The department pages

| Page                                                     | Roles |
| -------------------------------------------------------- | ----- |
| [leadership.md](leadership.md)                           | 5     |
| [product.md](product.md)                                 | 6     |
| [design.md](design.md)                                   | 5     |
| [knowledge.md](knowledge.md)                             | 5     |
| [platform.md](platform.md)                               | 11    |
| [apps.md](apps.md)                                       | 9     |
| [quality.md](quality.md)                                 | 12    |
| [security-infrastructure.md](security-infrastructure.md) | 11    |
| [release.md](release.md)                                 | 6     |
| [support.md](support.md)                                 | 3     |
| [marketing.md](marketing.md)                             | 11    |
| [business.md](business.md)                               | 6     |

## The fourteen fields

A role is fully described when these fourteen questions have an answer. The last column says where.
"Roster" is `.agents/skills/agent-workforce/references/roster.md`.

| #   | Field            | The question it answers                                             | Where it is written                                                                    |
| --- | ---------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Purpose          | Why does this role exist?                                           | Department page: "Accountable for"                                                     |
| 2   | Responsibilities | What does it do, again and again?                                   | Department page: "Accountable for"                                                     |
| 3   | Ownership        | Which files may it change, and which subject is it accountable for? | Roster for files; subjects in the ownership matrix                                     |
| 4   | Inputs           | What does it need from others before it can start?                  | Department page                                                                        |
| 5   | Deliverables     | What does it hand over when it finishes?                            | Department page: "Done when" and "Hands over to"                                       |
| 6   | Reads            | Which documents must it know first?                                 | Agent file: "Read first", "What you must know"; for a person, "If a person takes over" |
| 7   | Maintains        | Which documents must it keep true?                                  | Department page, from the write scope of each role                                     |
| 8   | Tools            | What can it use, and what is it denied?                             | Agent file: the block at the top; for a person, the access listed on the role page     |
| 9   | Decides alone    | What may it settle without asking?                                  | Department page                                                                        |
| 10  | Needs approval   | What must somebody else approve, and who?                           | Department page, pointing at the approval matrix                                       |
| 11  | Depends on       | Which roles must finish something first?                            | Department page                                                                        |
| 12  | Done when        | How do we know the work is complete?                                | Department page; the shared levels in `AGENTS.md` section 13                           |
| 13  | Escalates to     | Whom does it tell when it is blocked or finds something serious?    | Department page, pointing at the escalation table                                      |
| 14  | Hands over       | To whom does the work go next, and in what form?                    | Department page; the handoff contract                                                  |

### Four rules that hold for every role

The pages do not repeat these:

- **Nobody acts outside the repository without the founder's approval for that request**
  ([approvals](../decisions-and-approvals.md#what-always-needs-the-founder)).
- **AI specialists do not commit.** They return their changes and the main session commits them.
- **Every result names its evidence level.** Code that exists has not yet been seen working.
- **A problem found outside your scope is reported to its owner,** not fixed quietly and not ignored.

## How to use a page

1. Start from the task. The Handoffs table in
   `.agents/skills/agent-workforce/references/roster.md` says which agent takes which situation.
2. Read the department page: what the department needs, may decide and must ask.
3. Open the agent that does the work of the role.
4. To have an AI specialist do the work, ask the main session for the outcome and name the role if you
   know it. The main session writes the brief: `.agents/skills/agent-workforce/SKILL.md`, section 3.

## A filled example: release-manager

This is what the fourteen answers look like for one role.

| Field            | release-manager                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Purpose          | Keeps versions, signing steps and release records ready on every surface, so the founder can start a release with one known command                                                                                      |
| Responsibilities | Version numbers, release criteria, the release runbooks and scripts, the changelog, the ordered steps for the founder                                                                                                    |
| Ownership        | `scripts/release/`, `scripts/public-export/`, `public-repos/`, `CHANGELOG.md` and the release runbooks. Accountable for "Versions and releases"                                                                          |
| Inputs           | A commit on `main` with green checks; test results from the surface test engineer; store texts from app-store-release-specialist; the list of open blockers                                                              |
| Deliverables     | Version and record changes, the results of the checks, the criteria per surface with pass, fail or unknown, and the exact commands for the founder                                                                       |
| Reads            | `docs/development/ci-and-deploys.md`, the runbook of the surface, `packages/contracts/types/src/version-registry.json`, `audit/blockers/`                                                                                |
| Maintains        | `docs/runbooks/cli-release.md`, `docs/runbooks/desktop-electron-macos-release.md`, `docs/runbooks/desktop-macos-release.md`, `docs/runbooks/mobile-eas-signing.md`, `docs/runbooks/public-front-repo.md`, `CHANGELOG.md` |
| Tools            | Reads, edits and runs commands in the repository. It cannot start other agents                                                                                                                                           |
| Decides alone    | The next version number inside the versioning rules, the order of release steps, and that a candidate is not ready                                                                                                       |
| Needs approval   | Every tag, publication, store submission and signing key: the founder, in the current request                                                                                                                            |
| Depends on       | The surface engineer for the build; qa-lead for the test plan; devops-engineer for the workflows                                                                                                                         |
| Done when        | Each release check passes on the exact release commit, and each criterion cites its evidence or says "unknown"                                                                                                           |
| Escalates to     | The main session for a failed check; the founder for a missing key or account; site-reliability-engineer if a released version harms users                                                                               |
| Hands over       | release-readiness-auditor for the go or no-go; the founder for the outward step; customer-support-specialist with what users will notice                                                                                 |

## Template for a new human role

Use this when a person joins and no page fits, or when a person takes a role an agent holds today.
Put the filled table on the department page under the heading "Human role: name of the role". Never
write the person's name, pay or private details: the page describes the job.

Replace every instruction in the right column. If an answer is not known, write that it is unknown
and who will settle it.

```markdown
## Human role: <name of the role>

| Field            | Answer                                                               |
| ---------------- | -------------------------------------------------------------------- |
| Purpose          | <one sentence: what would go wrong without this role>                |
| Responsibilities | <three to six recurring duties, each starting with a verb>           |
| Ownership        | <subjects from the ownership matrix; paths for `.github/CODEOWNERS`> |
| Inputs           | <what arrives, from which role, how often>                           |
| Deliverables     | <what the person produces, in which form, for whom>                  |
| Reads            | <first-day documents, then the ones for this job, in order>          |
| Maintains        | <documents the person must keep true>                                |
| Tools            | <repository access, staff role in the console, outside accounts>     |
| Decides alone    | <decisions, with the limit of each>                                  |
| Needs approval   | <rows of the approval matrix that apply>                             |
| Depends on       | <roles that must deliver first>                                      |
| Done when        | <how somebody else can check that the work is complete>              |
| Escalates to     | <one role for daily problems, one for urgent ones>                   |
| Hands over       | <who receives the work, and who covers an absence>                   |

Agents this person directs: <links to agent files>
Reports to: <role>
Access reviewed on: <date>
```

Then finish the job in the same change:

1. In the ownership matrix of [../organization.md](../organization.md#ownership-matrix), make the
   person's role the accountable one and move the agent to supporting. A subject never has two
   accountable roles.
2. Add the approvals that move to the person to
   [../decisions-and-approvals.md](../decisions-and-approvals.md#approval-matrix). A right that was
   the founder's moves only with a decision record.
3. Follow "When a person takes over a role" in
   [../organization.md](../organization.md#when-a-person-takes-over-a-role) for access and the first
   week.

## Keeping the pages true

- A new, renamed or removed agent file changes the table above and the roster in the same commit;
  `pnpm check:doc-registry` fails when this page does not list an agent.
- A new or removed role changes its department page, the counts here and [titles.md](titles.md).

## Related documents

- `docs/development/agent-workflow.md`: how people and agents divide the work.
- `docs/specs/ceo-dashboard/staff-roles.md`: the permissions of each staff role.
- [Claude Code subagents](https://code.claude.com/docs/en/sub-agents) (read 2026-12-26): what the
  settings at the top of an agent file mean.
