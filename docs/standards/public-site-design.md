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
of them. Words use these colours and no others: near-black headings, dark grey text, blue links.
Blue is also the main button, the mark on a current choice, and focus. Full colour is welcome where
something real carries it: company logos, the product inside its window, pictures. The page does not
fill itself with blue gradients, glows or drawn backdrops. Medium grey is too light for small text on white; there it is for icons.
`.s-coal` is the near-black band, and remaps the tokens inside it.

**Type.** Mona Sans at normal width, 600 for headings, set tight. The scale is moderate, because the
product is the loud part: about 66px for the first heading, 46px for a chapter, 34px and 19px below
it, 16px and 15px for text. Use the `--s-t-*` tokens; nothing on a page is larger than the first
heading. Geist appears only inside product windows. Geist Mono is for code, commands and dates.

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
