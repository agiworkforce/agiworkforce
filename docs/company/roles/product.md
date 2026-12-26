# Product roles

Status: Current
Owner: product-manager
Last updated: 2026-12-26

Product decides what AGI must do, for whom and in which plan, from dated evidence. It writes no code.
Which measures exist, and that none has a target yet, is in `docs/product/success-metrics.md`. The
department's own work has no recorded measure.

This page adds what the agent files do not say. How to read it is in [README.md](README.md). The
general approval and escalation rules are in
[decisions-and-approvals.md](../decisions-and-approvals.md). Titles such as "head of product" have no
agent; the "Founder title map" in `.agents/skills/agent-workforce/references/roster.md` says who holds
that work.

## How a finding becomes work

```mermaid
flowchart LR
  R["Competitor researcher: what the leaders do"] --> M["Product manager: requirement or spec"]
  B["Feedback analyst: what users report"] --> M
  G["Product analyst: what is missing in ours"] --> M
  S["Strategist: which plan, which bet"] --> M
  M --> P["Prioritization: rank and release class"]
  P --> T["Program manager: waves"]
```

Defects take a shorter way. The feedback analyst or the product analyst proposes a row for
`audit/registers/known-flaws.md`, qa-lead has it reproduced, and prioritization ranks it.

## Roles

| Role                                                                                                      | Accountable for                                                 | Documents it maintains                                                                                                                                                                                                 | Needs from others                                                                                            | Done when                                                                                                                   |
| --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| [product-manager](../../../.claude/agents/product/product-manager.md)                                     | What each surface must do, and how a tester can tell            | `docs/product/`, except `docs/product/commercial.md` and the generated `docs/product/surface-feature-matrix.md`; `docs/specs/`; `audit/decisions/open-questions.md`; `audit/blockers/30-product-definition-p0-gaps.md` | Dated leader evidence; the gap table; a placement from principal-software-architect; the founder's answers   | Each requirement cites a decision or evidence, and each acceptance criterion names the surface and what a person would see  |
| [product-strategist](../../../.claude/agents/product/product-strategist.md)                               | Where we compete, and what Free and the paid plans include      | `docs/product/commercial.md`                                                                                                                                                                                           | Comparisons no older than the freshness policy; private figures from finance-cost-analyst                    | The memo gives two or three options and a recommendation, and `commercial.md` matches the recorded decisions                |
| [product-analyst](../../../.claude/agents/product/product-analyst.md)                                     | How far each surface is from its requirement                    | `audit/registers/capability-gaps.csv`                                                                                                                                                                                  | The requirement; evidence records; a run in the app when no record exists                                    | Each cell has a status and a file, line or record behind it, and says "never verified" where nothing exists                 |
| [market-competitor-researcher](../../../.claude/agents/product/market-competitor-researcher.md)           | What the leading products really do today                       | `docs/research/`; `knowledge-base/50-competitors/` when the brief names it                                                                                                                                             | The question the research must answer; captures from a signed-in session, supplied by the main session or QA | Each claim has an official address, a date, the plan and platform, and one label: documented, observed, inferred or unknown |
| [customer-feedback-analyst](../../../.claude/agents/product/customer-feedback-analyst.md)                 | What users report, without duplicates and without personal data | None standing. The brief names the path of the anonymised result                                                                                                                                                       | The feedback itself, which it never fetches; the matching defect list; qa-lead to reproduce                  | Each report links to a known item or a proposed new one, and a last search of the output finds no email, name or account    |
| [product-prioritization-specialist](../../../.claude/agents/product/product-prioritization-specialist.md) | A defensible order for blockers, defects and gaps               | `audit/registers/release-classification.csv`, when the brief grants it                                                                                                                                                 | Current rows and evidence; the Launch Lock in `docs/product/definition.md`; qa-lead for missing evidence     | Every rank has a one-line reason, a cut line is drawn, and each deferral names the decision it needs                        |

`docs/product/surface-feature-matrix.md` comes from `pnpm generate:surface-feature-matrix`. Nobody
edits it by hand.

None of these six roles has a shell. Each returns the checks to run, and the main session runs them.

## Decisions

Where no source gives a role a decision, the role proposes and the main session decides. That is the
default for every row below.

