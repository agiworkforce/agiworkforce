# Support department

Status: Current
Owner: customer-support-specialist
Last updated: 2026-12-26

This department answers people who use the product, keeps the help pages true, and sends each fault to someone who can fix it. It has three roles. The agents prepare answers and never contact a user. A person with the Support staff role can reply in the support desk.

It is measured against the response commitments in `docs/runbooks/support-operations.md`, sections 2 and 14. The product records each missed deadline, and the desk has an overview (`apps/web/app/api/support/staff/metrics/route.ts`). No result has been reported, and no target for resolution or satisfaction is recorded.

[roles/README.md](README.md) explains how to read this page. No source names a head of the department, so the page is held by the role that answers for customer support. For management titles, see "Founder title map" in `.agents/skills/agent-workforce/references/roster.md`.

## Roles

Each name links to the full definition. "Done when" adds to the general meaning of done in `AGENTS.md` section 13.

| Role                                                                                          | Accountable for                                                                     | Documents it maintains                                                        | Needs from others                                                                                         | Done when                                                                                                         |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [customer-support-specialist](../../../.claude/agents/support/customer-support-specialist.md) | Matching each request to an answer, a known fault or an owner; the prepared answers | `docs/runbooks/support-operations.md`                                         | The requests, with personal data removed; the state of a fix from the engineer who owns it                | Every request links an article, a fault ID or the reason it is new, and no output names a person                  |
| [documentation-specialist](../../../.claude/agents/support/documentation-specialist.md)       | Help articles and user guides that are true for each surface and plan               | `apps/web/content/support/`, `apps/web/content/docs/` except its `api` folder | What changed in a release from the surface engineers; evidence that a feature works; gaps found in triage | Each factual sentence has a proof, the articles' checks pass, and the assistant's copy of the articles is rebuilt |
| [support-analytics-reporter](../../../.claude/agents/support/support-analytics-reporter.md)   | How much support there is, about what, and how well it is resolved                  | None in the repository. Its reports are private                               | Totals without personal data, which the founder exports                                                   | Every number has a source, a period and a definition, and small groups are hidden                                 |

Two neighbours are often confused with this department. customer-feedback-analyst, in [product](product.md), turns opinions and requests into themes. developer-advocate, in [marketing](marketing.md), owns the pages about the public API.

## Decisions

"Decides alone" means inside the paths its brief grants. Where the sources give no power, the role proposes and the main session decides. Who approves a help article, a refund, or access to a customer's workspace is in [decisions-and-approvals.md](../decisions-and-approvals.md#approval-matrix).

| Role                        | Decides alone                                                                                    | Needs approval from                                                                                                                                                             | Hands over to                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| customer-support-specialist | Which answer or owner a request gets; the wording of a prepared answer that repeats an article   | Founder, to send any reply as an agent; legal-compliance-reviewer for a policy or legal question                                                                                | documentation-specialist for an article; qa-lead to reproduce a fault; site-reliability-engineer for an incident |
| documentation-specialist    | The structure and wording of an article, and leaving out a claim it cannot prove                 | legal-compliance-reviewer for legal pages; web-frontend-engineer for the page code and an article's entry in `apps/web/lib/support/doc-metadata.ts`, unless the brief grants it | customer-support-specialist for prepared answers; localization-specialist for translations                       |
| support-analytics-reporter  | How a number is worked out once the lead has agreed its definition; calling a trend inconclusive | The main session, for the period and definitions; founder, for each export                                                                                                      | finance-cost-analyst for cost; data-engineer for a missing measurement                                           |

A **person** with the Support staff role has powers the agents do not. They may read cases, reply, add notes, assign, change status and priority, and take a conversation over from the assistant (`docs/runbooks/support-operations.md`, section 12). They may also reset one account's usage, and give banked resets and credits, inside limits the founder sets. `docs/architecture/administration.md` lists what each staff role is for.

The same person may **not** decide a refund, change a plan, an email address, an owner or a password, escalate a case to engineering, or restore access to an account. Refunds go to the Finance role, and the last two to the founder. A plan, an owner or a password is changed by the customer, from their own signed-in settings.

When two texts disagree, there is a fixed order: the help article wins over the prepared answer, the code wins over both, and the article is corrected first.

## Escalation

