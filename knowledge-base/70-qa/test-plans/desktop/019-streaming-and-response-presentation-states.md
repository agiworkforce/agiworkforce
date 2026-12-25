---
id: "PLAN-desktop-019"
type: "test-plan"
title: "Desktop · 19. Streaming and response-presentation states"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "19"
---
# Desktop · 19. Streaming and response-presentation states

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S19.01 Request accepted.

- **Expected:** Right after sending, the surface shows that the request was accepted and work has started (before any output).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/TypingIndicator.tsx:17; apps/web/features/chat/components/messages/ChatMessageList.tsx:1350; apps/web/features/chat/components/messages/ChatMessageList.tsx:2090
- **Where to find it:** Chat > type a message > click the Send message button (up-arrow) > look at the reply area (labels found in the code)

## S19.02 Waiting in queue.

- **Expected:** A request that cannot start yet (queued behind a running turn or a server queue) is shown as waiting/queued.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/SendButton.tsx:114; apps/web/features/chat/components/Composer/SendButton.tsx:25
- **Where to find it:** Chat > while a reply is still running, type a message > click the Add message to queue button (clock icon) > look at the composer (some labels not found in the code; trust the screen)
- **Needs:** a message that produces a long reply

## S19.03 Preparing context.

- **Expected:** Before the model answers, the surface shows it is preparing (reading context/attachments/memory).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/TypingIndicator.tsx:17; apps/web/features/chat/components/messages/ChatMessageList.tsx:1350
- **Where to find it:** Chat > type a message > click the Send message button > look under your message (labels found in the code)
- **Needs:** a file to upload (optional)

## S19.04 Searching sources.

- **Expected:** While the assistant searches sources, the surface shows a searching state (ideally with the query).
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:143; packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:210; apps/web/lib/hooks/useChatStream.ts:2204
- **Where to find it:** Chat > ask a question that needs current web sources > look at the Agent activity section under the reply > Searching the web (labels found in the code)
- **Needs:** a Free or paid account with web search available

## S19.05 Running code.

- **Expected:** While code runs, the surface shows a running-code state for that step.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/CodeExecutionBlock.tsx:76; apps/web/features/chat/components/messages/MessageBubble.tsx:2799; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Chat > ask for a calculation or chart that needs Python > look under the reply for Running Python… (labels found in the code)

## S19.06 Calling a connected service.

- **Expected:** While a connected service (connector/MCP tool) is called, the surface names the service and shows the call in progress.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:392 (quoted code not found in the file now); apps/web/features/chat/components/messages/MessageBubble.tsx:2664; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** not found in the code. I searched AgentActivityTimeline.tsx and connector-step-sentence.ts for a visible in-progress word for a connector call and found no fixed label, only the connector name from the summary; no screen text was confirmed.
- **Needs:** a connected service (connector)

## S19.07 Waiting for approval.

- **Expected:** When a step needs the user's approval, the turn visibly pauses in a waiting-for-approval state with approve/deny controls.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:341; apps/web/features/chat/components/messages/ChatMessageList.tsx:1152; apps/web/features/chat/components/messages/ChatMessageList.tsx:1744
- **Where to find it:** Chat > send a request that needs a tool approval > look at the Agent activity section under the reply > Needs approval (labels found in the code)
- **Needs:** a request that needs tool approval

## S19.08 Waiting for user input.

- **Expected:** When the assistant needs information from the user mid-task, it shows a waiting-for-input state with a way to answer.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/InteractiveCardBlock.tsx:110; apps/web/features/chat/components/messages/MessageBubble.tsx (text found, layout changed)
- **Where to find it:** Chat > ask a question the assistant needs answered mid-task > look for the Waiting for your input line and the answer card (labels found in the code)
- **Needs:** a request that makes the assistant ask a question

## S19.09 Receiving first output.

- **Expected:** The moment the first output arrives, the waiting indicator gives way to the answer.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:2362; apps/web/features/chat/components/messages/ChatMessageList.tsx:1350
- **Where to find it:** no screen of its own.

## S19.10 Streaming text.

- **Expected:** Text appears progressively while the model streams.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2884; apps/web/lib/hooks/useChatStream.ts:2573 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** no screen of its own.

