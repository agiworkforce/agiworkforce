# Continue the look of the signed-in screens and AGI Desktop

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

This note says what is finished, what is not, and what comes after it. Delete a point in the commit
that settles it, move a fault you find to `audit/registers/known-flaws.md`, and delete this file when it
is empty. The decision is `docs/decisions/2026-12-26-one-look-and-code-in-desktop.md`.

## Finished and checked by two readers in the running app

- The window around Code in AGI Desktop: full screen, zoom, the small channel, the switch between Home
  and Code, and the question before unsaved changes are lost.
- One look for every signed-in screen, the chat list, and the permission question at the message box.
- The frame of the chat and of Code on the web (`docs/decisions/2026-12-27-frame-of-the-chat.md`).

## Not checked

- Anything on a real Mac or a real Windows PC: window buttons, dragging the window, logging out while a
  question is open. The Windows buttons were seen only in a simulated window.
- The translations of the new words by people who speak the ten languages beside English and Spanish.
- The VS Code changes of 2026-12-26 in a real editor window; the steps are in `docs/qa/vscode`.

## Still to correct

- The pages of the knowledge base cannot be rebuilt from their data as they stand: about 80 feature pages
  were corrected by hand without an entry in `knowledge-base/data/corrections.json`, and on Linux step 2
  stops at F006-05, because its correction expects the file names of a Mac (`input.tsx` for `Input.tsx`).

## After it

1. Code on the web and Home still open two different windows for the choice of the model.
2. The mobile app: Expo SDK 58, then the same look.
3. The documentation of the website's frontend, as the founder asked on 2026-12-26. It documents and
   changes nothing: no component, page, style or behavior. Ten parts: overview; every page and route;
   information architecture; the design system as built; a catalog of components; a specification for each
   significant page; interactions; responsive and accessibility behavior; implementation architecture;
   quality and verification. One central index, existing owners used instead of copies, real file names,
   every statement marked implemented, partly implemented, planned or unverified, no empty documents.
   At the end: documents made and updated, routes and components covered, what could not be verified, what
   is missing or contradictory, and a coverage report.
