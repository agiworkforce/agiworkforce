# Chat and Work are one composer on every surface

Status: Current
Owner: Founder
Last updated: 2026-12-24

The founder, during the mobile readiness run on 2026-12-13: "there is no seperate toggle for work,
now it is unified follow apps/web". The leaders made the same choice, and `docs/product/requirements.md`
cites Claude's "Cowork and Chat are one Claude".

## Decisions

- **D-2026-12-13-01 No surface has a separate Chat/Work switch.** Every surface uses one composer and
  follows `apps/web`:
  - The composer sends `work_mode: 'auto'` (`CLOUD_WORK_MODE_AUTO`) on every Cloud turn. The server
    decides whether the turn runs as Work, in `resolveTurnWorkMode` in
    `apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts`.
  - The person asks for a task in words. The "Run as task" row this record first allowed in the
    composer's + menu is superseded by D-2026-12-24-01.
  - A plan without Work still sends `'auto'`. The server answers in chat and reports that Work was
    withheld (`X-AGI-Work-Withheld`), and the surface says so under the reply ("This reply ran as
    chat") with the plan notice. It shows no purchase control where the surface sells nothing.
  - No surface keeps a global or persisted work mode that could leave a person in Work with no
    visible way out.
- **Mobile.** Mobile follows this from commit 21219be0c1: `WorkModeSwitch` was removed. The
  2026-12-13 readiness run verified it on iOS and Android simulators, with the "Run as task" row
  that D-2026-12-24-01 later removed.
- **Other surfaces.** Desktop, Chrome, VS Code and the CLI follow this record. A separate Work
  switch found on any of them is a defect against D-2026-12-13-01. `PlanModeToggle` in
  `packages/ui/unified-chat` is the coding plan mode, not a Work switch.
- **Public website (2026-12-24).** The founder: "There is no seperate AGI work now it is unified".
  No public page, plan table, help article or search title names AGI Work. The capability is called
  "multi-step tasks" and belongs to the chat. `/agi-work` keeps its address.
- **D-2026-12-24-01 No surface offers a choice of a task.** The founder on 2026-12-24: "There is no
  seperate AGI work now it is unified" and "Are we still using anything like AGI Work option? There
  should be no seperate option anymore". It supersedes the "Run as task" row above, and
  D-2026-09-10-03 (project chats landing in AGI Work): a chat in a project is an ordinary chat.
  - No toggle, menu row, chip, palette entry, button, card, tab or address on any surface offers or
    preselects a task. Every Cloud message a person writes carries `work_mode: 'auto'`, and the
    server decides. `/agi-work` opens an ordinary new chat for a signed-in person.
  - Four sends still carry `'agiwork'`, because the person already asked for that task: approving or
    retrying a plan, a task asked for by voice, regenerating the reply of an older turn that was sent
    as a task, and running a past task again from Tasks. Running again shows the past task's limits
    under the composer, applies to one send, and Cancel turns the draft back into an ordinary message.
  - An older client that sends `'agiwork'` keeps working. The wire values, columns, routes, stored
    data and analytics names (`agiwork`, `agi_work`, `work_mode`) are unchanged. A choice an older
    client stored is dropped on load: an offline message on mobile, a project handoff on the web.
  - Asking in words is now the only way to choose a task, so the explicit request is read in every
    language the product ships, with its negations: `packages/ai/routing/src/work-task-requests.ts`.
    A language added to `packages/ui/i18n/locales` without a pattern there fails
    `packages/ai/routing/src/__tests__/work-task.test.ts`. The multi-step heuristic stays English and
    unchanged, because a false positive spends usage the person did not ask to spend.
  - A run that needs a name is a "task". The usage list says "Tasks", plan lists say "Multi-step
    tasks", and no surface shows "AGI Work" or "Work mode".
    `PRODUCT_NAMES` has no `work`. The page at `/tasks` is titled "Tasks" on every surface.
  - A reply to a request the plan leaves out says "This reply was a single answer. Longer multi-step
    tasks are included in" and the plans from the catalog (`singleAnswerPlanNotice` in
    `packages/contracts/types/src/work-usage.ts`), not that it "ran as chat".
  - The words the assistant itself uses change with `chat.system@41`. The chat route pins
    `chat.system@26`, whose published text is immutable and still names AGI Work, until version 41
    or later passes the evaluation gate and is promoted.
