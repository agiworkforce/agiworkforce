---
id: "PLAN-mobile-045"
type: "test-plan"
title: "Mobile · 45. Image editor"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "45"
---
# Mobile · 45. Image editor

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S45.01 Upload an existing image.

- **Expected:** User uploads an image of their own and it becomes the source image that an edit changes.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts (text found, layout changed); apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:312
- **Where to find it:** Add to chat (+ button at the left of the chat composer) > Photos > pick a photo; the photo then shows as an attachment in the composer, with Create image on in the same sheet (labels found in the code)
- **Needs:** a signed-in AGI Cloud account on a plan that includes image generation, and a photo in the phone library or simulator; the image-generation rows only appear in AGI Cloud mode

## S45.03 Conversational edit instruction.

- **Expected:** User types a natural-language change for an image and the image itself is edited accordingly.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts (text found, layout changed); apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:312
- **Where to find it:** Add to chat (+) > Create image, then type the change in the message box and send, with a photo attached through Photos (labels found in the code)
- **Needs:** a signed-in AGI Cloud account on a plan that includes image generation, and a photo to edit

## S45.22 Reference-based composition.

- **Expected:** User supplies a reference image and the result is composed from it (subject, layout or style carried over).
- **Code:** done. Evidence present: apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:286; apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:318
- **Where to find it:** Add to chat (+) > Create image > Photos (add up to 4 photos; the hint reads Attach up to 4 photos. The first is edited; the rest guide it.), then type a prompt and send (labels found in the code)
- **Needs:** a signed-in AGI Cloud account on a plan that includes image generation, and two photos in the phone library or simulator

## S45.31 Preserve-original action.

- **Expected:** Editing keeps the original image available next to the result instead of overwriting it.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:264; apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:312
- **Where to find it:** no screen of its own. The code attaches the source photo to the request message before generation (runImageGenerationTurn.ts lines 253-267) and returns a new reply; no visible label for this was found, and whether the bubble shows the original next to the result on screen was not checked.
- **Needs:** a signed-in AGI Cloud account on a plan that includes image generation, and a photo to edit