| Role                              | Decides alone                                                                                              | Needs approval from                                                                                                                                          | Hands over to                                                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| product-manager                   | Product behaviour that research and recorded decisions settle, such as what an empty state does            | Founder: product direction, a promise about privacy, a commercial priority, accepted risk (D-2026-11-28-00)                                                  | technical-decision-recorder for the record; principal-software-architect for placement; legal-compliance-reviewer for policy text |
| product-strategist                | Which options to put forward and which one to recommend; how `commercial.md` words a decision already made | Founder: every price, plan, allowance or checkout change (D-2026-11-30-30). It returns options, never commitments                                            | billing-subscription-engineer for plan code; product-marketing-strategist for messages                                            |
| product-analyst                   | The status of a cell, never above its evidence; whether something is a gap or a defect                     | test-evidence-analyst writes ledger cells and cross-platform-integration-engineer writes the surface map. The analyst only proposes both                     | product-prioritization-specialist for ranking; product-manager for requirement mistakes                                           |
| market-competitor-researcher      | Which official sources to use and which label a claim gets                                                 | Founder, for any sign-up, trial, purchase or login at another company                                                                                        | product-manager and product-strategist, who decide what it means for us                                                           |
| customer-feedback-analyst         | How reports are grouped and classed                                                                        | The register writer of the wave, for a new defect row. Founder, for any reply to a user                                                                      | qa-lead for reproduction; customer-support-specialist for the answer; product-manager for requests                                |
| product-prioritization-specialist | The proposed order, release class and cut line                                                             | Founder, to waive a Critical or High defect in release scope. Reclassifying a protected defect needs a `not-protected:` reason in the file (D-2026-11-28-31) | technical-program-manager for waves; founder-chief-of-staff for a deferral that needs a decision                                  |

What a competitor does is evidence. It is never permission to build, copy or spend. Follow the
principle and never the code or the text (`docs/product/competitive-guidance.md`).

## Escalation

Only what differs from the general rule:

| Situation                                                         | Stop and go to                                                                                                       |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Two requirements contradict each other and no decision settles it | product-manager writes the question in `audit/decisions/open-questions.md`. Do not pick one quietly                  |
| A question is about engineering, not the product                  | It does not go in the open questions. The owning engineer decides and records it                                     |
| Leader evidence is older than the freshness policy                | Ask market-competitor-researcher to refresh it before deciding (`docs/product/competitive-guidance.md`, section 3.3) |
| Feedback contains personal data in a place it should not be       | Stop, do not copy it further, and follow the personal data row of the general escalation table                       |
| Feedback describes a security weakness                            | application-security-engineer at once, not the feedback queue                                                        |
| An analysis needs cost, margin or revenue                         | finance-cost-analyst, on a private path. Such a figure never enters this repository (D-2026-12-02-18)                |

## If a person takes over

What follows is a suggestion. No hiring plan is recorded. The general steps are in
[organization.md](../organization.md#when-a-person-takes-over-a-role).

**Which roles to combine.** A first product manager can take product-manager, product-analyst and
product-prioritization-specialist: one person states the requirement, sees the gap and ranks it.
Strategy stays with the founder longest, because its decisions are about plans and prices. Research and
feedback analysis are the easiest to leave with agents. A second hire, when there is real user
feedback, takes feedback and research.

**Access.** Read access to the repository is enough to start, and write access follows for documents.
In the console the Analyst role reads totals and trends, revenue and margin included, and changes
nothing. It does not show feedback: reading feedback and tickets needs the Support role. No staff role
shows a customer's chats; Support reads support conversations only. The matrix is in
`docs/specs/ceo-dashboard/staff-roles.md`. Whether staff access is set up in production is not recorded
([organization.md](../organization.md#staff-roles-for-people)).

**Read in the first week, in this order.**

1. `docs/product/definition.md`, whole.
2. `docs/product/requirements.md`, sections 1 to 5, then the area you will own.
3. `docs/product/suite.md` and `docs/product/commercial.md`.
4. `docs/product/roadmap.md` and `docs/product/success-metrics.md`.
5. `docs/product/demo-journeys.md`. Do one journey yourself as a Free user, on a local
   build with a test account (`docs/development/local-test-accounts.md`).
6. `audit/decisions/open-questions.md`, `audit/blockers/30-product-definition-p0-gaps.md` and
   `audit/registers/capability-gaps.csv`.
7. `docs/product/competitive-guidance.md`, sections 1 to 3.

**First tasks.**

1. Follow one P0 gap of blocker 30 from its requirement to the code and the evidence. Say what remains.
2. Take one founder question from `audit/decisions/open-questions.md` and prepare it with options, the
   consequence of each and a recommendation.
3. Read the rows whose owner is Product in `audit/registers/capability-gaps.csv` and confirm that each
   decision still fits the roadmap.
4. Rewrite one vague acceptance criterion so that a tester could answer yes or no.

**What an agent keeps doing.** Reading official pages and dating them; tracing a feature through six
surfaces; grouping feedback and removing personal data; drafting requirements and specs; scoring the
long defect list. The person chooses, talks to users and answers for the result. Talking to users needs
the founder's approval first, like every message that leaves the company.

## Known gaps

- There were no users to learn from on 2026-12-02 (D-2026-12-02-05), and no interview is recorded. The
  plan is `audit/plan/first-customer-validation.md`, and its status is Proposed.
- No product measure has a target, so ranking uses release impact and risk, not user impact.
- Effort in a ranking is an estimate from the code and must be marked as inferred.

## Related documents

- `docs/product/README.md`: the documents this department owns.
- `docs/specs/README.md`: how a spec is written and when it is deleted.
- `docs/research/README.md`: the dated research and how to use it.
- [design.md](design.md), [leadership.md](leadership.md), [business.md](business.md): the departments it
  works with most.
