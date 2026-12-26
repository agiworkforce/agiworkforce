# Design roles

Status: Current
Owner: product-design-engineer
Last updated: 2026-12-26

Design decides how the product looks, reads and flows, for every person who uses it. It also owns the
shared interface code: primitives, tokens, icons and strings. Two measures exist. Unresolved interface
gaps are counted in `audit/registers/ui-gaps.md`, and `pnpm check:ui-gaps:monotonic` fails when the P0 or
P1 count rises. The accepted exceptions in `scripts/config/ui-*-baseline.json` may only shrink.

This page adds what the agent files do not say. How to read it is in [README.md](README.md). The
general approval and escalation rules are in
[decisions-and-approvals.md](../decisions-and-approvals.md). This page gives no design guidance. Three
documents do: `docs/standards/ui-colour-and-interaction.md` for product screens,
`docs/standards/public-site-design.md` for public pages, and `docs/standards/product-copy.md` for words.
Design titles without an agent are mapped in the "Founder title map" of
`.agents/skills/agent-workforce/references/roster.md`.

## Roles

| Role                                                                                   | Accountable for                                                                        | Documents it maintains                                                                                | Needs from others                                                                                                                              | Done when                                                                                                                                     |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [product-design-engineer](../../../.claude/agents/design/product-design-engineer.md)   | How a screen or flow looks and feels                                                   | None standing. It returns changes to `docs/product/experience-contract.md` to product-manager         | A requirement from product-manager; dated captures of the leaders; shared primitives; a running build with test accounts                       | Each option or fix has captures from before and after, in light and dark, and names the principle or leader behind it                         |
| [ux-researcher](../../../.claude/agents/design/ux-researcher.md)                       | Where a journey is harder or slower in our product than in the leaders'                | `audit/registers/ui-gaps.csv`, and `audit/registers/ui-gaps.md` through `pnpm generate:ui-gaps`       | One journey and one surface in the brief; captures of signed-in leader screens                                                                 | Somebody else can repeat each issue from its written steps, and the register checks pass                                                      |
| [design-system-engineer](../../../.claude/agents/design/design-system-engineer.md)     | One set of primitives, tokens, icons and type for every surface                        | None standing. `docs/standards/ui-colour-and-interaction.md` is edited by engineering-process-manager | A design decision from product-design-engineer; accessibility criteria; one plan with the surface engineers when a primitive breaks a consumer | Package tests and the type check of every consumer pass, the change was seen on web and one native surface, and unchecked consumers are named |
| [accessibility-specialist](../../../.claude/agents/design/accessibility-specialist.md) | That a person can use each surface by keyboard, screen reader, zoom and reduced motion | None standing. It supplies facts for `docs/compliance/accessibility.md`                               | A running app; a device or simulator for mobile; new shared primitives from design-system-engineer                                             | Each fix is checked again in the running app with the same assistive setting that found it. An automatic scan alone never closes an issue     |
| [localization-specialist](../../../.claude/agents/design/localization-specialist.md)   | Complete, correct strings and formats in each language, and right-to-left layout       | None. Its records are the catalogs in `packages/ui/i18n/locales/`                                     | Final English text; the screen where each string appears; a fluent reader                                                                      | `pnpm check:i18n-parity` passes, each changed screen was seen in its language, and languages without a fluent review are named                |

## How the roles meet the other departments

```mermaid
flowchart LR
  U["ux-researcher finds a gap"] --> D["product-design-engineer gives options"]
  D --> S["design-system-engineer: shared part"]
  D --> E["Surface engineer: the screen itself"]
  S --> E
  E --> A["accessibility-specialist checks"]
  E --> L["localization-specialist translates"]
  A --> R["ux-researcher walks it again"]
  L --> R
```

- **The shared chat interface is not a design package.** `packages/ui/unified-chat/` belongs to
  cross-platform-integration-engineer ([apps.md](apps.md)).
- **The public Desktop app shows the web app.** A visual change to Desktop is a change to web.
- **Public-page options run on a different model.** The main session starts product-design-engineer on
  the Fable model family for them (`CLAUDE.md`, Delegation and models).

## Decisions

Where no source gives a role a decision, the role proposes and the main session decides. That is the
default for every row below.

