# Continue the look of the signed-in screens and AGI Desktop

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

This note says what is finished, what is not, and what comes after it. Delete a point in the commit
that settles it, move a fault you find to `audit/registers/known-flaws.md`, and delete this file when it
is empty. The decision is `docs/decisions/2026-12-26-one-look-and-code-in-desktop.md`.

## Finished and checked by two readers in the running app

- The window around Code in AGI Desktop: full screen, zoom, the small channel, the switch between Home
  and Code, and the question before unsaved changes are lost.
- One look for every signed-in screen, the chat list, and the permission question at the message box.

## Not checked

- Anything on a real Mac: window buttons, dragging the window, logging out while a question is open.
- The VS Code changes of 2026-12-26 in a real editor window; the steps are in `docs/qa/vscode`.

## Next

- The frame of the chat: the order of the first row, the folded list, the header, one side panel with
  tabs, a column with the files made, and a message box of one row. It is built on its own branch and
  follows as its own change.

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
