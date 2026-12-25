---
id: "PLAN-chrome-016"
type: "test-plan"
title: "Chrome · 16. User-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "16"
---
# Chrome · 16. User-message components

8 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S16.01 User identity/avatar.

- **Expected:** The author of each turn is distinguishable visually (avatar, name, alignment/bubble style or terminal marker) AND announced to assistive tech (R-n).
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:384; apps/extension/src/features/side-panel/bubbles.ts:388
- **Where to find it:** AGI Extension side panel > type in the box that shows "How can I help you today?" > Send (labels found in the code)

## S16.02 Message text.

- **Expected:** The text the user sent is shown in their message in the transcript.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:791; apps/extension/src/side_panel.ts:5804; apps/extension/manifest.json:84; apps/extension/src/side_panel.ts:5934
- **Where to find it:** AGI Extension side panel > type in the box that shows "How can I help you today?" > Send (labels found in the code)

## S16.03 Attachment group.

- **Expected:** Files and images sent with a user turn are listed on that message (thumbnail or named chip) after sending.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:8681; apps/extension/src/side_panel.ts:5805; apps/extension/src/features/side-panel/bubbles.ts:405; apps/extension/src/features/side-panel/bubbles.ts:421; apps/extension/src/features/background/conversation-history.ts:437; apps/extension/src/features/background/conversation-history.ts:544
- **Where to find it:** AGI Extension side panel > Add attachment (+ button) > Upload from device (labels found in the code)
- **Needs:** a file to upload (PNG, JPEG, WebP or GIF image, PDF, or text or Markdown file)

## S16.04 Source and context chips.

- **Expected:** A sent user message shows chips for the non-file context it carried (quoted text, connector/MCP resources, page, editor selection, @mentions).
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5816 (quoted code not found in the file now); apps/extension/src/features/side-panel/bubbles.ts:437; apps/extension/src/features/background/conversation-history.ts:558
- **Where to find it:** AGI Extension side panel > Add attachment (+ button) > Add the browser page (labels found in the code)
- **Needs:** a normal website tab (not a Chrome internal page)

## S16.05 Timestamp.

- **Expected:** Each user message exposes when it was sent (inline or on demand).
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:250 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5801; apps/extension/manifest.json:84; apps/extension/src/side_panel.ts:5934
- **Where to find it:** AGI Extension side panel > send any message > look under the sent message (path not confirmed in the code; trust the screen)

## S16.09 Resend action.

- **Expected:** A sent user message can be re-sent unchanged from the message itself to get a fresh reply.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:634; apps/extension/src/features/side-panel/bubbles.ts:641; apps/extension/src/side_panel.ts:9577; apps/extension/src/side_panel.ts:9588
- **Where to find it:** AGI Extension side panel > hover your sent message > Send again (labels found in the code)
- **Needs:** a signed-in account with the reply finished

## S16.15 Delivery-failed state.

- **Expected:** When a user message fails to deliver, the transcript shows a clear failed state for that turn.
- **Code:** done. Evidence moved: apps/extension/src/features/side-panel/bubbles.ts:316; apps/extension/src/side_panel.ts:5046 (quoted code not found in the file now); apps/extension/manifest.json:84; apps/extension/src/side_panel.ts:5934
- **Where to find it:** AGI Extension side panel > a message that fails to send > red error box under the reply (labels found in the code)
- **Needs:** a way to make a send fail (not traced)

## S16.16 Retry-send action.

- **Expected:** A failed send offers Retry that re-sends the same turn (text and attachments) and replaces the failure with the new outcome.
- **Code:** done. Evidence present: apps/extension/src/side_panel.ts:9606; apps/extension/src/side_panel.ts:9530; apps/extension/src/side_panel.ts:9498; apps/extension/src/side_panel.ts:1289; apps/extension/src/side_panel.ts:9502
- **Where to find it:** AGI Extension side panel > a failed reply > Retry (labels found in the code)
- **Needs:** a failed send with an attachment or text to resend
