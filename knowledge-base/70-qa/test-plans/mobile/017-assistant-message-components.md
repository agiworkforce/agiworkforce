---
id: "PLAN-mobile-017"
type: "test-plan"
title: "Mobile · 17. Assistant-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "17"
---
# Mobile · 17. Assistant-message components

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S17.01 Assistant/model identity.

- **Expected:** Assistant turns are distinguishable from the user's visually and to assistive tech, ideally naming the assistant/model (R-n).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1129; apps/mobile/src/features/chat/components/MessageBubble.tsx:676 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > send a message and let the answer finish > read the line under the answer (provider · model) (labels found in the code)

## S17.02 Streaming answer body.

- **Expected:** The answer body renders incrementally as tokens arrive, with markdown formatting.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:861 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2534 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > send a message > watch the answer text appear (path not confirmed in the code; trust the screen)

## S17.03 Working indicator.

- **Expected:** While the assistant works and before/while text arrives, a visible (and announced) working indicator is shown.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/StreamingIndicator.tsx:4 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:861 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > send a message > a working indicator appears above the answer (labels found in the code)

## S17.04 Reasoning-summary or activity-summary disclosure.

- **Expected:** An answer offers a collapsible summary of the model's reasoning and/or the work it did (steps, tools), expandable on demand.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2177; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > send a message to a model that supports thinking > tap the thinking chip above the answer labelled 'Show reasoning' (labels found in the code)
- **Needs:** a model that supports thinking

## S17.05 Tool-activity section.

- **Expected:** Tool calls made for the answer appear in a tool-activity section with each tool's name, status and result.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2432; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > send a message that uses a tool (for example web search) > tap the tool activity row under the answer (labels found in the code)
- **Needs:** a Cloud or tool-enabled account (tools must be available)

## S17.06 Source citations.

- **Expected:** Claims in an answer carry citation markers that link to the sources the answer used.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1003 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > ask a question that needs web sources > tap a numbered citation marker in the answer (labels found in the code)
- **Needs:** a web-search capable account

## S17.07 Sources footer.

- **Expected:** A finished answer that used sources ends with a sources footer/list the user can open.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1003 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:2753; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > finished answer that used sources > tap the 'Sources' row under the answer (labels found in the code)
- **Needs:** a web-search capable account

## S17.08 Generated-file cards.

- **Expected:** Files the assistant produced appear as cards on the answer with name/type and open/download.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:1247; apps/mobile/src/features/chat/components/MessageBubble.tsx:2807; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Cloud chat > ask for a file (for example a PDF) > tap the file card on the answer (path not confirmed in the code; trust the screen)
- **Needs:** a Cloud account

## S17.09 Artifact launch cards.

- **Expected:** An answer that created an artifact shows a card that opens the artifact viewer/panel.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2810; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > ask for a document or code > tap the artifact card under the answer (labels found in the code)

## S17.10 Image results.

- **Expected:** Images the assistant generated or returned render inline in the answer (viewable/downloadable).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2534; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > ask for an image > tap the image in the answer (opens full screen) > use 'Save to Photos' or 'Share image' (labels found in the code)
- **Needs:** an account that can generate images

## S17.12 Video results.

- **Expected:** Videos the assistant generated play inline in the answer with controls and download.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2596; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab > ask for a video > the video plays inside the answer; if generation fails, tap 'Retry video generation' (labels found in the code)
- **Needs:** an account that can generate video

## S17.13 Interactive widgets.

- **Expected:** Answers can contain interactive widgets (cards with choices, maps, actions) the user operates in place.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2459; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Chat tab in Cloud mode > ask for a place or a choice > use the card in the answer (labels found in the code)
- **Needs:** a Cloud account

## S17.15 Copy plain text.

- **Expected:** One action copies the whole answer's text to the clipboard.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1149 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Under a finished answer > tap the copy icon (screen-reader name 'Copy') > paste somewhere else (labels found in the code)

## S17.17 Read aloud.

- **Expected:** An answer can be read aloud with text-to-speech from a control on the answer.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:3168; apps/mobile/src/features/chat/components/MessageBubble.tsx:427 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Under a finished answer > tap the speaker icon (screen-reader name 'Read aloud') (labels found in the code)
- **Needs:** a sound output (speaker or headphones)

## S17.18 Stop read-aloud playback.

- **Expected:** While an answer is being read aloud, the user can stop playback from the same place.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:3169; apps/mobile/src/features/chat/components/MessageBubble.tsx:427 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Under an answer that is being read aloud > tap the stop icon (screen-reader name 'Stop reading aloud') (labels found in the code)
- **Needs:** a sound output

## S17.19 Regenerate answer.

- **Expected:** A completed answer can be regenerated in place, producing a new attempt for the same prompt.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:3180; apps/mobile/app/(app)/chat/[id].tsx:1085 (quoted code not found in the file now); apps/mobile/stores/chat/chatExecutionStore.ts:2931 (quoted code not found in the file now)
- **Where to find it:** Under a finished answer > tap the refresh icon (screen-reader name 'Regenerate response') (labels found in the code)

## S17.20 Retry failed answer.

