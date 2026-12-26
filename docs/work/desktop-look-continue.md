# Continue the look of the signed-in screens and AGI Desktop

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

The work stopped on 2026-12-26 in the middle of its second round. This note says what is finished,
what is not, and what comes after it. Delete a point in the commit that settles it, move a fault you
find to `audit/registers/known-flaws.md`, and delete this file when it is empty. The decision is
`docs/decisions/2026-12-26-one-look-and-code-in-desktop.md`.

## Finished and checked by a second reader

- The window around Code in AGI Desktop: full screen, zoom, the small channel, the switch between Home
  and Code (commit "give agi code the whole window"). Not seen on a Mac.
- The look as the default for every signed-in screen (commit "make the new look the default for every
  signed-in screen").

## Unfinished: the second round, one commit titled "carry on the second round"

Three parts were built at the same time and stopped before their last tests and their check.

- **The list of the web chat like the list in Code.** One top row, New chat and Search as words, projects
  that fold, one line for each chat, a foot with person, plan and a ring for usage. Built; its last look
  in the running app was under way.
- **A permission question at the message box** (`ApprovalDock.tsx`, `DockedApproval.tsx`), always in view
  with Deny and Allow. Built; its browser test `chat-permission-question.spec.ts` passed at three sizes.
- **Everything else**: messages, billing, workspace and staff pages, the Security address in settings, the
  sign-in page of the desktop app, the website's product pictures. Most of it is built; which routes were
  looked at is not written down, so look at every signed-in route once.

Then have a second reader try all of it, run the guard chain and every package's own lint and types, and
renew the picture baseline of the desktop sign-in page from the runner's own render.

## To add to the same pull request

- `apps/desktop/electron/main.ts`: an unsaved edit makes Quit, the restart after an update and a click on a
  notification do nothing, without a word. Handle `will-prevent-unload` with the question "Leave without
  saving?" and the answers "Stay" and "Leave without saving". After Stay, `quitConfirmed` and `appQuitting`
  are false again and the route is the one on screen.
- `apps/desktop/electron/runtime/dispatcher.ts`: the reason for `developer_sessions_allow` also says that
  local routines waiting for the folder can then run.
- `main.ts`, `createAgentNotifier`: pass `openSchedules` once the notifier in main takes it.

## After it

1. The mobile app: Expo SDK 58, then the same look.
2. The documentation of the website's frontend, as the founder asked on 2026-12-26. It documents and
   changes nothing: no component, page, style or behavior. Ten parts: overview; every page and route;
   information architecture; the design system as built; a catalog of components; a specification for each
   significant page; interactions; responsive and accessibility behavior; implementation architecture;
   quality and verification. One central index, existing owners used instead of copies, real file names,
   every statement marked implemented, partly implemented, planned or unverified, no empty documents.
   At the end: documents made and updated, routes and components covered, what could not be verified, what
   is missing or contradictory, and a coverage report.
