---
title: Frontend audit and fixes
status: Current
owner: Repository maintainers
updated: 2026-11-26
---

# Frontend audit and fixes

The single tracking record for the frontend audit. Two owner briefs of 26 November 2026 govern it: "Comprehensive Frontend Audit, Redesign, Fix and Verification" and "Production-Grade Frontend Audit, Design Refinement and Implementation". The second adds a neutral colour system with one restrained blue, a 4 px spacing scale, a small type scale, restrained radii, mature component libraries over hand-built primitives, eleven review passes per screen, and realistic edge-case content. Where an approved token already meets it, the token stays (Geist, the `--chat-*` contract). A third brief the same day, "Interface Content, UX Writing, Progressive Disclosure and Information Architecture", governs all interface text: each visible string is classed Keep, Shorten, Rewrite, Remove redundant, Move to tooltip, Move to contextual help, Move to documentation, Move to support, Move to policy, or Essential disclosure, and every Learn more link must reach a real page. Competitor references that are still needed are in [FRONTEND_REFERENCE_REQUESTS.md](FRONTEND_REFERENCE_REQUESTS.md). The design decisions this audit applies are in [../design-revision-3.md](../design-revision-3.md); the older per-surface defect log stays in [../defects/found-by-testing.csv](../defects/found-by-testing.csv).

## How to use this file

- One row per issue. Work one surface and one component at a time: open it, capture, use it, fix the cause, rerun the same scenario, record.
- Severity: P0 critical, P1 high, P2 medium, P3 low, P4 polish.
- Classification: Missing, Partial, Broken, Incorrect, Inconsistent, Unpolished, UX, A11y, Responsive, Rendering, Performance, State, Architecture, Duplicate, Complexity, Slop, Reference required, Regression.
- Status: Not reviewed, Under review, Issue identified, Fix in progress, Fixed but unverified, Fixed and verified, Reference required, Blocked, Not applicable. "Fixed and verified" needs the running app, not only tests.
- Evidence files live under `knowledge-base/70-qa/evidence/` (not committed; gitignored).

## Scope and coverage

Audit areas from the brief, by surface. "Swept" means looked at in the running app at least once; it does not mean done.

| Area (brief section) | Web | Desktop | Mobile | Chrome | VS Code | CLI |
|---|---|---|---|---|---|---|
| A to F visual, type, sizing, spacing, colour, icons | Partly swept (axe, 26 Nov) | Not reviewed | Not reviewed | Partly | Partly | n/a (terminal) |
| G, H UX and navigation | Partly | Not reviewed | Not reviewed | Partly | Partly | Partly |
| I components | Partly | Not reviewed | Not reviewed | Partly | Not reviewed | n/a |
| J composer | Under review (Revision 3, stage A) | Not reviewed | Not reviewed | Not reviewed | Not reviewed | n/a |
| K conversation | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Partly |
| L activity and tools | Designed (R3-5), not built | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Partly |
| M rich content | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed |
| N artifacts and panels | Designed (R3-11, R3-12), not built | Not reviewed | Not reviewed | n/a | n/a | n/a |
| O to Q interaction, states, motion | Partly | Not reviewed | Not reviewed | Partly | Partly | n/a |
| R responsive | Partly (390 px axe) | Not reviewed | Not reviewed | Not reviewed | Not reviewed | n/a |
| S accessibility | Swept with axe, light, dark, 390 px | Not reviewed | Not reviewed | Not reviewed | Not reviewed | n/a |
| T microcopy | Partly | Not reviewed | Not reviewed | Partly | Partly | Partly |
| U architecture | Partly (Fable review) | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed |
| V performance | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed | Not reviewed |

## Issues

