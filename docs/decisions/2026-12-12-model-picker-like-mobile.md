# The model picker follows AGI Mobile's sheet on web, desktop and Chrome

Status: Current
Owner: Founder
Last updated: 2026-12-12

The founder's direction of 2026-12-12 on the model picker. Until this record the web picker (which
the desktop app shows) opened as a headerless menu with no search field: a short list of the current,
recommended and favourite models with a guidance line on each row, then Auto with Instant, Best and
Economy beside it, and the full catalogue behind All models. A typed letter opened the catalogue.
The Chrome extension had its own dropdown with an AGI Work switch and toggles mixed in with models.

The founder's words, 2026-12-12: "I like the model selector like the one which is present in AGI
Mobile", "I want the same model selector of AGI Mobile for web as well", "even desktop application",
"keep effort and filters collapsed, remove AGI Work toggle", "remove everything else like instant,
best, etc apart from Auto", "in model selector only keep things regarding models, it's not + menu",
"quick ... should be in filters, and deep research should be in + menu", and of menu rows, "there is
no need of explanation written under, people can simply understand".

## Decisions

- **D-2026-12-12-05 One picker layout on every surface, AGI Mobile's.** The picker opens with a
  title and a close button, a search field that narrows the list in place, and Filters as one
  collapsed row that shows what is on and opens its chips (Instant, Economy, Images, Files) below.
  The chip rules have one owner, `packages/contracts/types/src/model-picker-filters.ts`.
- **D-2026-12-12-06 Models only, Auto alone.** The picker holds model choices and nothing else: Auto
  first, then one row per provider whose selected, favourite or recommended model leads, with the
  rest under its chevron. Instant, Best and Economy are no longer offered beside Auto. Quick, Auto's
  fast routing (the `speed` routing profile), is a Filters chip shown only while Auto is selected.
  Deep Research and extended thinking live in the composer's + menu; there is no AGI Work switch in
  the picker. On web, effort keeps its own composer control beside the picker.
- **D-2026-12-12-07 Names only on rows.** A row shows the model's name, its provider mark and its
  price band. The guidance phrase, usage note and capabilities stay in the row's accessible
  description for screen readers. Menu rows in the + menu likewise show their label alone, with
  what they do as the tooltip.
- **D-2026-12-12-08 The Free plan keeps its short list.** A Free or signed-out picker shows Auto and
  the free models; every model, locked ones with their plan, is in All models.

These supersede the picker layout recorded in `knowledge-base/70-qa/design-revision-3.md` (a
headerless menu, guidance lines, automatic choices after the models) where they differ.
