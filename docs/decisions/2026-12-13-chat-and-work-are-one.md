# Chat and Work are one composer on every surface

Status: Current
Owner: Founder
Last updated: 2026-12-13

The founder, during the mobile readiness run on 2026-12-13: "there is no seperate toggle for work,
now it is unified follow apps/web". The leaders made the same choice, and `docs/product/requirements.md`
cites Claude's "Cowork and Chat are one Claude".

## Decisions

- **D-2026-12-13-01 No surface has a separate Chat/Work switch.** Every surface uses one composer and
  follows `apps/web`:
  - The composer sends `work_mode: 'auto'` (`CLOUD_WORK_MODE_AUTO`) on every Cloud turn. The server
    decides whether the turn runs as Work, in `resolveTurnWorkMode` in
    `apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts`.
  - The person asks for Work explicitly with "Run as task" in the composer's + menu (web
    `ComposerPlusMenu`). It applies to the next send only and clears once the send is accepted.
  - A plan without Work still sends `'auto'`. The server answers in chat and reports that Work was
    withheld (`X-AGI-Work-Withheld`), and the surface says so under the reply ("This reply ran as
    chat") with the plan notice. It shows no purchase control where the surface sells nothing.
  - No surface keeps a global or persisted work mode that could leave a person in Work with no
    visible way out.
- **Mobile.** Mobile follows this from commit 21219be0c1: `WorkModeSwitch` was removed, and "Run as
  task" is in the + sheet (`AddToChatSheet.tsx`). The 2026-12-13 readiness run verified it on iOS
  and Android simulators.
- **Other surfaces.** Desktop, Chrome, VS Code and the CLI follow this record. A separate Work
  switch found on any of them is a defect against D-2026-12-13-01. `PlanModeToggle` in
  `packages/ui/unified-chat` is the coding plan mode, not a Work switch.
