# Public site design

Status: Current
Owner: Design system maintainers
Last updated: 2026-12-24

How a public page of `apps/web` is designed and built. The founder set this direction on 2026-12-24
and it replaces every earlier rule about the public site, including the ones that kept motion
restrained and banned parallax. Wording follows [product-copy.md](product-copy.md).

## The idea

**The window stays, the model changes.** One real product window, shown large and whole, is the
constant object of the site. Inside it the model, the task and the app change. Moving between pages
turns that window into the next page's window.

Everything else follows from the page's own purpose. The pages share a foundation, never a layout:
if two pages could swap their content without anyone noticing, one of them is not designed yet.

## Foundation

| What                                                   | Where                                                |
| ------------------------------------------------------ | ---------------------------------------------------- |
| Colour, type, space, radius, shadow, motion values     | `features/site/styles/tokens.css`, under `--s-*`     |
| Type classes, widths, buttons, links, forms, folds     | `features/site/styles/base.css`                      |
| Named movements and page transitions                   | `features/site/styles/motion.css`                    |
| Page frame, header, menus, footer, window, small parts | `features/site/components/`                          |
| A page's own composition                               | `features/site/<page>/`, with a CSS module beside it |

A page is wrapped in `SitePage`. Its styles live in CSS modules; module rules that must beat a
shared class start with `[data-site]`.

**Colour.** Seven colours: white `#FFFFFF`, off-white `#F8FAFC`, light grey `#E5E7EB`, medium grey
`#9CA3AF`, dark grey `#374151`, near-black `#111827`, blue `#2563EB`. Anything else is a mix of two
of them. Blue is what is live: the primary action, links, the current choice, focus. It is never a
wash, a gradient or a heading. Medium grey is too light for small text on white; there it is for
icons and large figures. `.s-coal` is the near-black band, and remaps the tokens inside it.

**Type.** Mona Sans, with its width axis (75 to 125) as the voice of a page. Geist appears only
inside product windows. Geist Mono is for code, commands and dates.

**Windows.** The coded product previews (`app-preview/`, `scenes/`) are the main visual asset. They
are shown at the width of the page, whole, in `Window`: never cropped, tilted, covered by text or
set as a thumbnail beside a paragraph. On a phone `window.css` lays the interface out again at a
phone's width. One window on a page may be `shared`, which is what turns it into the next page's.
No authored answer sits beside the name of a real model: example answers run on Auto.

## Motion

Every movement answers something: a page arriving, a part coming into view, a choice, a change.

- Scrolling is native. Nothing takes it over.
- Scroll-linked work uses CSS scroll timelines inside `@supports`; without them the page is composed
  as a plain sequence. `HomeStory` is the pattern for a held stage.
- Entrances use `Reveal` below the first screen and `.s-arrive` on it. Text is in the first HTML and
  is only ever hidden by a script that is about to show it.
- Only `transform`, `opacity` and `clip-path` move. A window performs one action, once, and rests.
- Page changes use React's `ViewTransition`; the header holds still.
- Reduced motion shows the resting state everywhere, equally composed.

## Checks

Look at the page while scrolling it, at 1440, 768 and 390 wide, in both themes. Text meets WCAG 2.2
AA, targets are 44px on touch, nothing scrolls sideways at 320. Addresses, headings, metadata and
structured data belong to `docs/marketing/seo.md` and do not change with the design.
