---
id: "PLAN-desktop-017"
type: "test-plan"
title: "Desktop · 17. Assistant-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "17"
---
# Desktop · 17. Assistant-message components

31 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S17.01 Assistant/model identity.

- **Expected:** Assistant turns are distinguishable from the user's visually and to assistive tech, ideally naming the assistant/model (R-n).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2411; apps/web/features/chat/components/messages/MessageBubble.tsx:4127; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Any answer > the "More message actions" button (the three dots under the answer). The top of that menu shows which model answered. (labels found in the code)

## S17.02 Streaming answer body.

- **Expected:** The answer body renders incrementally as tokens arrive, with markdown formatting.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2884; apps/web/lib/hooks/useChatStream.ts:2573 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** no screen of its own. No single control; the streaming render is in MessageBubble.tsx and useChatStream.ts. Not verified in a browser.

## S17.03 Working indicator.

- **Expected:** While the assistant works and before/while text arrives, a visible (and announced) working indicator is shown.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/TypingIndicator.tsx:17; apps/web/features/chat/components/messages/ChatMessageList.tsx:2008; apps/web/features/chat/components/messages/ChatMessageList.tsx:2090; apps/web/features/chat/components/messages/ChatMessageList.tsx:1350
- **Where to find it:** no screen of its own. The announced status is set in ChatMessageList.tsx; I did not confirm the screen-reader announcement itself.

## S17.04 Reasoning-summary or activity-summary disclosure.

- **Expected:** An answer offers a collapsible summary of the model's reasoning and/or the work it did (steps, tools), expandable on demand.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3482; apps/web/features/chat/components/messages/MessageBubble.tsx:2664; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that has thinking > "Thought process" row (or "Thought for <time>") > click to expand. (path not confirmed in the code; trust the screen)
- **Needs:** a model that returns reasoning (which models do this depends on the plan)

## S17.05 Tool-activity section.

- **Expected:** Tool calls made for the answer appear in a tool-activity section with each tool's name, status and result.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2557; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that used a tool > "Used tools" section above the answer text ("Used N tools" when there are several). (labels found in the code)
- **Needs:** a prompt that makes the assistant call a tool

## S17.06 Source citations.

- **Expected:** Claims in an answer carry citation markers that link to the sources the answer used.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2899; apps/web/features/chat/components/messages/MessageBubble.tsx:2887; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that used web sources > numbered citation markers in the text > click a marker. (labels found in the code)
- **Needs:** a prompt that triggers a web search

## S17.07 Sources footer.

- **Expected:** A finished answer that used sources ends with a sources footer/list the user can open.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3595; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** A finished answer that used sources > "View N sources" control at the end of the answer. (labels found in the code)
- **Needs:** a prompt that uses web sources

## S17.08 Generated-file cards.

- **Expected:** Files the assistant produced appear as cards on the answer with name/type and open/download.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3171; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that produced a file > file card under the answer > "Download". (labels found in the code)
- **Needs:** a prompt that makes the assistant produce a file

## S17.09 Artifact launch cards.

- **Expected:** An answer that created an artifact shows a card that opens the artifact viewer/panel.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3207; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that created an artifact > "Open artifact: <title>" card under the answer > click it. (labels found in the code)
- **Needs:** a prompt that makes the assistant create an artifact

## S17.10 Image results.

- **Expected:** Images the assistant generated or returned render inline in the answer (viewable/downloadable).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3288; apps/web/features/chat/pages/WebChatPage.tsx:7759; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that generated an image > the image shows inline in the answer > open or download it from the image card. (path not confirmed in the code; trust the screen)
- **Needs:** a prompt that makes the assistant create an image

## S17.12 Video results.

- **Expected:** Videos the assistant generated play inline in the answer with controls and download.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3444; apps/web/features/chat/pages/WebChatPage.tsx:7761; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Composer > switch to video generation (the video mode) > send a prompt > the video plays in the answer > "Download video". (labels found in the code)
- **Needs:** a plan and deployment that allow video generation

## S17.13 Interactive widgets.

