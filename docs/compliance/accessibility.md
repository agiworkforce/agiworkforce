# Accessibility conformance plan

Status: Current
Owner: Legal/compliance
Last updated: 2026-12-27

On 2026-12-27 only the paragraph on the gaps of the public statement was read again. The rest dates from
2026-12-12, and its line numbers have moved since: search for the name beside them.

The plan and current status for accessibility across the six surfaces. The only stated target is
WCAG 2.1 AA for the web app and the marketing site (`apps/web/app/accessibility/page.tsx:82`). No
decision record sets a target for Desktop, Mobile, the extensions or the CLI (search of
`docs/decisions/` for "WCAG" and "accessibility", 2026-12-05). This plan works toward WCAG 2.1 AA
on all six surfaces, applied to the CLI through W3C WCAG2ICT guidance. That is this document's
engineering target, not a published commitment, and no surface beyond the web app and the marketing
site may be described publicly as targeting it until a decision record sets it. It is the engineering owner behind the public statement
and compliance row CM-09; it is not legal advice and claims nothing beyond the evidence it cites.

| Concept                                     | Owner                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Public statement and its target             | `apps/web/app/accessibility/page.tsx:82` (WCAG 2.1 AA, web app and marketing site)                |
| Routes the public scan covers               | `apps/web/lib/a11y/audited-routes.json`, rendered by `apps/web/app/accessibility/ScanScope.tsx`   |
| Legal applicability (EAA, ADA, Section 508) | [compliance-matrix.md](compliance-matrix.md), CM-09                                               |
| Gate decision                               | `docs/decisions/wire-or-cut.md:170-174`, "Release Accessibility Gates"                            |
| Defects                                     | `audit/registers/known-flaws.md`                                                                  |
| Verification results                        | `audit/ledger/verification-records.jsonl`                                                         |
| Manual acceptance criterion, web only       | row W23 in `docs/product/experience-contract.md`, section 16.1 "Web workflow acceptance criteria" |

## Not verified

- No surface has a recorded manual result for keyboard-only use across a full journey, zoom or a
  screen reader. W23 asks for those, plus narrow widths and reduced motion, on web only; no other
  surface has a written manual criterion, and no evidence record exists for any of them.
- No signed-in web route has an automated WCAG audit in CI. The signed-in axe specs listed below
  run only by hand with a seeded account. No Mobile, Chrome extension, VS Code extension or CLI
  screen has an automated WCAG audit.
- The Desktop audit renders `apps/desktop/src` through Vite (`apps/desktop/playwright.config.ts:104-109`).
  The public Desktop window shows the hosted web app (AGENTS.md section 5), so that audit does not
  cover what Desktop users see. Desktop users get whatever web coverage exists.
- Each of the three gaps listed on the statement (`GAPS` in `apps/web/app/accessibility/page.tsx`) has a
  row: `DESKTOP-VOICE-LIVE-TRANSCRIPTS-01`, `WEB-STATUS-BADGE-COLOUR-ONLY-01` and
  `WEB-FORM-ERROR-SUMMARY-PLACEMENT-01`. The last two do not name the badges and forms they mean. None is
  verified here.
- The umbrella rows `WEB-PUBLIC-RELEASE-AUDIT-2026-09-14` (`known-flaws.md:135`) and
  `WEB-PUBLIC-SITE-AUDIT-2026-10-03` (`known-flaws.md:146`) point to prior audits whose open items
  were not read for this document; they may hold accessibility findings.
- No VPAT or third-party audit exists (`ScanScope.tsx:27`).

## What is automated

The web and Desktop gates run in `.github/workflows/ci.yml` only when their path scope changes. The
motion guard runs in the repository guard chain on every CI run.

| Gate                              | What it checks                                                                                                                                                                             | Where                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Web axe audit, blocking           | axe with WCAG 2.0 and 2.1 A and AA tags, reduced motion, light and dark, on the five routes in `audited-routes.json`; fails on any violation or an incomplete run; uploads the JSON report | `apps/web/scripts/a11y-audit.mjs:12-13,42,76`; `ci.yml:1388-1392,1513-1514,1630-1636` |
| Sign-in and sign-up               | no serious or critical axe violations, field errors tied to fields, large OS text, touch targets, cookie banner clearance, step heading announced                                          | `apps/web/e2e/auth-accessibility.spec.ts:5,190-247`; `ci.yml:1546`                    |
| Enterprise and sales pages        | axe with WCAG 2.0 and 2.1 A and AA tags on `/enterprise`, `/pricing`, `/trust`, `/security` and `/contact-sales`; fails on serious or critical violations                                  | `apps/web/e2e/enterprise-surface.spec.ts:212-232`; `ci.yml:1554`                      |
| Header contrast while scrolling   | axe colour contrast on the public header at each scroll position, light and dark; fails on any violation                                                                                   | `apps/web/e2e/public-header-scroll.spec.ts`; `ci.yml:1574`                            |
| Public contrast, keyboard, motion | route contrast, stage contrast, text contrast instrument, landing keyboard, reduced motion, changelog touch targets                                                                        | `ci.yml:1549,1559,1563,1586,1593,1601`                                                |
| Token contrast                    | unit cases for each colour token pair                                                                                                                                                      | `apps/web/shared/components/__tests__/theme-contrast.test.ts`                         |
| Motion guard                      | every stylesheet's motion answers the operating system's reduced-motion preference and the Motion setting (`scripts/check-ui-motion.mjs:3-6`)                                              | `pnpm check:ui-motion` (`package.json:304`); guard chain at `ci.yml:187`              |
| Desktop axe audit                 | WCAG A and AA on the renderer's cloud sign-in screen                                                                                                                                       | `apps/desktop/e2e/accessibility-audit.spec.ts:20-33`; `ci.yml:1016-1020,1096`         |

