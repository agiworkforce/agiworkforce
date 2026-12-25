---
id: "PLAN-chrome-019"
type: "test-plan"
title: "Chrome · 19. Streaming and response-presentation states"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "19"
---
# Chrome · 19. Streaming and response-presentation states

27 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S19.01 Request accepted.

- **Expected:** Right after sending, the surface shows that the request was accepted and work has started (before any output).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:6974; apps/extension/src/side_panel.ts:4443 (quoted code not found in the file now)
- **Where to find it:** Open the AGI side panel in Chrome, then in the composer (placeholder "How can I help you today?") type a message and press the send button (labels found in the code)
- **Needs:** a signed-in account

## S19.02 Waiting in queue.

- **Expected:** A request that cannot start yet (queued behind a running turn or a server queue) is shown as waiting/queued.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:8701; apps/extension/src/side_panel.ts:8734; apps/extension/src/side_panel.ts:15317
- **Where to find it:** Open the AGI side panel, send a message, then type and send a second message while the first answer is still streaming (labels found in the code)
- **Needs:** a signed-in account

## S19.03 Preparing context.

- **Expected:** Before the model answers, the surface shows it is preparing (reading context/attachments/memory).
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:6339; apps/extension/src/side_panel.ts:9221
- **Where to find it:** Open the AGI side panel, attach or use the current page as context, then send a message (labels found in the code)
- **Needs:** a signed-in account and a normal web page open

## S19.04 Searching sources.

- **Expected:** While the assistant searches sources, the surface shows a searching state (ideally with the query).
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:597 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:866; apps/extension/src/side_panel.ts:5934
- **Where to find it:** Open the AGI side panel and ask a question that needs browsing history, for example 'What did I read about X yesterday?' (labels found in the code)
- **Needs:** a signed-in account and browsing-history access granted to the extension

## S19.05 Running code.

- **Expected:** While code runs, the surface shows a running-code state for that step.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:822; apps/extension/src/features/side-panel/bubbles.ts:320 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5934
- **Where to find it:** Open the AGI side panel and ask for something that makes the assistant run code, for example 'Use code to add 1234 and 5678' (labels found in the code)
- **Needs:** a signed-in account; code execution must be available on the chosen route

## S19.06 Calling a connected service.

- **Expected:** While a connected service (connector/MCP tool) is called, the surface names the service and shows the call in progress.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:597 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5934
- **Where to find it:** Open the AGI side panel, ask for something that uses a connected service, then open the activity row under the answer ('Working for <time>') and expand the step (labels found in the code)
- **Needs:** a connected service (connector or MCP tool) and a signed-in account

## S19.07 Waiting for approval.

- **Expected:** When a step needs the user's approval, the turn visibly pauses in a waiting-for-approval state with approve/deny controls.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:609 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:954; apps/extension/src/side_panel.ts:4430 (quoted code not found in the file now)
- **Where to find it:** Open the AGI side panel and send a request that needs a tool approval; in the activity row under the answer, expand the step with 'Needs your approval · <time>' (labels found in the code)
- **Needs:** a signed-in account and a tool that needs approval

## S19.08 Waiting for user input.

- **Expected:** When the assistant needs information from the user mid-task, it shows a waiting-for-input state with a way to answer.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/connectorInputForm.ts:309; apps/extension/src/features/side-panel/bubbles.ts:1142; apps/extension/src/side_panel.ts:5717; apps/extension/src/background.ts:5378; apps/extension/src/features/cloud-bridge/managedChatHandler.ts:1315; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:2104
- **Where to find it:** Open the AGI side panel and send a request where the assistant needs information; the activity row under the answer shows 'Needs your input · <time>' and an input form (labels found in the code)
- **Needs:** a signed-in account and a connector that asks for input

## S19.09 Receiving first output.

- **Expected:** The moment the first output arrives, the waiting indicator gives way to the answer.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:2016; apps/extension/src/side_panel.ts:16082
- **Where to find it:** no screen of its own. There is no control for this. The thinking indicator is removed when the first content arrives (side_panel.ts removeThinking).
- **Needs:** a signed-in account