The general table is in [decisions-and-approvals.md](../decisions-and-approvals.md#escalation-by-situation), and the path of one case is in `docs/runbooks/support-operations.md`, section 4. This department differs in these cases.

- **Several people report the same thing within a short time.** Read `/status` and the alerts before treating the reports as separate faults. If the platform is at fault, it is an incident.
- **Someone has lost every way to sign in.** Take the request and stop. What proves that a person owns the account is not decided. Until the founder decides it, nobody uses the recovery controls (`docs/runbooks/support-operations.md`, section 5).
- **Somebody appeals a suspension.** The case goes to the founder at once. If it was written while signed out, say nothing about the account (`docs/runbooks/admin-surfaces.md`, "Suspending an account, and answering an appeal").
- **A report mentions somebody else's data.** Do not ask for more of it, and do not copy it into notes. Tell the founder at once and follow `docs/runbooks/personal-data-breach.md`.
- **A customer cannot use the product because of a disability.** The case keeps the highest priority, whoever reports it, and accessibility-specialist looks at the cause.
- **A customer asks for a date, a price or a promise.** Link the page that carries it. If no page does, say that you do not know.

## If a person takes over

[organization.md](../organization.md#when-a-person-takes-over-a-role) has the general steps. No hiring plan is recorded, so what follows is a suggestion.

**Combine the roles into one job.** A first support specialist can hold all three roles: answering cases, correcting articles and reading the totals. Split off the help pages when article work no longer fits beside the daily cases.

**Access.**

| Access                 | Given                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console role           | Support. The page is `/admin/staff/support`, and the desk is `/admin/support`. The steps are in `docs/runbooks/admin-surfaces.md`, "Give someone a role"        |
| Repository             | Read. Write only if the person edits help articles through pull requests                                                                                        |
| The support inbox      | Yes. Two addresses exist: the published one and the one that receives alerts (`docs/runbooks/support-operations.md`, section 1). Check that somebody reads both |
| A customer's workspace | No. It needs a time-limited grant that a second operator approves, and there is no second operator                                                              |
| Finance role           | No. An account holds one role, and the person who asks for a refund should not be the one who decides it                                                        |

**First week, in order.** Start with the support row in [the company page](../README.md#what-to-read-first-by-job). Then read:

1. `docs/runbooks/support-operations.md`: sections 1 to 5, 12 and 13 before opening the desk, and the rest during the week.
2. `docs/runbooks/billing-support-and-refunds.md`, for money questions.
3. The help centre as a user sees it, then the same articles in `apps/web/content/support/`.
4. `docs/runbooks/incident-response.md`, "Customer notice" and "Severity".
5. `docs/runbooks/organization-policy-lockout.md`, for a workspace locked out by its own rule.
6. `apps/web/lib/surface-status.ts`, to know what a user can have at all.

**First tasks.**

- Compare every prepared answer in section 7 with the article it names, and correct what differs.
- Take one test case through the desk on a local build with the Support role: open it, reply, add a note, resolve it. The recorded run of 2026-12-13 used the founder's role (`apps/web/e2e/support-desk-journey.spec.ts`), so the Support role was not driven. The same test runs as Support when `SUPPORT_DESK_JOURNEY_STAFF` is `support`.
- Write a proposal for the founder on what proves account ownership in a recovery request. Without it a locked-out customer cannot be helped.
- Report one article that is wrong or missing, with the change it needs.

**What the agents keep doing.** Sorting requests, finding the matching fault, drafting replies and articles, checking claims against the code, and preparing the weekly totals. The product's own support assistant is a different thing: it is part of the product, answers from the help articles, and is described in section 1 of the runbook. The person reads every draft before it reaches a customer.

## Known gaps

- Nobody confirms yet that the published mailbox is read. It is a founder step for the launch (`docs/runbooks/public-launch.md`, "Go or no-go: the company").
- Whether anybody can hold the Support role in production is not recorded. It needs `AGI_STAFF_EMAIL_DOMAINS` set there ([organization.md](../organization.md#staff-roles-for-people)).
- A reply to a support email is not read. The email says so (D-2026-12-13-10 in `docs/decisions/2026-12-13-support-conversation-spine.md`).
- Bounced support emails are not recorded: WEB-SUPPORT-EMAIL-BOUNCES-UNRECORDED-01.
- There is no public list of known issues. The fault register is written for engineers and must not be quoted to customers.

## Related documents

- `docs/runbooks/admin-surfaces.md`: every console page and who may open it.
- `docs/standards/product-copy.md`: how we write to users.
- [business.md](business.md): refunds, legal text and cost.
- [quality.md](quality.md): who reproduces a reported fault.
