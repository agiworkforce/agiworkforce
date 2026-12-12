# Website launch reference index

Status: Historical record of the September 2026 website launch preparation; not maintained
Owner: Repository maintainers (technical design)
Last updated: 2026-12-12

Checked 2026-12-12: still historical and not deletable yet. Links to this directory remain in
`audit/`, `docs/`, `.claude/agents/`, `docs/agent-context/non-md-artifact-status.json`,
`scripts/check-non-md-artifacts.mjs` and two `tools/evals/semantic-decisions/suites/` files.

This directory is not a current specification. It recorded, on 2026-09-19, an inventory of a
competitor reference archive kept outside the repository and a hash baseline of the working
tree at that time. The archive cannot be reached from this repository, and the two text
captures it reviewed were OCR reads of promotional posts, never checked against the products.
Nothing here describes the website as it is now. Its companion audit set,
`audit/prior-audits/website-launch/`, is also historical (last updated 2026-09-23).

## Where the subject lives now

| Question                                       | Current owner                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| What the web app is and how it is built        | `knowledge-base/30-surfaces/web.md`; the code in `apps/web`                                                         |
| How the system is built                        | `ARCHITECTURE.md`, `docs/architecture/overview.md`                                                                  |
| Which surfaces the website marks as released   | `apps/web/lib/surface-status.ts`                                                                                    |
| Free launch status per surface                 | `knowledge-base/70-qa/start-here/free-launch-readiness.md`                                                          |
| What blocks the release                        | `audit/blockers/`, counted by `scripts/check-audit-progress.mjs`                                                    |
| Positioning lines and launch copy constants    | `apps/web/lib/marketing-constants.ts`                                                                               |
| Marketing content, demos and search plan       | `docs/marketing/README.md`, `docs/product/demo-journeys.md`                                                         |
| Competitor features (memory, Library, browser) | `docs/product/competitive-guidance.md`; `docs/research/claude-chatgpt-comparison-2026-11-18.md`, Area 10 for memory |

## Files kept here

- `reference-inventory.json`: aggregate file counts of the external archive on 2026-09-19 and
  the two text captures reviewed. It is not regenerated.
- `source-baseline.json`: the head commit, branch and hashes of files already modified on
  2026-09-19, cited by `audit/prior-audits/website-launch/progress.md`. It is not regenerated.

Git keeps the earlier contents of this index. The directory goes away once the documents that
cite it, listed in `docs/specs/README.md`, point elsewhere.