- **Expected:** Answers can contain interactive widgets (cards with choices, maps, actions) the user operates in place.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx (text found, layout changed); apps/web/features/chat/components/messages/MessageBubble.tsx (text found, layout changed); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** An answer that shows interactive blocks (cards with choices, tables, buttons) > operate them inside the answer. (path not confirmed in the code; trust the screen)
- **Needs:** a prompt that makes the assistant build interactive answer blocks

## S17.14 Follow-up suggestions.

- **Expected:** After an answer that used web search the product offers relevant follow-up prompts the user can pick.
- **Code:** partial. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:1093
- **Known to be unfinished:** switch-on (deploy step 'follow-ups on'): change FOLLOW_UP_SUGGESTIONS_ENABLED_DEFAULT to true at apps/web/features/chat/components/messages/ChatMessageList.tsx:1223 (a turn that searched the web shows follow-ups without it); generator and settings toggle are built
- **Where to find it:** Settings > General > "Suggest follow-ups after web searches" (switch on). (labels found in the code)
- **Needs:** a Free or paid account

## S17.15 Copy plain text.

- **Expected:** One action copies the whole answer's text to the clipboard.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3751; apps/web/features/chat/components/messages/MessageBubble.tsx:1592 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under any answer > the copy icon (tooltip "Copy"). (labels found in the code)

## S17.17 Read aloud.

- **Expected:** An answer can be read aloud with text-to-speech from a control on the answer.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3046 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:1596 (quoted code not found in the file now); apps/web/lib/hooks/useTTS.ts:141 (quoted code not found in the file now)
- **Where to find it:** Under an answer > "More message actions" (three dots) > "Read message aloud". (labels found in the code)
- **Needs:** none (a speaker is needed to hear it)

## S17.18 Stop read-aloud playback.

- **Expected:** While an answer is being read aloud, the user can stop playback from the same place.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3982; apps/web/features/chat/components/messages/ChatMessageList.tsx:1250
- **Where to find it:** Under an answer > "More message actions" > "Stop reading message" (shown while the answer is being read aloud). (labels found in the code)
- **Needs:** none (a speaker is needed to hear it)

## S17.19 Regenerate answer.

- **Expected:** A completed answer can be regenerated in place, producing a new attempt for the same prompt.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3884; apps/web/features/chat/pages/WebChatPage.tsx:5704; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under a finished answer > the regenerate icon (tooltip "Regenerate"); with several models available it opens a menu with "Try again". (labels found in the code)

## S17.20 Retry failed answer.

- **Expected:** A failed answer shows a Retry control that re-runs the turn and replaces the failure with the new outcome.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:6207; apps/web/lib/hooks/useChatStream.ts:6214; apps/web/lib/hooks/useChatStream.ts:5123
- **Where to find it:** A failed answer > "Retry" button on the notice under it (aria "Retry this response"). (labels found in the code)
- **Needs:** a way to make a turn fail, such as a dropped connection

## S17.21 Continue truncated answer.

- **Expected:** An answer cut off by the output limit offers Continue, which resumes the same answer.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:1944; apps/web/features/chat/components/messages/ChatMessageList.tsx:1356; apps/web/features/chat/pages/WebChatPage.tsx:7742
- **Where to find it:** An answer cut off by the length limit > "Continue generating" button under the answer. (labels found in the code)
- **Needs:** a prompt long enough to reach the output limit

## S17.22 Rewrite with another model.

- **Expected:** From an answer, the user can regenerate it with a different model in one step.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3895; apps/web/features/chat/pages/WebChatPage.tsx:4580 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under a finished answer > regenerate icon ("Regenerate") > "Try again with" > choose a model. (labels found in the code)
- **Needs:** an account with more than one model available

## S17.27 Branch from answer.

- **Expected:** From any answer, the user can branch a new conversation that keeps history up to that point and leaves the original unchanged.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3932; apps/web/features/chat/pages/WebChatPage.tsx:7752; apps/web/features/chat/hooks/use-conversation-branches.ts:69
- **Where to find it:** Under an answer > the branch icon (tooltip "Branch conversation: this chat stays unchanged"); also in "More message actions" on your own messages. (labels found in the code)
- **Needs:** a conversation with several messages

## S17.28 Navigate answer variants.

- **Expected:** When an answer has several attempts, the user can page between them (e.g. '2 of 3').
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:994; apps/web/features/chat/pages/WebChatPage.tsx:7755; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under an answer that has several attempts > the pager "Previous response" / "Next response" with the position text "Response 2 of 3". (labels found in the code)
- **Needs:** an answer with at least two attempts