## S19.11 Streaming structured output.

- **Expected:** Structured output (markdown lists, tables, code blocks) renders correctly while it is still streaming.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2884; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/lib/hooks/useChatStream.ts:2573 (quoted code not found in the file now)
- **Where to find it:** no screen of its own.

## S19.12 Building an artifact.

- **Expected:** While an artifact/file is being produced, the surface shows it is being built.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2136 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/messages/MessageBubble.tsx:2979
- **Where to find it:** Chat > ask for a document or code file > look for the Creating line above the file card (labels found in the code)

## S19.13 Generating media.

- **Expected:** While an image/video is generated, the surface shows generation progress.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3290; apps/web/features/chat/pages/WebChatPage.tsx:7760; apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** Chat > ask for an image (image generation) > look for the Generating image card (labels found in the code)
- **Needs:** a plan that includes image generation

## S19.15 Completed.

- **Expected:** A finished turn is clearly shown as completed (indicator stops; completion is announced/labelled).
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/ChatMessageList.tsx:1052 (quoted code not found in the file now); packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:353; apps/web/features/chat/components/messages/ChatMessageList.tsx:1750
- **Where to find it:** Chat > send a message > wait until the reply stops > look at the Agent activity line under the reply (some labels not found in the code; trust the screen)

## S19.16 Partially completed.

- **Expected:** A run that finished with some steps failed is shown as partially completed, distinct from success and failure.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:335 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:1164; apps/web/features/chat/components/messages/MessageBubble.tsx:2664
- **Where to find it:** not found in the code. The wording Finished with errors is in AgentActivityTimeline.tsx and ChatMessageList.tsx, but I did not find a reliable way for a tester to trigger a partly failed run.
- **Needs:** a run where some steps fail

## S19.17 Cancel requested.

- **Expected:** After the user presses stop, the surface shows the stop is in progress until it takes effect.
- **Code:** done. Evidence present: apps/web/features/chat/lib/cancel-cloud-run.ts:7; apps/web/lib/hooks/useChatStream.ts:5417; apps/web/lib/hooks/useChatStream.ts:5406; apps/web/features/chat/components/messages/StreamPhaseNotice.tsx:14
- **Where to find it:** Chat > send a message > click the Stop the current response button (square icon) while the reply runs > look under the reply (some labels not found in the code; trust the screen)
- **Needs:** a message that gives a long answer

## S19.18 Cancelled.

- **Expected:** A stopped turn ends in a clear cancelled/stopped state that keeps what arrived.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/ChatMessageList.tsx:1957; apps/web/features/chat/components/messages/ChatMessageList.tsx:1207 (quoted code not found in the file now)
- **Where to find it:** Chat > send a message > click the Stop the current response button while the reply runs > look under the reply for Response stopped. (some labels not found in the code; trust the screen)
- **Needs:** a message that gives a long answer

## S19.19 Reconnecting.

- **Expected:** When the connection drops mid-turn, the surface shows it is reconnecting and resumes when possible.
- **Code:** done. Evidence present: apps/web/features/chat/stores/stream-phase-store.ts:3; apps/web/lib/hooks/useChatStream.ts:3043; apps/web/features/chat/components/messages/StreamPhaseNotice.tsx:15; apps/web/features/chat/components/messages/MessageBubble.tsx:3620
- **Where to find it:** Chat > send a message > turn off the internet connection during the reply > look under the reply for Reconnecting… (labels found in the code)
- **Needs:** a way to cut the network, such as Wi-Fi off

## S19.20 Resuming existing work.

- **Expected:** Work that was already running is picked up again (after reconnect/reopen) and shown as resuming rather than restarting.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:3118; apps/web/lib/hooks/useChatStream.ts:3041; apps/web/features/chat/components/messages/MessageBubble.tsx:2664
- **Where to find it:** Chat > a video still being generated > click Resume checking (labels found in the code)
- **Needs:** a plan that includes video generation

## S19.21 Rate-limited.