Signed-in web specs with axe or keyboard checks exist but are not in CI, because the CI job has no
sign-in secret (`ci.yml:1516-1521`). Each signs in through `apps/web/e2e/qa-capability-harness.ts`:
`authenticated-flows`, `composer-editor`, `qa-04-ui-sweep` and `workspace-console` run axe;
`qa-17-authenticated-contrast`, `model-picker-keyboard`, `qa-09-menu-keyboard` and
`settings-model-accessibility` check contrast, keyboard and labels.

The public matrix spec `matrix/public-design-standard` also runs axe with WCAG 2.0 and 2.1 A and AA
tags on every public page, but only when someone starts `.github/workflows/web-public-matrix.yml` by
hand (its only trigger is `workflow_dispatch`).

Last seen passing: CI run 47505799972 on `main` (commit `0db0d72b9b`), 2026-12-05, both web audit
shards and Desktop E2E succeeded (read with `gh run view` on 2026-12-05). Evidence level: tested,
for the CI gates above only.

## Status by surface

Known issues come from searching `known-flaws.md` on 2026-12-05 for: accessib, screen reader,
screen-reader, contrast, WCAG, aria-, keyboard, text size, largest, reduced motion, touch target,
main-content. Rows that match only in another sense are left out: the macOS accessibility permission
(`DESKTOP-COMPUTER-USE-POINTER-HIT-TEST-01`, `:490`), keyboard search on a web form
(`EXT-APPLICATION-TARGET-RETRY-01`, `:712`) and software-keyboard avoidance
(`MOBILE-SMALL-LEFTOVERS-2026-10-23`, `:619`). "None found"
means that search found no other row, not that none exist.

| Surface           | Automated                                                                                                                                                                                           | Manual evidence                               | Known issues                                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web, signed out   | the CI gates above, blocking                                                                                                                                                                        | none recorded                                 | `WEB-ACCENT-FILL-AS-TEXT-01`, Medium, accent text on its own tint, contrast (`known-flaws.md:153`); the row names no routes, so whether public pages are affected is unknown; see the two umbrella rows under Not verified                             |
| Web, signed in    | none in CI; `settings-model-accessibility` passed once, 2026-11-30, Playwright against a local dev server from an uncommitted worktree with a seeded account (`verification-records.jsonl:55`)      | none recorded                                 | `WEB-ACCENT-FILL-AS-TEXT-01` (`:153`); the Quick Write panel and the code security scan page carry the `main-content` skip target (`QuickWritePanel.tsx:192`, `SecurityScanPage.tsx:328`), with no open row; `WEB-PINNED-MESSAGE-RETRIEVAL-01` (`:92`) |
| Desktop           | renderer sign-in only (see Not verified)                                                                                                                                                            | none recorded                                 | `DESKTOP-GPUI-ACCESSIBILITY-01` covers the native GPUI host, not the public app (`:803`)                                                                                                                                                               |
| Mobile            | component tests query accessibility roles and labels; no WCAG audit                                                                                                                                 | none recorded                                 | `MOBILE-ACCESSIBILITY-DUPLICATE-SWITCH-STATE-01` (`:489`); `MOBILE-PERSONALIZATION-LARGEST-TEXT-01`, largest text size unverified (`:563`); `MOBILE-IPAD-NOT-EXERCISED-01`, open iPad keyboard and pointer findings (`:558`)                           |
| Chrome extension  | tests under `apps/extension` query roles and labels; no WCAG audit                                                                                                                                  | none recorded                                 | `EXT-UI-HARDCODED-ENGLISH-01`, about 160 English literals including `aria-label` text, a localization gap (`:622`); no other row found by the search above                                                                                             |
| VS Code extension | tests under `apps/extension-vscode/src` query roles; no WCAG audit                                                                                                                                  | none recorded                                 | none found by the search above                                                                                                                                                                                                                         |
| CLI               | none for accessibility; the screen-reader mode (`apps/cli/src/config.rs:160-163`) is implemented and its config key and launch flag are unit tested (`config.rs:1987`, `apps/cli/src/lib.rs:10236`) | none recorded; never run with a screen reader | `CLI-PLAIN-MODE-UPDATE-NOTICE-01`, screen-reader and plain-mode users never see the update notice (`:690`). WCAG applies to a terminal app only through W3C WCAG2ICT guidance (not reread for this document)                                           |

Open feature gaps in this area are listed in
`knowledge-base/80-gaps/by-area/011-accessibility-and-localization-components.md`.

## Plan to a conformance report

1. Find the badges and forms that the statement and the register mean, and name them in the rows.
2. Run the signed-in web specs above with seeded accounts on every release candidate and record
   each with `pnpm evidence:record`.
3. Audit the core journeys of web by hand against W23, and of each other surface against the same
   checks: keyboard, screen reader (VoiceOver on macOS and iOS, TalkBack on Android, NVDA on
   Windows, the CLI screen-reader mode), zoom or largest text size and reduced motion. One evidence
   record per surface.
4. Extend the axe audit to signed-in routes once CI can sign in.
5. Write a conformance report per surface in the ITI VPAT format (WCAG edition; current template
   not checked) from those records, then update the statement and CM-09 on the same day.

Until step 5 is done the statement must keep saying that no VPAT or full audit exists.
