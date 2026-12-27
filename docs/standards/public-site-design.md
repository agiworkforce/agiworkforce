# Public site design

Status: Current
Owner: Design system maintainers
Last updated: 2026-12-24

How a public page of `apps/web` is designed and built. The founder set this direction on 2026-12-24
and it replaces every earlier rule about the public site, including the ones that kept motion
restrained and banned parallax. Wording follows [product-copy.md](product-copy.md).

This page holds the rules. What each public page contains today, section by section, is in
[pages-public.md](../architecture/web-frontend/pages-public.md); the values as they are drawn, and where a page leaves these
rules, are in [design-system.md](../architecture/web-frontend/design-system.md).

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

This is the only public system. `features/marketing` holds what the pages show: the coded previews,
the navigation data, the use-case text and the waitlist forms. The `[data-design='agi']` tokens in
`app/globals.css` serve product screens and no public page.

A page is wrapped in `SitePage`. Its styles live in CSS modules; module rules that must beat a
shared class start with `[data-site]`, or name the shared class as well (`.apps :global(.s-chip)`)
where it has `[data-site]` itself: the bundler does not keep the order of the sheets, so a rule of equal
weight wins on one page and loses on another.

**Colour.** Seven colours: white `#FFFFFF`, off-white `#F8FAFC`, light grey `#E5E7EB`, medium grey
`#9CA3AF`, dark grey `#374151`, near-black `#111827`, blue `#2563EB`. Anything else is a mix of two
of them. Words use these colours and no others: near-black headings, dark grey text, blue links.
Blue is also the main button, the mark on a current choice, and focus. Full colour is welcome where
something real carries it: company logos, the product inside its window, pictures. The page does not
fill itself with blue gradients, glows or drawn backdrops. Medium grey is too light for small text on white; there it is for icons.
The dark ground is pure black,
`#000000`, in the dark theme and in every dark area of the light one, with boxes, chips and lines a
neutral step lighter (`--c-black-*`); near-black is for words and buttons on white, never a ground.
`.s-coal` is the black band, and remaps the tokens inside it. `tokens.css` is the only file of the
site that holds colour values: everything else mixes its names (`color-mix(in srgb, var(--c-…) 7%,
transparent)`), and a drawn picture has its colours there too, as `--art-*`.

**Type.** Mona Sans at normal width, 600 for headings, set tight. The scale is moderate, because the
product is the loud part: about 66px for a first heading in one size, 46px for a chapter, 34px and 19px below
it, 16px and 15px for text. Use the `--s-t-*` tokens; nothing on a page is larger than the first
heading. Geist appears only inside product windows. Mona Sans Mono, its code version, is for code, commands and dates,

**Windows.** The coded product previews (`app-preview/`, `scenes/`) are the main visual asset. They
are shown at the width of the page, whole, in `Window`: never cropped, tilted, covered by text or
set as a thumbnail beside a paragraph. On a phone `window.css` lays the interface out again at a
phone's width. One window on a page may be `shared`, which is what turns it into the next page's.
No authored answer sits beside the name of a real model: example answers run on Auto.

## The page

The founder's closest reference is onesuperbrain.com, its typeface aside.

- **Squared paper.** Every page opens on faint squares with a few blocks a shade lighter or darker,
  and the squares under the pointer light up and go out (`Squares`, placed by `SitePage`). A later
  section may ask for it with `s-on-squares`. A hero leaves its own ground transparent so it shows.
- **The bar floats**, white on the page, with its mark on the page's left edge. Anything that sticks
  does so at `--s-header`, which counts the bar and the gaps around it.
- **A first heading may have two sizes**: a few words very large, about 100px, then the rest at under
  half of that. Two lines at most, and only on a page's first heading.
- **The main window stands on a sheet of coloured paper** where a page wants warmth: a soft tone with
  a fine grain, never a wash, a glow or blue.
- **The company's name closes the page** at full width, fading into the footer (`GreatName`).

## Boxes, chips and controls

The founder chose this language from Framer, Shaders, Linear, Morphic, Layer9 and the white parts of
Droxy. It lives in `styles/surfaces.css` and `components/Box.tsx`.

- **A box shows, then names.** Its body is a real piece of the interface at reading size that fades
  into the floor. Under it, one line in two tones: the name in ink with a full stop, then one softer
  sentence. The whole box is the link. Boxes and buttons carry no arrow.
- **The surface is one step off the ground**: white on off-white, with a hairline ring and a wide,
  soft shadow; on black a shade lighter than its band, with a lit top edge. No borders in colour, no
  icons in tinted squares, no gradients.
- **A group is composed.** Boxes in one group have different widths, because their contents do.
  Things that belong together share one frame divided by hairlines (`data-joined`).
- **Chips** are 30px, softly tinted, without an outline; the chosen or movable one is raised white.
  A logo sits at the start in its own colour.
- **Choices** of two to six are a segmented control (`.s-seg`), with one key that slides.
- **Windows** carry the three lights in Apple's colours. Logo tiles (`.s-tile`) look like keys.
- A chapter heading may have two tones: the statement, then what it means, in `.s-tone`.

Every page ends with the contact section (`ContactBand`): one line, one sentence and an email field
that stores the address with consent and shows it to the operator dashboard. It stands on the
footer's ground, directly above it, so a page has no closing call to action of its own. Pages that
already are a way to get in touch turn it off.

Boxes are for a small set of peers. Facts to compare stay in tables, steps stay in sequence, and the
large window stays the main object of the page.

## Fields and outlined buttons

One soft hairline (`--s-line`; `--agi-ext-border` in the extension) on a solid fill, which is a step
lighter than the ground on black. Being typed in, a field's edge firms up a little; the caret shows
where the typing goes. No blue ring, no glow and no see-through box. The ring stays for buttons, menus
and links reached with the keyboard, and for the message box when Tab reached it.

## What no screen of ours has

The founder's list of 2026-12-26, for the website and all apps. It names what makes a page look
machine-made:

- arrows on buttons, dots between words, a small label or pill above a headline, numbered sections
- one slanted word in a headline, two-word sentences, the words "quiet" and "real" as decoration
- icon squares above headings, rows of equal icon cards, a box around everything
- coloured bars on the side of a box, glows behind a hero, pulsing dots, dithering, sparkle icons,
  cream grounds, Instrument Serif
- sections that fade in on scroll, figures nobody measured

`npx impeccable detect <url or folder>` ([impeccable](https://github.com/pbakaus/impeccable)) finds
most of these on a rendered page. Run it before showing a design. It also reports Mona Sans, which is
the founder's choice, and does not know the dots or the wording, which a reader has to check.

## Motion

Every movement answers something: a page arriving, a choice, a change.

- Scrolling is native. Nothing takes it over.
- Scroll-linked work uses CSS scroll timelines inside `@supports`; without them the page is composed
  as a plain sequence. `HomeStory` is the pattern for a held stage.
- Nothing fades or slides in because the reader scrolled to it. Only the first screen arrives, with
  `.s-arrive`, and its text is in the first HTML.
- Only `transform`, `opacity` and `clip-path` move. A window performs one action, once, and rests.
- Page changes use React's `ViewTransition`; the header holds still.
- Reduced motion shows the resting state everywhere, equally composed.

## Checks

Look at the page while scrolling it, at 1440, 768 and 390 wide, in both themes. Text meets WCAG 2.2
AA, targets are 44px on touch, nothing scrolls sideways at 320. Addresses, headings, metadata and
structured data belong to `docs/marketing/seo.md` and do not change with the design.
