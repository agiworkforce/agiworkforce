---
id: "PLAN-desktop-050"
type: "test-plan"
title: "Desktop · 50. Audio overviews, speech generation, and music"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "50"
---
# Desktop · 50. Audio overviews, speech generation, and music

3 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S50.01 Text-to-speech playback.

- **Expected:** An assistant reply can be played aloud as speech.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3982; apps/web/features/chat/components/messages/ChatMessageList.tsx:1773; apps/web/lib/hooks/useTTS.ts:379
- **Where to find it:** Open a chat with an assistant reply > hover the reply and click the "More message actions" button > "Read message aloud" (labels found in the code)
- **Needs:** a browser or desktop app with speech support (a system voice); an account with a chat that has an assistant reply

## S50.02 Voice and language selection.

- **Expected:** The user can choose the voice and language used for spoken playback.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1349 (quoted code not found in the file now); apps/web/lib/hooks/useTTS.ts:361
- **Where to find it:** Settings > General > Preferences > "Backup read-aloud voice" (labels found in the code)
- **Needs:** a browser or desktop app that lists system voices (if it lists none, the row says "This browser has no voices, so read-aloud has no backup.")

## S50.03 Speaking-rate control where supported.

- **Expected:** Where supported, the user can set the speaking rate of playback.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/GeneralSection.tsx:1266 (quoted code not found in the file now); apps/web/lib/hooks/useTTS.ts:355
- **Where to find it:** Settings > General > Preferences > "Read-aloud speed" (labels found in the code)
- **Needs:** a browser or desktop app with speech support; a chat with an assistant reply