## S19.10 Streaming text.

- **Expected:** Text appears progressively while the model streams.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:6373; apps/extension/src/side_panel.ts:16088
- **Where to find it:** no screen of its own. A rendering behaviour with no control of its own.
- **Needs:** a signed-in account

## S19.11 Streaming structured output.

- **Expected:** Structured output (markdown lists, tables, code blocks) renders correctly while it is still streaming.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:4460 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10828 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. A rendering behaviour with no control of its own. Whether the model produces a table depends on the answer.
- **Needs:** a signed-in account

## S19.14 Saving results.

- **Expected:** After output completes, the surface shows results being saved/synced and when they are saved.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:674; apps/extension/src/side_panel.ts:701
- **Where to find it:** Click 'Recent chats' in the side panel, then look at the badge on each chat row (labels found in the code)
- **Needs:** a signed-in account for the account copy; without it only 'Saved on this device' appears

## S19.15 Completed.

- **Expected:** A finished turn is clearly shown as completed (indicator stops; completion is announced/labelled).
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:612 (quoted code not found in the file now); apps/extension/src/side_panel.ts:9692
- **Where to find it:** Send a request that uses steps (for example a browser or tool step); when it ends, the activity row under the answer reads 'Worked for <time>' (labels found in the code)
- **Needs:** a signed-in account and a request that uses steps

## S19.16 Partially completed.

- **Expected:** A run that finished with some steps failed is shown as partially completed, distinct from success and failure.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:1168; apps/extension/src/features/side-panel/bubbles.ts:847 (quoted code not found in the file now)
- **Where to find it:** Send a request where one step fails but others succeed; the activity row under the answer reads 'Finished with errors · <time>' (labels found in the code)
- **Needs:** a signed-in account and a run where some steps fail

## S19.17 Cancel requested.

- **Expected:** After the user presses stop, the surface shows the stop is in progress until it takes effect.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:7645; apps/extension/src/side_panel.ts:9907; apps/extension/__tests__/side-panel-stop.test.ts:675; apps/extension/__tests__/side-panel-stop.test.ts:792
- **Where to find it:** Send a message, then while the answer is streaming press the send button, which now reads 'Stop generating' (labels found in the code)
- **Needs:** a signed-in account

## S19.18 Cancelled.

- **Expected:** A stopped turn ends in a clear cancelled/stopped state that keeps what arrived.
- **Code:** done. Evidence present: apps/extension/src/background.ts:5467; apps/extension/src/features/cloud-bridge/managedRunControl.ts:470; apps/extension/__tests__/side-panel-stop.test.ts:760; apps/extension/__tests__/managed-chat-cancellation.test.ts:298; apps/web/lib/workflows/cloud-agent-workflow.liveness.test.ts:297
- **Where to find it:** Stop a running answer with 'Stop generating'; the activity row under the answer reads 'Cancelled after <time>' (labels found in the code)
- **Needs:** a signed-in account

## S19.19 Reconnecting.

- **Expected:** When the connection drops mid-turn, the surface shows it is reconnecting and resumes when possible.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:7002; apps/extension/src/side_panel.ts:15887; apps/extension/src/features/side-panel/bubbles.ts:652
- **Where to find it:** Send a message, then lose the connection while it is answering; the bubble shows 'Reconnecting…' (labels found in the code)
- **Needs:** a signed-in account and the ability to drop the connection

## S19.20 Resuming existing work.

- **Expected:** Work that was already running is picked up again (after reconnect/reopen) and shown as resuming rather than restarting.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1707; apps/extension/src/side_panel.ts:7016; apps/extension/src/features/side-panel/bubbles.ts:597 (quoted code not found in the file now)
- **Where to find it:** Close and reopen the AGI side panel while an answer is still running; the bubble shows 'Reconnecting…' and resumes (labels found in the code)
- **Needs:** a signed-in account

## S19.21 Rate-limited.

- **Expected:** A rate-limited turn says so, with when to retry if known.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/chat-state.ts:233 (quoted code not found in the file now); apps/extension/src/side_panel.ts:871
- **Where to find it:** Send a message on a model that is rate limited; the answer bubble shows 'The model is busy right now.' with a 'Try again in <time>.' line when a wait is known (labels found in the code)
- **Needs:** a model with a rate limit at the time of the test

