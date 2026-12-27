# Native phone apps

Status: Proposed
Owner: Mobile engineer role
Last updated: 2026-12-27

The phone apps will be written again in Swift for iPhone and iPad and in Kotlin for Android
(D-2026-12-27-06 in `docs/decisions/2026-12-27-native-phone-apps.md`). Nothing is built. This directory
holds what is ready for the start.

## What is here

- [design.md](design.md): values, decisions, rules, the new place of every row of today's app, and words.
- [screens-dark.webp](screens-dark.webp) and [screens-light.webp](screens-light.webp): the eight main screens.
- [all-screens-dark.webp](all-screens-dark.webp): all 39 screens with their numbers.
- `docs/research/mobile-leaders-2026-12-27.md`: the newest phone apps of the leaders.
- `docs/research/mobile-layout-2026-11-12/`: older, measured screens of the leaders, still valid for
  settings, plans and sheets.

## Open before anyone builds

1. The founder wants the new designs of the ChatGPT and Claude phone apps looked at directly. The study
   has no picture of the inside of the new ChatGPT app: an open chat, the list, the plus menu, the choice
   of a model, settings. Compare the drawn design with them first, above all the bar at the bottom that
   ChatGPT and Claude now have and this design leaves out.
2. The founder saw the eight main screens and has not approved them for building.
3. Large text, tablets, landscape, movement and right-to-left languages are not drawn.
4. The plan for the native apps is not written: which parts of the shared TypeScript code become a
   service or a contract, how sign-in, purchases, local models and push messages move, and how the two
   apps replace the Expo app in the stores without anyone losing a chat.

## The present app until then

`apps/mobile` still differs from the website: half of its pages stand on `#171717` or `#F7F7F7` instead of
black and white, it uses the system's letters, and it has five kinds of outline. The values are owned by
`packages/ui/design-tokens` and `apps/mobile/src/ui/theme`; the table "Values" in [design.md](design.md)
says what they become. Its faults are rows `MOBILE-*` in `audit/registers/known-flaws.md`.