- **Expected:** A rate-limited turn says so, with when to retry if known.
- **Code:** done. Evidence present: apps/web/features/chat/lib/turn-error-notice.ts:118; apps/web/features/chat/lib/turn-error-notice.ts:84
- **Where to find it:** Chat > send a message while the provider is rate-limited > read the error text under the reply (labels found in the code)
- **Needs:** a condition that causes a rate limit

## S19.22 Budget exhausted.

- **Expected:** A turn blocked by an exhausted budget/plan limit says so and points to the fix (upgrade/usage).
- **Code:** done. Evidence present: apps/web/features/chat/lib/turn-error-notice.ts:145; apps/web/features/chat/lib/turn-error-notice.ts:110
- **Where to find it:** Chat > send a message after the usage limit is reached > read the error text under the reply (labels found in the code)
- **Needs:** a Free account that has reached its limit

## S19.23 Authentication expired.

- **Expected:** A turn that fails because sign-in expired says so and offers to sign in again.
- **Code:** done. Evidence present: apps/web/features/chat/lib/turn-error-notice.ts:143; apps/web/features/chat/lib/turn-error-notice.ts:109
- **Where to find it:** Chat > send a message after the sign-in has expired > read the error text under the reply (labels found in the code)
- **Needs:** an account whose sign-in has expired

## S19.24 Required device unavailable.

- **Expected:** When a step needs a device that is offline (e.g. the user's desktop or local runtime), the turn shows it is waiting for / cannot reach that device.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/AgentActivityTimeline.tsx:379; apps/web/features/chat/components/messages/MessageBubble.tsx:2664
- **Where to find it:** Chat > ask for a step that uses your desktop > read the Agent activity line under the reply (labels found in the code)
- **Needs:** the desktop app closed or offline

## S19.25 Provider unavailable.

- **Expected:** When the model provider is down/unavailable, the turn says so and offers retry or another model.
- **Code:** done. Evidence present: apps/web/features/chat/lib/turn-error-notice.ts:120; apps/web/features/chat/lib/turn-error-notice.ts:88
- **Where to find it:** Chat > send a message while the model provider is down > read the error text under the reply, then use Retry (labels found in the code)
- **Needs:** a provider outage (hard to trigger on demand)

## S19.26 Failed with recoverable input.

- **Expected:** A turn that fails because of the user's input (too long, bad attachment) explains what to change so the user can fix and resend.
- **Code:** done. Evidence present: apps/web/features/chat/lib/turn-error-notice.ts:126; apps/web/features/chat/lib/turn-error-notice.ts:97
- **Where to find it:** Chat > attach a file the model cannot read, or send a very long message > read the error text under the reply (labels found in the code)
- **Needs:** a file to upload that the model cannot read, or a very long message

## S19.27 Failed after useful partial output.

- **Expected:** A turn that fails after producing useful output keeps that output and marks the failure.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/ChatMessageList.tsx:117; apps/web/features/chat/components/messages/ChatMessageList.tsx:1817
- **Where to find it:** Chat screen > send a long message > if the reply stops part way, read the notice under the reply > click "Retry" (some labels not found in the code; trust the screen)
- **Needs:** a Free or paid account and a way to make the reply fail after it starts (for example a dropped network connection)

## S19.28 Session restored after app restart.

- **Expected:** After the app restarts, the conversation and each turn's final state (done/failed/stopped) come back as they were.
- **Code:** done. Evidence present: packages/ui/ui/src/sidebar/SessionItem.tsx:266; apps/web/app/api/chat/conversations/[id]/messages/lib/persist-message.ts:200
- **Where to find it:** Sidebar > Recents > click the conversation (after the app is closed and opened again) (labels found in the code)
- **Needs:** a signed-in account with at least one finished conversation and one stopped turn

## S19.29 Background work continuing after UI closure.

- **Expected:** Work keeps running after the UI is closed and its result is there (or resumes) when the user returns.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/route.ts:642; apps/web/lib/hooks/useChatStream.ts:3118; apps/web/features/chat/components/messages/MessageBubble.tsx:2664
- **Where to find it:** Chat screen > send a long task > close the browser tab or window > open the app again > Recents > click the conversation (labels found in the code)
- **Needs:** a signed-in account and a task long enough to still be running when the window is closed
