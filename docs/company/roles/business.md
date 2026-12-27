# Business department

Status: Current
Owner: Founder
Last updated: 2026-12-26

The business department covers the work around the product: legal and policy text, cost, product
numbers, experiments, vendors, and the plan for the next wave of work. One measure is recorded: every
row of the public trust page is checked again within the cadence that
`docs/compliance/trust-claims.json` sets (`pnpm check:trust-claims`). No other target exists.

It has six roles and no lead agent. Each answers to the main session. The founder owns every money and
legal decision. [README.md](README.md) explains how to read this page, and
[organization.md](../organization.md) maps the role names.

Two rules shape all six roles:

- **Figures stay out of the repository.** Costs, margins, revenue, invoices and user counts go to a
  private place that the brief names (D-2026-12-02-18). Here you write how a cost arises, never how
  much it is.
- **These roles have no shell.** They read, research and write. When a check must run, they return the
  command and the main session runs it.

## Roles

| Role                                                                                           | Accountable for                                                                                                        | Maintains                                                                                                                                   | Needs from others                                                                                              | Done when                                                                                     |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [legal-compliance-reviewer](../../../.claude/agents/business/legal-compliance-reviewer.md)     | Legal pages, privacy and trust statements, store privacy forms, retention wording                                      | `docs/compliance/`, `docs/runbooks/legal-hold.md`, `docs/runbooks/soc2-evidence.md`                                                         | How data really flows, from privacy-engineer; proof of security statements, from application-security-engineer | Each statement points to code or a proof, and a changed policy has its version entry          |
| [finance-cost-analyst](../../../.claude/agents/business/finance-cost-analyst.md)               | What the product costs to run, and what a choice changes                                                               | Nothing in the repository. Its analysis is private                                                                                          | Vendor bills and exports, from the founder                                                                     | Every figure has a dated source, and nothing bound for the repository holds an amount         |
| [business-operations-analyst](../../../.claude/agents/business/business-operations-analyst.md) | The list of vendors, founder steps prepared so they can be done in one sitting, procedures for recurring business work | A procedure in `docs/runbooks/` when its brief names one; it feeds `docs/compliance/vendor-register.md`                                     | Which accounts exist, from the founder                                                                         | Each prepared step says what to do, what follows, and how to see that it worked               |
| [product-analytics-reporter](../../../.claude/agents/business/product-analytics-reporter.md)   | How people move through the product: sign-up, first use, coming back                                                   | Nothing in the repository. Its reports are private                                                                                          | Events, from data-engineer; exports, from the founder                                                          | Each figure names its event, period and group, and nobody can be identified                   |
| [experiment-tracker](../../../.claude/agents/business/experiment-tracker.md)                   | One honest record of every experiment, from idea to decision                                                           | The experiment log its brief names; when granted, the result and decision fields of `packages/contracts/types/src/experiment-registry.json` | A readout, and a decision from product-manager                                                                 | The result was judged by the measure chosen before the start, and the decision has its record |
| [sprint-planner](../../../.claude/agents/business/sprint-planner.md)                           | The next small wave: who does what, in which files, in what order                                                      | The plan file its brief names                                                                                                               | A ranked list, from product-prioritization-specialist                                                          | Each task has one owner, no two tasks share a file, and each says what proves it              |

`docs/compliance/` holds our reading of the law and the store rules. The published legal pages are
code in `apps/web/app/`, and `docs/compliance/README.md` lists them. The definitions of the product
numbers are in `docs/product/success-metrics.md`, which product-manager owns. How cost is counted is in
`docs/architecture/cost-accounting.md`.

## Decisions

These roles advise more than they decide. Where no source gives a role a power, it proposes and the
main session decides. The approval matrix is in
[decisions-and-approvals.md](../decisions-and-approvals.md).

| Role                        | Decides alone                                                                                  | Needs approval from                                                                                                   | Hands over to                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| legal-compliance-reviewer   | Wording, when the published practice of the leading products settles it. The stricter one wins | Founder: publishing, a business choice inside a text, any filing or registration                                      | web-frontend-engineer or mobile-engineer, who place the text                 |
| finance-cost-analyst        | How a cost is counted and which cheaper option to name                                         | Founder: every spend, with its ceiling                                                                                | founder-chief-of-staff, for the queue; the engineer who owns the cost driver |
| business-operations-analyst | How a step is described and checked                                                            | Founder: opening, closing, paying or writing to a vendor. legal-compliance-reviewer: a vendor that sees customer data | founder-chief-of-staff, who keeps the queue                                  |
| product-analytics-reporter  | How a figure is defined and which group is too small to show                                   | data-engineer: a new event. Founder: any export from production                                                       | product-manager and experiment-tracker                                       |
| experiment-tracker          | Whether an experiment was declared properly and how its result reads                           | product-manager: ship, change or stop. Founder: an experiment that costs money                                        | technical-decision-recorder                                                  |
| sprint-planner              | How ranked work is cut into tasks and waves. It never changes the ranking                      | Main session: starting the wave. product-prioritization-specialist: a doubt about the ranking                         | technical-program-manager                                                    |

