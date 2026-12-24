# Public site design

Status: Current
Owner: Design system maintainers
Last updated: 2026-12-24

How a public page of `apps/web` is put together. The rules below live in code; this page says which
part to reach for and why. Colour roles are in
[ui-colour-and-interaction.md](ui-colour-and-interaction.md), wording in
[product-copy.md](product-copy.md).

## The idea

The site reads like an instrument for choosing models: black on white, exact, with one blue that
marks what is chosen. Hierarchy comes from type size, a rule and space. A box is for something you
operate or a picture of the product, never for a paragraph.

## Owners

| What                                            | Where                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| Colour, type, spacing, radius and motion tokens | `[data-design='agi']` in `apps/web/app/globals.css`                                   |
| Page header, section and heading sizes          | `packages/ui/design-tokens/src/tailwind.css`, `system/page-header.css`                |
| Components                                      | `apps/web/features/marketing/components/system/`, exported from its `index.ts`        |
| The home page's own parts                       | `apps/web/features/marketing/components/home/`                                        |
| Sections the app pages share                    | `SurfaceSections.tsx` and `LandingSections.tsx`, which only arrange system components |

## Rules

1. **One blue.** `--agi-choice` marks the selected model, tab or page, and keyboard focus. It is
   never decoration, a button fill or a heading.
2. **Black bands.** `.agi-ds-slab` keeps a band black in both themes: the router, closing sections
   and the footer. It maps the working tokens, so components inside need no second colours.
3. **Two columns.** A section that opens with its heading sets the heading left and the matter
   right. Tables, frames and comparisons keep the full width; `data-wide` asks for it. The layout
   answers the section's own width, so it also works beside a contents list.
4. **Rules, not cards.** A cell of text (`.agi-ds-card`) is a rule and space. Links with a line of
   text are `LinkRows`. Prices, seats and choices are columns under one strong rule.
5. **One button.** 44px high, 8px corners, filled once a group. The second is outlined and a third
   is a link. No pills.
6. **Three corner sizes.** 6px inside a frame, 8px for controls, 12px for frames.
7. **Shadows** belong to product frames and open panels only.
8. **Motion** follows an action or draws a diagram once. Everything stops under
   `prefers-reduced-motion`, and nothing is hidden until it animates.
9. **Tables** are real tables. Under 768px each row becomes a block that names its columns, so
   nothing scrolls sideways or disappears.
10. **Reading.** Running text is 17px or more, at up to 68 characters a line. Labels are never under
    14px. Every size is a `--agi-text-*` or `--public-*` token.

A new page starts from `PageHero`, then `TitledSection`, `Band`, `Columns`, `LinkRows`, `Ledger` or
`DataTable`, and ends with `ClosingBand` when there is one thing to do next. Add a component only
when none of these carries the content.

## Checks

`theme-contrast.test.ts` measures every token pair in both themes and on the black band.
`check:css-tokens` pins the corner and motion mapping, and
`public-typography-source.spec.ts` refuses a new literal type size. The browser specs named
`public-*`, `home-surface-explorer` and `phone-layout-rules` in `apps/web/e2e` check widths from
320px, tap areas, overflow and contrast.