## S17.29 Positive feedback.

- **Expected:** A thumbs-up on an answer records positive feedback tied to that message.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3777; apps/web/features/chat/components/messages/MessageBubble.tsx:1022 (quoted code not found in the file now); apps/web/features/chat/components/messages/MessageBubble.tsx:976 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under a finished answer > thumbs-up icon (aria "Good response"; tooltip "Good response", or "Remove rating" once rated). (labels found in the code)

## S17.30 Negative feedback.

- **Expected:** A thumbs-down on an answer records negative feedback tied to that message.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:3806; apps/web/features/chat/components/messages/MessageBubble.tsx:1022 (quoted code not found in the file now); apps/web/features/chat/components/messages/MessageBubble.tsx:976 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under a finished answer > thumbs-down icon (aria "Bad response"; tooltip "Bad response", or "Remove rating" once rated). (labels found in the code)

## S17.31 Report answer.

- **Expected:** An answer can be reported (e.g. harmful/incorrect) to the trust-and-safety intake from the answer itself.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4072; apps/web/features/chat/components/messages/MessageBubble.tsx:1174; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Under an answer > "More message actions" (three dots) > "Report this response". (labels found in the code)

## S17.32 Share answer or conversation.

- **Expected:** The user can share an answer or the conversation (link or system share sheet).
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7502; apps/web/features/chat/pages/WebChatPage.tsx:7916; apps/web/features/chat/hooks/use-share-conversation.ts:177 (quoted code not found in the file now)
- **Where to find it:** Open a chat that has messages > top bar "Share" button (its label is "Share conversation") > dialog titled "Share conversation". For one answer: hover the answer > "More message actions" > "Share answer". (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account with a chat that has messages

## S17.36 Actual-model and usage details.

- **Expected:** For each answer the user can see which model actually answered and its usage (tokens/cost/time).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4079; apps/web/features/chat/components/messages/MessageBubble.tsx:4127; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Hover an answer > "More message actions" > the usage block at the bottom of the menu (tokens and time). The model name shows under "Sent at" in the answer header. (labels found in the code)
- **Needs:** a signed-in account and a finished answer

## S17.37 Partial-result state.

- **Expected:** When an answer fails after producing some output, the partial output is kept and visibly marked incomplete, with the reason.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:117; apps/web/features/chat/components/messages/ChatMessageList.tsx:1817; apps/web/features/chat/components/messages/MessageBubble.tsx:2700
- **Where to find it:** no screen of its own. The network-drop step is an untested guess at a trigger; the code shows the reason text but not which failure produces it.
- **Needs:** a signed-in account and a way to drop the connection during an answer

## S17.38 Refusal state.

- **Expected:** When the model/safety layer refuses, the answer shows a distinct refusal state (not a generic error or a normal answer), with a next step.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:1971; apps/web/features/chat/components/messages/ChatMessageList.tsx:1402
- **Where to find it:** Send a prompt the model refuses; the notice "The model declined to finish this response for safety reasons." appears under the last answer, with a "Retry" action. (labels found in the code)
- **Needs:** a signed-in account; a refusal cannot be forced on demand

## S17.39 Interrupted state.

- **Expected:** An answer the user stopped (or that was interrupted) is marked as stopped, keeps what arrived, and offers to try again.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/ChatMessageList.tsx:1957; apps/web/features/chat/components/messages/ChatMessageList.tsx:1207 (quoted code not found in the file now)
- **Where to find it:** Send a message, then press the stop control while the answer is still being written. The notice "Response stopped." appears with a "Try again" button. (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account

## S17.40 Empty-output error state.

- **Expected:** A turn that returns nothing shows an explicit 'no response' error with retry, not an empty bubble.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:120; apps/web/lib/hooks/useChatStream.ts:1713; apps/web/features/chat/components/messages/MessageBubble.tsx:2700
- **Where to find it:** Only when a reply comes back empty: a row starting "Response failed:" with the reason "no response was returned." and a "Retry" action, shown in place of an empty bubble. (labels found in the code)
- **Needs:** a signed-in account; an empty reply cannot be forced on demand