An experiment on price, plan rights, usage, safety, abuse, approvals, policy or consent is refused, not
approved: `pnpm check:experiments` rejects it. No lawyer is retained (D-2026-12-02-24), so a draft
never claims to be legal advice. Legal and policy text is written by the Opus model only
(`CLAUDE.md`, "Delegation and models").

## Escalation

The general rule is in [decisions-and-approvals.md](../decisions-and-approvals.md). In this
department:

- **A letter from a lawyer, an authority or a rights holder arrives.** The founder gets it, and nobody
  answers it. legal-compliance-reviewer prepares a reply. If data must be kept, follow
  `docs/runbooks/legal-hold.md` before anything is deleted.
- **A public statement is not true.** Do not wait for the next review. Prepare the correction or
  the removal at once and tell the role that owns the page. The founder approves putting it live.
- **A cost jumps without an explanation.** finance-cost-analyst tells the founder in private.
  ai-platform-engineer or infrastructure-engineer looks for the cause.
- **A vendor receives customer data and is not on the subprocessor page.** Tell the founder, legal-compliance-reviewer and
  privacy-engineer. No new use of it starts until they have looked. The automatic check covers model providers only.
- **An account name, an amount or a customer's name reached the repository.** Tell the main session at
  once. Deleting the line is not enough, because Git keeps it.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No
hiring plan is recorded, so the groups below are a suggestion.

| First hire                                 | Takes these roles together                        | Staff role in the console |
| ------------------------------------------ | ------------------------------------------------- | ------------------------- |
| Finance and operations                     | finance-cost-analyst, business-operations-analyst | Finance                   |
| Data analyst                               | product-analytics-reporter, experiment-tracker    | Analyst                   |
| Legal and compliance, or an outside lawyer | legal-compliance-reviewer                         | None                      |

sprint-planner is not a hire. It serves whoever coordinates the engineering work.

**Access.** The Finance role reads revenue, cost and refund cases, and gives credits and refunds up to
its limit. The Analyst role reads totals, revenue, cost and experiments, and no single account. Both are
described in `docs/specs/ceo-dashboard/staff-roles.md`. A role works only when `AGI_STAFF_EMAIL_DOMAINS` is set; its value in
production is not known, and the console does not work there while the database is paused. Give the private figures separately, only to
the person who needs them. Ask the founder for the private business archive; its place is deliberately not
written here. It is where this repository sends vendor invoices, the monthly figures and unit prices. Not needed: write access to the code, the production database, platform
administrator, and the vendor accounts, until the founder hands one over.

Recording a vendor invoice is still a write to the production database, so it stays with the founder
or a person the founder names (`docs/runbooks/infrastructure-cost-allocation.md`).

**First week, in this order**

1. `docs/product/definition.md` and `docs/product/commercial.md`: what we sell and what is not open yet.
2. Finance: `docs/architecture/billing-and-pricing.md`, `docs/architecture/cost-accounting.md`,
   `docs/runbooks/billing-support-and-refunds.md`, `docs/runbooks/infrastructure-cost-allocation.md`.
3. Data: `docs/product/success-metrics.md`, `docs/architecture/data-and-analytics.md`,
   `docs/runbooks/admin-surfaces.md`, `docs/architecture/administration.md`.
4. Legal: `docs/compliance/README.md`, `docs/compliance/records-of-processing.md`, then every page
   that `/legal` lists.
5. `audit/decisions/founder-actions.md`: the entries marked Billing, Legal, Compliance and Privacy.

**First tasks**

1. Finance: compare `docs/compliance/vendor-register.md` with the bills the founder holds, and list
   what is missing on either side.
2. Data: name five questions the founder asks often, and say for each if an event can answer it today.
3. Legal: read again the trust rows with the oldest review date.

**What the agents keep doing.** First drafts from dated public sources, the comparison of a statement
with the code, cost models, prepared founder steps, and wave plans. The person checks the sources and
signs off before a draft goes to the founder.

## Known gaps

- Analytics describe only people who agreed to them. That share is not recorded, so do not present a
  figure as "all users".
- `packages/contracts/types/src/experiment-registry.json` is empty: no product experiment is declared.
- No customer interview or price test has been recorded
  (`audit/plan/first-customer-validation.md`, checked 2026-12-12).
- Bookkeeping, company tax, payroll and insurance have no role and no procedure in this repository.
  How they are handled is unknown here: open question 54 in `audit/decisions/open-questions.md`. The
  tax registrations we hold and still need are in `docs/architecture/billing-and-pricing.md`, "Tax
  registration", and `audit/decisions/founder-actions.md`, "[Billing] Tax registrations before the first
  web sale".