## S19.22 Budget exhausted.

- **Expected:** A turn blocked by an exhausted budget/plan limit says so and points to the fix (upgrade/usage).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10698 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:316
- **Where to find it:** Send a message when the account's usage allowance is used up; the answer bubble shows the limit text with an 'Upgrade' button (also 'Add credits' or 'Manage usage' when offered) (labels found in the code)
- **Needs:** a Free account with its allowance used up, or an account with an exhausted limit

## S19.23 Authentication expired.

- **Expected:** A turn that fails because sign-in expired says so and offers to sign in again.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:15917; apps/extension/src/features/side-panel/bubbles.ts:316
- **Where to find it:** Send a message after your sign-in has expired; the panel shows 'Sign in to use AGI Cloud chat.' with a 'Sign in' button (labels found in the code)
- **Needs:** a signed-in account whose sign-in can be expired

## S19.24 Required device unavailable.

- **Expected:** When a step needs a device that is offline (e.g. the user's desktop or local runtime), the turn shows it is waiting for / cannot reach that device.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:1162; apps/extension/src/features/side-panel/bubbles.ts:1163
- **Where to find it:** Send a request that needs your desktop (or a paired device) while that device is offline; the activity row shows 'Waiting for your desktop · <time>' or 'Waiting for <device> · <time>' (labels found in the code)
- **Needs:** a paired device that can be turned off

## S19.25 Provider unavailable.

- **Expected:** When the model provider is down/unavailable, the turn says so and offers retry or another model.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9771; apps/extension/src/features/side-panel/bubbles.ts:168 (quoted code not found in the file now)
- **Where to find it:** Send a message when the chosen model is unavailable; the answer bubble shows the error with 'Retry' and 'Switch model' buttons (labels found in the code)
- **Needs:** a model that is unavailable at the time of the test

## S19.26 Failed with recoverable input.

- **Expected:** A turn that fails because of the user's input (too long, bad attachment) explains what to change so the user can fix and resend.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/upstream-error-copy.ts:340; apps/web/app/api/llm/v1/chat/completions/lib/upstream-error-copy.ts:390; apps/web/app/api/llm/v1/chat/completions/lib/upstream-error-copy.ts:433; apps/extension/src/features/cloud-bridge/freeTrialClient.ts:669; apps/extension/src/features/side-panel/bubbles.ts:317; apps/extension/src/side_panel.ts:9771
- **Where to find it:** Send a message with an attachment too large for the model, or a very long chat; the answer bubble explains what to change (labels found in the code)
- **Needs:** a file too large for the model, or a very long conversation

## S19.27 Failed after useful partial output.

- **Expected:** A turn that fails after producing useful output keeps that output and marks the failure.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/chat-state.ts:575; apps/extension/src/features/side-panel/bubbles.ts:316; apps/extension/src/side_panel.ts:5934
- **Where to find it:** Send a message, let some answer text arrive, then make the answer fail; the partial text stays with the error and a 'Retry' button below it (labels found in the code)
- **Needs:** a signed-in account and a way to fail mid-answer

## S19.28 Session restored after app restart.

- **Expected:** After the app restarts, the conversation and each turn's final state (done/failed/stopped) come back as they were.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1707; apps/extension/src/side_panel.ts:6730 (quoted code not found in the file now)
- **Where to find it:** Recent chats (clock button in the side panel header) > click the chat's row (labels found in the code)
- **Needs:** an account (signed in) and a Chrome restart

## S19.29 Background work continuing after UI closure.

- **Expected:** Work keeps running after the UI is closed and its result is there (or resumes) when the user returns.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:1707; apps/extension/src/side_panel.ts:7016; apps/extension/src/features/side-panel/bubbles.ts:597 (quoted code not found in the file now)
- **Where to find it:** More (the three-dot button in the side panel header) > Tasks (labels found in the code)
- **Needs:** an account (signed in) and a task that runs for a while, such as a Cloud agent run
