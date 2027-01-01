# docs

Status: Current
Owner: Documentation manager (repository maintainers)
Last updated: 2026-12-27

The root documentation index. `standards/documentation.md` maps every kind of knowledge to one home;
this file lists the tiers under `docs/` and says where to start. It indexes owners; it never
restates them.

## Where to start

| You want                                                          | Open                                                                                                                                                            |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| To know the company, your job and what to read first              | [`company/README.md`](company/README.md)                                                                                                                        |
| The document that owns a subject, and what is still unwritten     | [`company/documentation-map.md`](company/documentation-map.md)                                                                                                  |
| Who decides, who approves and whom to ask                         | [`company/decisions-and-approvals.md`](company/decisions-and-approvals.md)                                                                                      |
| What the product is and must do                                   | [`product/definition.md`](product/definition.md), then [`product/requirements.md`](product/requirements.md)                                                     |
| How the system fits together                                      | [`architecture/services-and-dependencies.md`](architecture/services-and-dependencies.md)                                                                        |
| Every page, component and colour of the web app                   | [`architecture/web-frontend/README.md`](architecture/web-frontend/README.md)                                                                                    |
| What exists on each app                                           | [`product/surface-feature-matrix.md`](product/surface-feature-matrix.md)                                                                                        |
| What is on `main`, deployed, and switched on                      | [`architecture/release-architecture.md`](architecture/release-architecture.md)                                                                                  |
| One feature from its requirement to its test, runbook and measure | [`generated/feature-traceability-matrix.md`](generated/feature-traceability-matrix.md)                                                                          |
| Where production runs today, and whether it works                 | [`architecture/infrastructure.md`](architecture/infrastructure.md)                                                                                              |
| To deploy the web app, or roll it back                            | [`architecture/release-architecture.md`](architecture/release-architecture.md), then [`runbooks/release-rollback.md`](runbooks/release-rollback.md)             |
| Something is broken in production                                 | [`runbooks/incident-response.md`](runbooks/incident-response.md)                                                                                                |
| To add a route, or a scheduled job, webhook or event              | [`standards/http-api-surface.md`](standards/http-api-surface.md), or [`architecture/background-work-and-events.md`](architecture/background-work-and-events.md) |
| To write a requirement document or a technical proposal           | [`specs/README.md`](specs/README.md)                                                                                                                            |
| To run the app on your own computer                               | [`../knowledge-base/60-engineering/development-setup.md`](../knowledge-base/60-engineering/development-setup.md)                                                |
| To change the database                                            | [`../knowledge-base/60-engineering/migrations.md`](../knowledge-base/60-engineering/migrations.md) and [`architecture/database.md`](architecture/database.md)   |
| What was decided, and why                                         | [`decisions/README.md`](decisions/README.md)                                                                                                                    |
| What a word or an identifier such as `F013-02` means              | [`../knowledge-base/00-start/glossary.md`](../knowledge-base/00-start/glossary.md)                                                                              |
| How to write, check or retire a document                          | [`standards/documentation.md`](standards/documentation.md)                                                                                                      |
| To work here as a coding agent                                    | [`agent-context/README.md`](agent-context/README.md)                                                                                                            |

## Tiers

| Tier             | Holds                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| `company/`       | The company: organization, roles, decision rights, the documentation map |
| `product/`       | What the product is and must do                                          |
| `architecture/`  | How the system is built and why                                          |
| `development/`   | How to work in the repository                                            |
| `qa/`            | Test steps for people and computer-use agents                            |
| `standards/`     | Rules the code and the documents follow                                  |
| `security/`      | Security: controls, threat model, secrets, weaknesses                    |
| `compliance/`    | Verified platform and legal obligations, vendors, records                |
| `decisions/`     | Decision records                                                         |
| `runbooks/`      | Operational procedures                                                   |
| `research/`      | Dated external research, and the register of references                  |
| `specs/`         | Feature and change specifications                                        |
| `marketing/`     | Positioning, content production, search and AI visibility                |
| `generated/`     | Rendered from the repository, never hand-edited                          |
| `work/`          | Temporary operational work                                               |
| `agent-context/` | Machine-readable context that checks consume                             |

[`MAC_STUDIO_SETUP.md`](MAC_STUDIO_SETUP.md) stands beside the tiers: it takes a clean machine to
production (D-2026-12-25-02). Every tier is registered in `scripts/check-doc-registry.mjs`. If a new
document does not fit a tier, settle ownership before writing it.

## Outside this folder

- `knowledge-base/`: the feature catalogue, one page per feature, app and subsystem.
- `audit/`: what is not finished: defects, gaps, blockers, evidence records and work order.
- `apps/<app>/README.md` and `apps/<app>/docs/`: what only one app needs. The web app has no README:
  open `knowledge-base/30-surfaces/web.md` for what it does and `architecture/web-frontend/README.md` for
  how its screens look and are built.
- `apps/web/content/`: the published help articles and developer documentation.
- `.claude/agents/`: the coding agents; `company/roles/README.md` says which one does the work of each role.
- `CHANGELOG.md`: what changed for users.

The rules of the look are in `standards/public-site-design.md`, `standards/ui-colour-and-interaction.md`,
`product/experience-contract.md` and the skill `.agents/skills/agiworkforce-design`. The look as the web app draws it
today is in `architecture/web-frontend/design-system.md`.

Business figures, investors and partners live only in a private archive outside this public
repository (D-2026-12-02-18 in `decisions/2026-12-02-founder-decisions.md`).

## Precedence

Each question has one owner, settled by `AGENTS.md` §2: code answers what the
code does, and code that contradicts an approved requirement or decision is the
defect. Within this directory:

- Research under `research/` records what was observed on a date. It never overrides code,
  current official documentation, or a locked decision.
- `work/` is expected to go stale and never settles a question.
- When two documents conflict, fix both and record the ruling in `docs/decisions/`.

There is no archive directory in the repository and one must not be created. History lives in
git; material worth keeping belongs in the tier that owns it.