- **Expected:** A failed answer shows a Retry control that re-runs the turn and replaces the failure with the new outcome.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1045 (quoted code not found in the file now); apps/mobile/app/(app)/chat/[id].tsx:1982
- **Where to find it:** A failed answer > the red failure notice under the answer > tap 'Retry' (labels found in the code)
- **Needs:** a way to make a turn fail (for example going offline)

## S17.21 Continue truncated answer.

- **Expected:** An answer cut off by the output limit offers Continue, which resumes the same answer.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/continuableAnswer.ts:36; apps/mobile/stores/chat/chatExecutionStore.ts:3897 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageBubble.tsx:2966
- **Where to find it:** A cut-off answer > tap 'Continue generating' under the answer (labels found in the code)

## S17.22 Rewrite with another model.

- **Expected:** From an answer, the user can regenerate it with a different model in one step.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:1664
- **Where to find it:** Long-press a finished answer > 'Retry with Another Model' (or the dots button 'More message actions for <model>' > 'Retry with Another Model') (labels found in the code)
- **Needs:** a second model available to the account

## S17.26 Revise selected text.

- **Expected:** The user can select part of an answer and ask for that span to be revised or asked about.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/SelectTextSheet.tsx:123
- **Where to find it:** Long-press a finished answer > 'Select Text' > select words > 'Quote in reply' (labels found in the code)

## S17.28 Navigate answer variants.

- **Expected:** When an answer has several attempts, the user can page between them (e.g. '2 of 3').
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:3133
- **Where to find it:** Under an answer that has more than one attempt > the pager between the copy and read-aloud icons (shows '2 / 3' style) (path not confirmed in the code; trust the screen)

## S17.29 Positive feedback.

- **Expected:** A thumbs-up on an answer records positive feedback tied to that message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1188 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:597 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Long-press a finished answer > 'Good Response'; or double-tap the answer (labels found in the code)

## S17.30 Negative feedback.

- **Expected:** A thumbs-down on an answer records negative feedback tied to that message.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1194 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:597 (quoted code not found in the file now); apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Long-press a finished answer > 'Bad Response' (labels found in the code)

## S17.31 Report answer.

- **Expected:** An answer can be reported (e.g. harmful/incorrect) to the trust-and-safety intake from the answer itself.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1126 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ReportFlagButton.tsx:32; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Long-press a finished answer > 'Report…' > choose a category > send (some labels not found in the code; trust the screen)

## S17.32 Share answer or conversation.

- **Expected:** The user can share an answer or the conversation (link or system share sheet).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1172 (quoted code not found in the file now); apps/mobile/src/features/chat/components/FileExportButton.tsx:112; apps/mobile/src/features/chat/components/MessageList.tsx:377
- **Where to find it:** Long-press a finished answer > 'Export Message…' > 'Share Text' or 'Share...'; for the whole chat: chat menu > 'Share link' (labels found in the code)

## S17.35 Export answer.

- **Expected:** A single answer can be exported to a file (e.g. PDF, Markdown, text).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/FileExportButton.tsx:39; apps/mobile/src/features/chat/components/FileExportButton.tsx:111; apps/mobile/src/features/chat/components/MessageBubble.tsx:3259
- **Where to find it:** Long-press the answer, or tap the "More message actions" icon under it > Export Message… > Export as PDF / Export as Text (labels found in the code)
- **Needs:** a finished assistant answer with text

## S17.36 Actual-model and usage details.

- **Expected:** For each answer the user can see which model actually answered and its usage (tokens/cost/time).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:618
- **Where to find it:** Sign in > send a message in a chat > wait for the answer to finish > look at the small grey lines under the answer (labels found in the code)

## S17.37 Partial-result state.

- **Expected:** When an answer fails after producing some output, the partial output is kept and visibly marked incomplete, with the reason.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/utils/messageStreamError.ts:68; apps/mobile/src/features/chat/utils/messageStreamError.ts:181; apps/mobile/src/features/chat/components/MessageBubble.tsx:2155
- **Where to find it:** Sign in > send a long question in a chat > if the answer stops with a provider error after some text, look under the partial text for the notice "Response may be incomplete" with "Retry" (labels found in the code)
- **Needs:** a way to make the provider fail partway through an answer; no button triggers this

## S17.38 Refusal state.

- **Expected:** When the model/safety layer refuses, the answer shows a distinct refusal state (not a generic error or a normal answer), with a next step.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:530
- **Where to find it:** Sign in > send a message in a chat > if the model declines, look under the answer for the notice "The model declined to finish this response for safety reasons." with "Switch model" and "Report" (labels found in the code)
- **Needs:** a model that declines a message; the tester cannot choose this on purpose

## S17.39 Interrupted state.

- **Expected:** An answer the user stopped (or that was interrupted) is marked as stopped, keeps what arrived, and offers to try again.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2931
- **Where to find it:** Sign in > send a long question in a chat > tap "Stop generating" while the answer is streaming > look at the answer (labels found in the code)

## S17.40 Empty-output error state.

- **Expected:** A turn that returns nothing shows an explicit 'no response' error with retry, not an empty bubble.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/utils/messageStreamError.ts:62; apps/mobile/stores/chat/chatExecutionStore.ts:3799
- **Where to find it:** Sign in > send a message in a chat > if the model returns nothing, look under the answer area for the notice "The model finished without returning a response. Try again." (labels found in the code)
- **Needs:** a provider that returns an empty stream; no button triggers this