| Role                     | Decides alone                                                                                                | Needs approval from                                                                                                                                                                                           | Hands over to                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| product-design-engineer  | A visual fix with existing primitives and tokens, inside the granted paths; which options to show            | product-manager, when behaviour changes. Main session, to choose between options. Founder, to change the direction the founder set for the public site on 2026-12-24 (`docs/standards/public-site-design.md`) | design-system-engineer for a missing primitive; the surface engineer for wiring; technical-decision-recorder for a design decision |
| ux-researcher            | The severity and the heuristic of a finding; a gap's status, after checking current code and the running app | product-manager, for the status "Not Planned", which needs a product decision. Founder, for any account or trial at another company                                                                           | product-design-engineer for options; product-manager for ranked gaps; qa-lead for a defect in behaviour                            |
| design-system-engineer   | How a primitive or token is built; removing baseline entries that are fixed                                  | product-design-engineer, for the look. principal-software-architect, when the change moves an owner or a package boundary                                                                                     | Each surface engineer for changes in its app; frontend-test-engineer for new browser tests                                         |
| accessibility-specialist | Which criterion a defect breaks and how to repair it with shared primitives                                  | legal-compliance-reviewer, for the text of `/accessibility`. Founder, to widen the published scan scope: item 14 of `audit/decisions/founder-decisions.md` is open                                            | design-system-engineer for primitives; the surface engineer for other files                                                        |
| localization-specialist  | Wording of a translation, plural forms, formats                                                              | product-manager, to make a language selectable, under the rule that it is complete and reviewed (D-2026-09-15-03). legal-compliance-reviewer, for policy text, which this role never translates               | The surface engineer for hardcoded text; design-system-engineer for right-to-left primitives                                       |

A design choice inside the product does not go to the founder. It is made, recorded and implemented
(D-2026-11-28-00). Nobody may widen a baseline so that a change passes.

**One target, stated carefully.** The agent file works to WCAG 2.2 AA. The published target is WCAG 2.1
AA for the web app and the marketing site only (`docs/compliance/accessibility.md`). Never write the
higher level, or another surface, in public text.

## Escalation

Only what differs from the general rule:

| Situation                                                              | Stop and go to                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A screen needs something the tokens or primitives cannot express       | design-system-engineer extends the shared owner. Never make a local copy                   |
| Two leaders behave differently                                         | Take the clearer one and say why. If it changes what the product does, ask product-manager |
| A check on the running app would need a purchase, a send or a deletion | Stop. Name the control in the report                                                       |
| An accessibility defect stops a person from finishing a core journey   | qa-lead for the journey, and product-prioritization-specialist for the release class       |
| A published accessibility statement is no longer true                  | legal-compliance-reviewer, at once                                                         |
| A translation is unsure and nobody fluent can check it                 | Mark it unreviewed. Keep the language off the selectable list                              |

## If a person takes over

What follows is a suggestion. No hiring plan is recorded. The general steps are in
[organization.md](../organization.md#when-a-person-takes-over-a-role).

**Which roles to combine.** A first product designer can take product-design-engineer and
ux-researcher. Ask another person or agent to walk a finished journey, because a designer sees the
intention and not the confusion. A design engineer who writes code can take design-system-engineer and
accessibility-specialist. Translation needs fluent readers for each language, which one hire cannot
give; keep it as separate reviews.

**Access.** Write access to the repository, for whoever changes code. No console role is needed: design
work uses a local build with test accounts (`docs/development/local-test-accounts.md`). A person who wants
usage totals needs the Analyst role (`docs/specs/ceo-dashboard/staff-roles.md`). Design work never needs a
real user's content. Which external design tool to use is not recorded; the shared source is the code.

**Read in the first week, in this order.**

1. `docs/product/definition.md`, the UX Lock.
2. `docs/product/experience-contract.md`, sections 1 to 6.
3. `.agents/skills/agiworkforce-design/SKILL.md`, whole. It is written for an AI specialist and holds the
   order of a design task.
4. `docs/standards/ui-colour-and-interaction.md`, `docs/standards/product-copy.md`, then
   `docs/standards/public-site-design.md`. Its list "What no screen of ours has" applies to every app.
5. `audit/registers/ui-gaps.md`, the unresolved P1 rows of one surface.
6. `docs/compliance/accessibility.md`, "Not verified". It says honestly what nobody has checked.

**First tasks.**

1. Walk journey J1 of `docs/product/demo-journeys.md` on a local web build and write every hesitation with
   a capture.
2. Take one unresolved P1 gap, check it against the running app, and correct its status. The register is
   imported from an older audit, so some rows may already be fixed.
3. Many unresolved P2 and P3 gaps have the owner "Unassigned". Propose an owner for those of one surface.
4. Do one core web journey with the keyboard only and record the result. No such result is recorded yet.

**What an agent keeps doing.** Capturing screens at each size and theme; comparing them with dated
captures of the leaders; running the visual checks; finding every consumer of a primitive; keeping the
catalogs in step. The person sets the taste, chooses between options and says when something is good.

## Known gaps

- No user research with real users is recorded. ux-researcher reviews journeys as an expert, which is not
  the same.
- No signed-in web screen has an automatic accessibility check in CI, and no manual result is recorded for
  any surface (`docs/compliance/accessibility.md`).
- Only the languages in `SELECTABLE_LANGUAGE_CODES` (`packages/ui/i18n/src/languages.ts`) are offered. The
  other catalogs exist, and no fluent review of them is recorded.

## Related documents

- [product.md](product.md): who supplies the requirement.
- [apps.md](apps.md): who builds the screens.
- `knowledge-base/50-competitors/README.md`: dated notes on the leaders.
- `docs/qa/README.md`: the test steps for every screen.
