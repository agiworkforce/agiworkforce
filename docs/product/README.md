# docs/product

Status: Current
Owner: Founder + product manager role
Last updated: 2026-12-26

Durable product truth: what the product is, what it must do, and what it must
not do. Requirements, capabilities, terminology, platform support, and the
commercial model.

Detailed implementation status does not belong here, it changes faster than this
tier should. What was seen working is in `audit/ledger/verification-records.jsonl`,
open work is in `audit/`, and temporary state is in `docs/work/`. A page here gives
at most one status word and a date.

| Page                             | Answers                                                                     |
| -------------------------------- | --------------------------------------------------------------------------- |
| `definition.md`                  | What the product is, its trust modes, its surfaces and its strategy         |
| `requirements.md`                | What it must do, with requirement IDs, acceptance criteria and personas     |
| `suite.md`                       | How the six surfaces form one suite                                         |
| `experience-contract.md`         | How every surface behaves for a user                                        |
| `commercial.md`                  | Plans, the Free plan, credits and when anything may be sold                 |
| `non-functional-requirements.md` | Speed, availability, load, retention and recovery, and who owns each target |
| `enterprise-readiness.md`        | What an organization needs, and what exists                                 |
| `demo-journeys.md`               | The journeys we show, and each persona's path                               |
| `success-metrics.md`             | What we measure, where it comes from and its limits                         |
| `roadmap.md`                     | What comes after launch, what is decided, and how work is ranked            |
| `competitive-guidance.md`        | How we learn from other products, and what may be copied                    |
| `surface-feature-matrix.md`      | Which surface offers what; generated, never edited by hand                  |

The September 21 baseline is owned by `definition.md`, `requirements.md`,
`suite.md`, `commercial.md`, and `experience-contract.md`. Together they define
one ecosystem with two continuity domains and one account-level commercial
policy; a surface must not create private copies of those contracts.

`competitive-guidance.md` owns the standing evidence and parity discipline.
Its 192-point checklist is a research inventory, not a second product backlog
and not permission to implement every competitor feature.
