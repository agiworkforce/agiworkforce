# Native phone apps

Status: Proposed
Owner: Mobile engineer role
Last updated: 2026-12-29

The phone apps will be written again in Swift for iPhone and iPad and in Kotlin for Android
(D-2026-12-27-06 in `docs/decisions/2026-12-27-native-phone-apps.md`). Nothing is built. This directory
holds what is ready for the start.

## What is here

- [design.md](design.md): values, decisions, rules, the new place of every row of today's app, and words.
- [screens-dark.webp](screens-dark.webp) and [screens-light.webp](screens-light.webp): the eight main screens.
- [all-screens-dark.webp](all-screens-dark.webp): all 39 screens with their numbers.
- `docs/research/mobile-leaders-2026-12-27.md` and `docs/research/mobile-leaders-direct-look-2026-12-29.md`:
  the newest phone apps of the leaders, first from their pages and pictures, then on a real phone.
- `docs/research/mobile-layout-2026-11-12/`: older, measured screens of the leaders, still valid for
  settings, plans and sheets.

## Open before anyone builds

1. ChatGPT Free, Claude, Merlin, Gemini and Perplexity were looked at on the founder's iPhone on 2026-12-29
   (`docs/research/mobile-leaders-direct-look-2026-12-29.md`). Section 4 there lists seven things this
   design could take over; the founder has not decided on them. ChatGPT for
   subscribers was read from OpenAI's pages and pictures the same day
   (`docs/research/chatgpt-subscriber-look-2026-12-29.md`): it has a bar at the bottom like Claude, which this
   design leaves out.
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