| ID | Surface | Screen / component | Class | Sev | Current → expected | Root cause and files | Change | Tests and checks | Status |
|---|---|---|---|---|---|---|---|---|---|
| FA-001 | Web | Composer layout | Inconsistent, UX | P2 | + and model in a footer row under the card; Queue label; project in an attached tab in Work only → R3-1 to R3-3 | `features/chat/components/Composer/ChatComposerNew.tsx` | 4e8b7b1c7d, 98d6159759 | Running app 1440 and 390, light and dark: card holds +, model, dictation, voice; footer holds Project, Chat/Work, approvals; reminder only after a message, above the card at 390 | Fixed and verified |
| FA-002 | Web, mobile, extensions | Approvals control | Incorrect copy | P2 | "Auto" meant read-only, "Skip approvals" → Ask / Ask for changes / Auto; "Run actions without asking" | `packages/contracts/types/src/tool-approval-policy.ts` | 38e9965dc7, 7ca58137a8 | Footer shows "Auto" at 1440; mobile AutoApproveSettings pass; phone label pending rebuild | Fixed and verified (web 1440) |
| FA-003 | Web | Approval banner above the composer | Slop, UX | P3 | Permanent sentence above the composer → request stays in the thread | `ChatComposerNew.tsx` | 4e8b7b1c7d | No banner in the running app | Fixed and verified |
| FA-004 | Web | Approvals control on the signed-out page | Broken | P1 | Control threw on an unknown policy once shown in Chat → renders nothing | `ComposerPlusMenu.tsx` | 4e8b7b1c7d | Public page tests pass | Fixed but unverified |
| FA-005 | Web | Muted text on hover surfaces | A11y | P2 | 4.37:1 → 4.91:1 | `app/globals.css` muted token | a9658d70a3 | axe clean after rebuild | Fixed and verified |
| FA-006 | Web | Project Sources list | A11y | P2 | li role=button with nested buttons → list item with Preview button | `features/projects/components/SourcesPanel.tsx` | 93a69b8fd1 | axe clean after rebuild | Fixed and verified |
| FA-007 | Web | Settings > Usage balances | A11y | P3 | Invalid dl nesting → one grid group per row | `features/settings/sections/UsageSection.tsx` | f481c1fd71 | axe clean, layout measured | Fixed and verified |
| FA-008 | Web, Chrome | Tasks list | Broken, State | P2 | Each Work chat listed twice → once | `lib/services/cloud-agent-run-service.ts` | a7305c7fe2 | Read-only SQL check, both lists after rebuild | Fixed and verified |
| FA-009 | Chrome | Panel menu links | UX | P3 | Each link opened another settings tab → reuses one | `apps/extension/src/features/side-panel/optionsLinks.ts` | bb16802bf8 | Live check, 749 tests | Fixed and verified |
| FA-010 | Web, Chrome | Memory sheet when memory is off | UX | P3 | Add allowed then refused → disabled with reason | `app/api/memory/route.ts`, `memorySheet.ts` | b06e06bb8c, f39d227b32, da331c1c0c | Live check in Chrome | Fixed and verified |
| FA-011 | VS Code | Add Memory Fact when account memory is off | UX | P3 | Asked then refused → says so first | `apps/extension-vscode/src/core/commandSetup.ts` | a08005dbaf | Launched VS Code (dev build): no input box; message "Memory is off for your account, so new facts are not saved. Turn it on in memory settings on the web." with Open memory settings | Fixed and verified |
| FA-012 | Web | Shared Radix menus hide the page with aria-hidden | A11y | P4 | axe aria-hidden-focus while a modal menu is open | `packages/ui` DropdownMenu default `modal` | none | Reviewed; owner decision | Blocked |
| FA-013 | Web | Chat / Work toggle | Complexity | P2 | Visible toggle → one conversation (R3-4) | Run lane architecture (Fable review) | none | | Blocked: owner decision on what Pro includes |
| FA-014 | Web | Inline activity line | Missing | P2 | No sign that a step is live → quiet left-to-right sweep on the running line, plain text when settled or with reduced motion | `packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx`, `packages/ui/design-tokens/src/chat.css` | 8f90b2fade | Running app: live line animated (chat-activity-shimmer) with Stop as the primary action; after completion "Worked for 6s" with no sweep | Fixed and verified |
| FA-015 | Web | Model selector | Inconsistent | P2 | Large catalog menu → company rows (R3-6 to R3-8) | model selector components | none | | Issue identified |
| FA-016 | Web | Session panel | Inconsistent | P2 | R3-11 step 1: panel icon and "Work" caption removed (goal heading and close stay); Outputs shows only once a file exists; Context renamed "Used in this session". Kept: its empty state and folder pickers, pending owner decision on moving folder picking to the composer only. Remaining: "N earlier steps", Browser and Computer use sections, focused output preview | `features/chat/components/work-session` | fa82d6ec4d | Unit tests (work-session, 58); running-app check pending a Work run | In progress |
| FA-017 | Web | Artifact viewer: header, file card, tabs | Slop, Unpolished | P2 | Machine detail in the file card (Unknown badge, checksum, provider and source chips), all-caps "SPREADSHEET", one identical tab per update → one quiet details line with the rest on hover, sentence-case type, one tab per file with the version stepper for earlier versions. The one-time "Saved to your account" notice stays (dismissible) | `GeneratedFileCard.tsx`, `ArtifactLabels.tsx`, `ArtifactsPanel.tsx`, `artifact-lineage.ts` | f5c773b920, e10fd41cf4, 1852104982 | Running app 1440, light and dark: card reads "Excel · 2.5 KB · Cloud", header "Spreadsheet", one budget.xlsx tab for four updates, stepper v4/4 visible and Previous keeps the tab selected (v3/4). The stepper had wrapped onto a clipped second line; fixed in 1852104982 | Fixed and verified |
| FA-018 | Web | Composer tests that predate this work | Regression (old) | P3 | Composer density and focus-ring tests failed before this work. Fixed at the root: + and mic are 32 px on phones (36 px from sm) with the 44 px touch target kept; the focus test now reads the CSS outline contract instead of old Tailwind classes | Composer tests | 27e16b0108 | Unit tests: 72 composer files, 877 tests | Fixed |
| FA-019 | Web | Composer focus on load | Unpolished, A11y | P3 | The app's own focus drew the 2 px keyboard outline on every page → ring only after Tab | `packages/ui/unified-chat/src/lib/composer-focus.ts` | 74db27efe3 | Running app: outline none after load, solid 2 px after Tab | Fixed and verified |
| FA-020 | Web | Model control in a narrow composer | Incorrect | P2 | Icon only below 26rem → shortened model name | `ComposerFooter.tsx` | 2a03d62134 | Running app at 390: "GPT-6 Luna" visible, no overlap | Fixed and verified |
| FA-021 | Web | Approvals label on phones | UX | P3 | Icon only below sm → short name at every width | `ComposerPlusMenu.tsx` | 7ca58137a8 | Running app at 390: "Auto", 83 px wide, no overflow | Fixed and verified |
| FA-022 | Web | File card in the transcript | Unpolished | P3 | Name and details truncated on phones → wrap | `features/chat/components/artifacts/ArtifactCard.tsx` | 321d106a5f | Running app at 390: "Spreadsheet · XLSX · 2.5 KB · Cloud" in full on two lines | Fixed and verified |
| FA-023 | Web | Running activity label for files | Incorrect copy | P3 | "Creating Office file" for a CSV → "Creating fruit-prices.csv" | `tool-loop.ts` toolStatusEvent and canonicalToolSummary, `tool-status-phrases.ts` | d0a4d8896e, a81974aa44 | Running app: live line "Creating fruit-prices.csv" with the sweep; 593 tool-loop tests | Fixed and verified |
| FA-024 | Web | Approvals menu text | Content | P3 | Long label plus hint per row, menu opened from the left → short name and one short sentence; opens from the right | `ComposerPlusMenu.tsx`, `tool-approval-policy.ts` | 75001a3de3 | Running app: rows "Ask / Approve every action before it runs." etc., scope note kept, menu right edge 1214 = control right edge | Fixed and verified |
| FA-025 | Web | Model menu order and text | UX, Content | P2 | Four automatic rows with two-line descriptions led the menu → models first, then Automatic with three to six words each (first step of FA-015) | `ComposerFooter.tsx`, `routing-profile-choice.ts` | b6f6a59a55 | Running app 1440: Recommended models first, Automatic group after | Fixed and verified |
| FA-026 | Web | Empty states | Content | P3 | Placeholder or technical empty messages in billing, local access, microphone, connector health and model policy → one plain sentence each saying what is empty and, where useful, what to do | `BillingSection`, `LocalAccessSection`, `voice-input-store`, `ConnectorHealthDashboard`, `WorkspaceModelPolicy` | 4ee611d8f9 | Unit tests; screens not all reachable with the test account | Fixed |
| FA-027 | Web | All-caps labels | Unpolished, Consistency | P3 | Menu headings, row badges, plan badge, clarify header and local chip set in caps with wide tracking, unlike the rest of the interface → sentence case, normal tracking; Title Case style-menu headings made sentence case. 133 uppercase uses in 66 files; chat surfaces and project dialog labels done, settings and other surfaces remain, reviewed one by one because some strings rely on CSS for their capitals | composer menus, `StyleSelector.tsx`, `ClarifyCard.tsx`, `MessageBubble.tsx`, `SidebarPlanNudge.tsx`, `ResearchPanel.tsx`, project dialogs | 5d3e71e339, fb00468929 | Running app 1440 light and dark: no CSS-uppercased text on the chat page (plan badge reads Ultra); project dialogs by unit tests | In progress |
| FA-028 | Web | Error messages | Content | P2 | Generic "Something went wrong" fallbacks where the action was known, "Please try again" and "Please retry" drift from the house "Try again", comma splices in the chat failure notice, Title Case "Error" in section errors → each names what failed ("Couldn't save your settings. Try again.") in the house pattern | settings service, chat failure notice and locale, search, projects, skills, library, artifact renderer, error pages, section boundary | 5216fa4f1d | Unit tests: 185 web files, 122 package tests | Fixed |
| FA-029 | Web | Project picker in video mode | Bug | P2 | Revision 3 composer dropped the video-mode check, so the project picker showed while making a video → restored | `ChatComposerNew.tsx` | 27e16b0108 | Unit test; running-app check pending | Fixed |
| FA-030 | Web | Full web suite (49,327 tests): 35 failures | Test debt | P2 | Earlier QA commits changed code without their checks: task listing SQL parameters, Copy contents, the study placeholder, the VS Code and Work previews, the CLI switch notice, approval short labels, the search route audit exemption, a raw z-index, transcript row semantics. Each traced to its commit and fixed; previews now show the shipped app | services, marketing previews, Cloud Code CSS, audit registry | e16d3ed488, 605c1c8c18, 27e16b0108, 910dbc9447 | Each failing file rerun green | Fixed |
| FA-031 | Web | Local session Side panel shortcuts | Owner decision | P3 | Since bf2e20d33c (24 Nov) the shortcuts aside only shows when no browser or simulator is docked; two tests expect it beside a docked simulator. `CodeDraftSidePanel` and `CodeToolSwitcher` are no longer used anywhere | `LocalSessionPanel.tsx` | none | Two failing tests in `LocalSessionPanel.panes.test.tsx` | Blocked: which behaviour is intended |
| FA-032 | Web | GPT-6.1 Sol replaced by GPT-6.2 Sol | Models | P2 | Owner instruction 2026-11-26: catalog row from OpenAI docs, 6.1 retired with replacedBy, Sol slot moved, registries and routing fixtures regenerated | model registry, routing fixtures | 5cfda91ca8 | registry 177, routing 1,251, contracts 2,511, Rust conformance; picker shows GPT-6.2 Sol in the running app | Fixed and verified |
| FA-033 | Web | Same source chip twice in a row | Bug | P3 | Found against ChatGPT news answer → one chip | `MarkdownContent.tsx` | 7e99c42c8c | Unit tests (762) | Fixed |
| FA-034 | Web | Research then file in one request made no file | Bug | P1 | "put them in a spreadsheet" and "give me a Word document" missed the file-intent keywords, so only web search was offered and the model said it could not attach a file → delivery phrases and more verbs count | `request-processor.ts` | c13667c0a0 | Running app: Mac Studio prices → mac-studio-prices.xlsx in 54 s | Fixed and verified |
| FA-035 | Web | A map card ended the turn | Bug | P1 | Trip plan returned only a map; weather, plan and document never ran → the model gets one more step after the map | `tool-loop.ts`, `map-search-tool-service.ts` | c13667c0a0 | Running app: Tokyo plan → map, search, .docx in 41 s | Fixed and verified |
| FA-036 | Web | Chart shown twice | Bug | P3 | A run that saved a figure also attached display captures of it → captures skipped when an image was saved | `execution-charts.ts`, `tool-loop.ts` | c13667c0a0 | Unit tests; running-app recheck pending | Fixed |
| FA-037 | Web | Gaps against ChatGPT chat | Product | P1 | Same prompts, 26 Nov: search answers start 6 to 10 s in (3 to 6 searches) against about 3 s (1 to 2); no finance, weather or news cards; dense paragraphs; file previews do not open by themselves; no live weather source; Work stops at a plan card while ChatGPT starts | search, answer formatting, cards | none | `knowledge-base/70-qa/evidence/web/2026-11-26-R3A/` cmp-* and agent-* | Issue identified |

## Next action

1. Content pass (third brief): empty states, settings rows and error messages next; composer, approvals menu and model menu done.
2. Stage C, the model selector (FA-015), then the session panel (FA-016).
3. Finish FA-027 in settings and the remaining surfaces.
4. A test missed by the content pass (export dialog label) was fixed in 170b58c688; run the full web suite after each content batch.
