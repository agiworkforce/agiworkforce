# Cross-product flows

Checked 2026-12-12 against origin/main `241fadb64b`: sampled, not re-traced link by link. The file reference `managed-office-file-service.ts:156` has moved (the file is `apps/web/lib/services/managed-office-file-service.ts`; re-find the report tool's input schema before relying on a line number). The Slack routine and CLI schedule failures below come from the 21d4395 code audit and are not re-traced; the old `(0284)` id has no row and is dropped from the table. `/continue-with-cloud` still exists in `apps/cli/src/claude_parity.rs` and "Start on Desktop" is still in `apps/mobile/src/features/companion/components/DispatchTaskComposer.tsx`. No flow below is marked done.

From the code audit of `21d4395`. Each flow takes the status of its weakest link. Remove a flow when every link works end to end; delete this file when none are left.

These are the 30 end-to-end journeys from the inventory's cross-product section, traced link by link, plus the Chrome side panel to web continuation added on 2026-12-05 from a runtime record: 31 flows. This section is single-pass. "Working" below means working in code; runtime evidence added on 2026-12-05 from `audit/ledger/verification-records.jsonl` is named where it exists. The per-persona journeys that chain these flows, with an evidence level per step, are in `docs/product/demo-journeys.md`, Persona journeys.

**Working end to end:**

- **Web conversation → mobile continuation.** Works in Cloud mode: the phone gets the full history, and replies sync back. Archive state doesn't reach the phone. No runtime record crosses the two apps.
- **Chrome side panel → web continuation.** A Managed Cloud conversation from the panel appears in the web history and a web follow-up shows in the panel: seen working on a local, unpacked build with the panel page driven in a tab, not the docked side panel (S18.28 chrome pass, S74.03 chrome partial, 2026-12-05); sign-in on the Store build has never been seen (`audit/blockers/35-chrome-web-store-release-blockers.md`).
- **CLI session → desktop continuation** and **desktop session → VS Code continuation.** Both work through the shared local session store, but both ends need a CLI release that carries the never-run fix; the published 0.0.1 does not (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`). No runtime record.
- **Notebook (project) → main chat.** Works on web and desktop. On mobile, VS Code and Chrome the project's sources don't reach the answer: they get the instructions only, or they miss the first turn.

**Partially working, and where each breaks:**

| flow                                  | where it breaks                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat → editable document              | No document editor: Edit is a raw source textarea on web and desktop. Mobile only previews.                                                          |
| Document → presentation               | The office tool makes a new, fixed-layout, download-only .pptx. There's no deck view or editing.                                                     |
| Spreadsheet → chart → report          | The DOCX/PDF report tool takes text and tables only, so the chart never reaches the report (`managed-office-file-service.ts:156`).                   |
| Research → interactive page           | The report hands off only as a static Markdown artifact.                                                                                             |
| Voice → durable task                  | Live voice can't reach AGI Work. The user must leave voice and retype.                                                                               |
| Voice → generated document            | Voice can reach only search and code, not file writing.                                                                                              |
| Email thread → agent task             | Gmail exists only with operator config. There's no email-to-task address, and Gmail triggers never fire.                                             |
| Team mention → coding session         | A GitHub PR mention only queues a review. A Slack mention starts a routine that fails. Web cloud Code is off.                                        |
| Design → implementation               | No spec handoff. Web Code is off; local sessions need the CLI.                                                                                       |
| Completed task → Skill                | Only the CLI auto-learner, which writes skills without asking.                                                                                       |
| Completed task → routine              | No "turn into routine" action anywhere. The CLI's route creates a schedule whose runs fail.                                                          |
| Mobile request → local-host execution | The phone steers existing sessions, but "Start on Desktop" is acknowledged then dropped (§2.11).                                                     |
| Local → cloud handoff                 | CLI `/continue-with-cloud` swaps the model only. There's no cloud importer.                                                                          |
| Cloud result → local repo             | Cloud sessions can push a branch or PR. VS Code's pull command is hidden and uncalled.                                                               |
| Chat → persistent notebook source     | Only artifacts and reports can be saved to a project, and they hit the storage cap and scanner gate.                                                 |
| Usage exhaustion → alternative        | Shows the reset time and upgrade, but never names an eligible model, and checkout is waitlist-gated.                                                 |
| Disconnected integration → resume     | Reconnect exists, but nothing resumes the interrupted turn.                                                                                          |
| Published output → versioned update   | Republish to the same link works, but there's no publish-history screen.                                                                             |
| Public creation → private fork        | Shared conversations can be forked (text only). Artifacts and apps can't.                                                                            |
| Personal → shared workspace resource  | Projects can be shared with the right role, but recipients find them only under Workspace > Sharing. Skills, assistants and plugins can't be shared. |

**Not working on any surface:** research → audio overview (no audio-overview generator exists), image → edited image → video (the video contract takes no image), browser page → project source (no "add website" source, and the desktop drops Chrome's page capture), repository → review deck, custom assistant → plugin, and shared artifact → viewer-authorized connected app (published apps are static, with no network access).

## Open live checks added 2026-12-12

- Slack mention that starts a routine, and a schedule created from the CLI (`/route` is a routing-profile command at `apps/cli/src/claude_parity.rs:191`, `/schedule` is separate at `:322`): fire both, read the run results and file one row per run that really fails; the "CLI's route creates a schedule" claim may be stale.
- iPad: the PaywallBottomSheet that opened by itself once (`IPAD-PAYWALL-01`, `audit/live-check/mobile-ipad-gaps-2026-12-03.md`) is now mounted only while a paywall error is set (`apps/mobile/app/(app)/chat/[id].tsx:2947-2951`); on an iPad simulator, run a local chat, go full screen, rotate both ways and confirm no sheet. Tracked here because that file is outside this wave's edit scope.
- Sign in with Apple tokens on account deletion (`PRIVACY-9`, `audit/live-check/ios-app-review-readiness-2026-12-03.md:76`): the repo calls only `deleteUser` (`scheduled-account-erasure.ts:75`); read the identity provider's current documentation, then do a sandbox Apple sign-in, delete the account and check Settings > Sign in with Apple.
- Retained Tauri theme split (`audit/flows/tauri-desktop-completeness-2026-10-17.md:143`): run the current retained Tauri build and read the root classes and `--chat-bg`; no source change that closes it was found. Open-work tracking is in `audit/codex-reaudit/open-work.md` (Retained Tauri validation).
- The 2026-10-15 audit findings (about 70 `AGI-F`, `AGI-V`, `AGI-D` ids, `AUDIT-1015-FINDINGS-RECHECK-01`) have no text in the tree: restore the digest from git history or the archive, rerun on the current web build and file one row per finding that still fails.
