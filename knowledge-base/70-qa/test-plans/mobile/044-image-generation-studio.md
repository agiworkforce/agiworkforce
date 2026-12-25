---
id: "PLAN-mobile-044"
type: "test-plan"
title: "Mobile · 44. Image-generation studio"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "44"
---
# Mobile · 44. Image-generation studio

18 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S44.01 Text-to-image composer.

- **Expected:** User enters an image mode, types a prompt, and gets a generated image back in the conversation.
- **Code:** done. Evidence moved: apps/web/app/api/media/image/generate/route.ts:177 (quoted code not found in the file now)
- **Where to find it:** Chat > Add to chat (+) > Create image, then type a prompt and send. Or Drawer > Images > Describe an image, then Create image. (path not confirmed in the code; trust the screen)
- **Needs:** A signed-in Cloud account with image access (a paid plan or free daily image quota)

## S44.02 Image-model picker.

- **Expected:** User picks which image model generates the image, from models the deployment can run.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:966; apps/mobile/src/features/chat/actions/mediaMode.ts:46; apps/mobile/src/features/image/services/imagegen.ts:49 (quoted code not found in the file now)
- **Where to find it:** Chat > Add to chat (+) > Create image > Image model (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with image access and at least two image models offered

## S44.04 Reference-image slots.

- **Expected:** User attaches one or more reference images in dedicated slots that guide the generation.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:288; apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:318
- **Where to find it:** Drawer > Images > Attach photos (paperclip). Or Chat > Add to chat (+) > Create image > Photos. (path not confirmed in the code; trust the screen)
- **Needs:** A photo to upload; a model that accepts reference photos (the chat sheet shows a note when it does not)

## S44.07 Aspect-ratio selector.

- **Expected:** User picks the aspect ratio of the generated image from ratios the model supports.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1003; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:276
- **Where to find it:** Chat > Add to chat (+) > Create image > Aspect ratio (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with image access; a model that offers more than one ratio (the section is hidden otherwise)

## S44.11 Background transparency option.

- **Expected:** User asks for a transparent background on the generated image.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1036; apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:310
- **Where to find it:** Chat > Add to chat (+) > Create image > Transparent background (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with image access and an editing-capable image model

## S44.18 Cancel generation.

- **Expected:** User stops an image generation in progress and the job is cancelled (not billed further).
- **Code:** done. Evidence moved: apps/mobile/stores/chat/chatMessageStore.ts:1131 (quoted code not found in the file now); apps/mobile/src/features/image/services/imagegen.ts:94 (quoted code not found in the file now)
- **Where to find it:** Chat > send an image prompt > tap Stop generating on the image card (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with image access; a fast enough moment to tap before the image finishes

## S44.19 Retry generation.

- **Expected:** After a failed or stopped generation, user retries it in place with the same prompt.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:2528; apps/mobile/src/features/chat/components/MessageBubble.tsx:328 (quoted code not found in the file now)
- **Where to find it:** Chat > failed image card > Retry (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with image access and a way to produce a failed generation

## S44.21 Image grid.

- **Expected:** Generated images are browsable together in a grid.
- **Code:** done. Evidence present: apps/mobile/src/features/library/index.tsx:947; apps/mobile/src/features/library/index.tsx:337
- **Where to find it:** Drawer > Library > Images (some labels not found in the code; trust the screen)
- **Needs:** At least one image created earlier on the account

## S44.22 Full-screen image viewer.

- **Expected:** User opens a generated image in a full-screen viewer.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:881 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ImageFullScreen.tsx:56 (quoted code not found in the file now)
- **Where to find it:** Chat > tap a generated image. Or Drawer > Library > Images > tap a tile. (path not confirmed in the code; trust the screen)
- **Needs:** A generated image

## S44.23 Prompt and settings inspection.

- **Expected:** User can see the prompt and generation settings (model, ratio, size, quality) used for an image.
- **Code:** done. Evidence moved: apps/mobile/src/features/image/imageSettingsCaption.ts:7; apps/mobile/src/features/chat/components/ImageFullScreen.tsx:43 (quoted code not found in the file now)
- **Where to find it:** Chat > tap a generated image > read the text under the picture (path not confirmed in the code; trust the screen)
- **Needs:** A generated image made with a prompt

## S44.25 Reuse settings.

- **Expected:** User regenerates with the same settings (model, ratio) as an earlier image.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:545; apps/mobile/src/features/library/index.tsx:388 (quoted code not found in the file now)
- **Where to find it:** Drawer > Library > Images > long-press an image > Remix (path not confirmed in the code; trust the screen)
- **Needs:** A Cloud account with a previously generated image

## S44.27 Save to Library.

- **Expected:** Generated images are saved to the user's Library and reappear there later.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:337; apps/mobile/src/features/chat/components/MessageBubble.tsx:2640; apps/mobile/src/features/image/services/imagegen.ts:49 (quoted code not found in the file now); apps/web/app/api/media/image/lib/image-job-executor.ts:493
- **Where to find it:** Chat (temporary chat) > long-press a generated image > Save to Library (some labels not found in the code; trust the screen)
- **Needs:** A Cloud account with image access; a temporary chat for the Save to Library option

## S44.29 Download full-quality image.

- **Expected:** User downloads the generated image at full quality.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ImageFullScreen.tsx:199 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:643
- **Where to find it:** Chat > tap a generated image > Save image to Photos (path not confirmed in the code; trust the screen)
- **Needs:** A phone or simulator with Photos access allowed

## S44.30 Copy image.

- **Expected:** User copies the image itself to the clipboard.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ImageFullScreen.tsx:212 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:729
- **Where to find it:** Chat > tap a generated image > Copy image (path not confirmed in the code; trust the screen)
- **Needs:** A phone with a text field in another app

## S44.31 Share image.

- **Expected:** User shares a generated image with someone else (link or file to another app).
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/ImageFullScreen.tsx:175 (quoted code not found in the file now); apps/mobile/services/fileCreation.ts:671
- **Where to find it:** Chat > tap a generated image > Share image (path not confirmed in the code; trust the screen)
- **Needs:** A phone with at least one other app that accepts images

## S44.33 Edit image.

- **Expected:** User edits a generated or uploaded image by describing the change, and the source pixels are edited.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:705; apps/mobile/src/features/chat/actions/resolveMobileImageGenerationRequest.ts:235 (quoted code not found in the file now); apps/mobile/src/features/chat/actions/runImageGenerationTurn.ts:312
- **Where to find it:** Chat > tap a generated image > Change this image (path not confirmed in the code; trust the screen)
- **Needs:** A generated image from an image model that can edit; the button is hidden for models that cannot

## S44.35 Report generated output.

- **Expected:** User reports a generated image as harmful or wrong to trust and safety.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1126 (quoted code not found in the file now); apps/mobile/stores/chat/chatMessageStore.ts:1274
- **Where to find it:** Chat > tap a generated image > Report this image (path not confirmed in the code; trust the screen)
- **Needs:** A generated image; a test image only, since a report is sent to trust and safety

## S44.36 Content/provenance labeling.

- **Expected:** Generated images are labelled as AI-generated (visibly and in machine-readable provenance).
- **Code:** done. Evidence moved: apps/mobile/stores/chat/chatMessageStore.ts:1274; apps/web/app/api/files/[id]/route.ts:250; apps/mobile/src/features/image/services/imagegen.ts:49 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. No visible AI-generated label was found in apps/mobile (searched AI-generated, AI generated, provenance). The legal screen EU AI Act Article 50 describes a C2PA-style claim; the file route sets the claim headers (apps/web/app/api/files/[id]/route.ts).
