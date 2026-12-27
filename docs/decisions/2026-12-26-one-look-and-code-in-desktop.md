# One look for every signed-in screen, and AGI Code fills the Desktop window

Status: Current
Owner: Founder
Last updated: 2026-12-26

The founder saw the screens as drawings before they were built and chose between them on 2026-12-26.
The rules of the look are owned by `docs/standards/ui-colour-and-interaction.md`, its values by
`packages/ui/design-tokens/src/foundation.css` and `chat.css`, and how Desktop holds AGI Code by
`docs/architecture/desktop.md`, not by this record.

- **D-2026-12-26-01 Dark is pure black.** The founder chose it after seeing the drawings beside a dark
  grey. The page is `#000000`, a surface is one step up, and one soft grey hairline divides them.
- **D-2026-12-26-02 Every screen a person signs in to has the same look.** Home and Code, settings,
  billing, workspace, staff pages, notices and passing messages, on the web and in AGI Desktop.
  - Surfaces are solid. A state is said in words and never as a coloured outline or a tinted box.
  - Black, white and greys, and one blue for Send, Allow, links, focus and the current choice.
  - A permission question is short, shows the change itself and has two answers in sight.
  - No page has its own set of colours. The public website keeps its own standard,
    `docs/standards/public-site-design.md`, in the same font and greys.
  - `apps/web/shared/components/__tests__/signed-in-look.test.ts` reads the sources and fails when one
    of these comes back.
- **D-2026-12-26-03 AGI Code fills the window of AGI Desktop.** The app draws no list and no row beside
  it. Home and Code is one small switch at the same place on both sides.
  - The app and AGI Code speak through one small typed channel,
    `packages/contracts/local-runtime/src/agi-code-frame.ts`. In go the platform, full screen, the room
    of the window buttons, light or dark, and the zoom. Out come two words, home and settings. No
    credential, path or chat title passes through it.
  - AGI Code's source stays in its own private repository (D-2026-12-24-07). This repository holds
    only the app's side, in `apps/desktop/electron/agiCode`, and `pnpm check:agi-code-private` fails
    when any of the source arrives here.

## How to go back

- **The colours.** The black is one value, `--neutral-0` in `foundation.css`, with `--n-1000` beside
  it for the page role. Set both to the wanted grey; every signed-in screen reads them, so no page
  changes. `theme-contrast.test.ts` says which ratios then have to be looked at again.
- **The whole look.** Revert the commit titled "make the new look the default for every signed-in
  screen" and the ones after it for the same look. They hold no migration and no stored preference, so
  nobody loses data.
- **Code in the window.** Turn AGI Code off with the app's own setting, `agiCode`, which is off unless
  a person turned it on. The Code tab then shows the hosted screens as before, and the chats stay in
  `~/.agi-code`. To give the page its list back while AGI Code stays, revert the commit
  titled "give agi code the whole window". The view then keeps clear of the list again.
