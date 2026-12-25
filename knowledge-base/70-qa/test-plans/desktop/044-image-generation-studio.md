---
id: "PLAN-desktop-044"
type: "test-plan"
title: "Desktop · 44. Image-generation studio"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "44"
---
# Desktop · 44. Image-generation studio

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S44.01 Text-to-image composer.

- **Expected:** User enters an image mode, types a prompt, and gets a generated image back in the conversation.
- **Code:** done. Evidence moved: apps/web/app/api/media/image/generate/route.ts:177 (quoted code not found in the file now)
- **Where to find it:** Composer plus menu > Create image, then type a prompt and send (labels found in the code)
- **Needs:** a paid account (plan not verified in code)

## S44.02 Image-model picker.

- **Expected:** User picks which image model generates the image, from models the deployment can run.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6763; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1331; apps/web/app/api/media/image/generate/route.ts:422 (quoted code not found in the file now)
- **Where to find it:** Create image (image mode) > Select image model button (labels found in the code)
- **Needs:** a paid account with more than one image model enabled

## S44.03 Style presets.

- **Expected:** User picks a style preset (photo, illustration, etc.) that changes the generated look.
- **Code:** done. Evidence present: apps/web/features/chat/lib/imageGenerationOptions.ts:95; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6332; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6344
- **Where to find it:** Create image (image mode) > Style button > pick a preset (labels found in the code)
- **Needs:** none beyond image mode access

## S44.04 Reference-image slots.

- **Expected:** User attaches one or more reference images in dedicated slots that guide the generation.
- **Code:** done. Evidence moved: packages/contracts/cloud-contracts/src/managed-media.ts:86; packages/contracts/cloud-contracts/src/managed-media.ts:104; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3777; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4943 (quoted code not found in the file now); apps/web/app/api/media/image/lib/image-generation-provider.ts:486
- **Where to find it:** Create image (image mode) > attach a picture with the attach control, then What to do with the attached image (labels found in the code)
- **Needs:** one to several image files to upload

## S44.07 Aspect-ratio selector.

- **Expected:** User picks the aspect ratio of the generated image from ratios the model supports.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6283; apps/web/features/chat/lib/imageGenerationOptions.ts:164; apps/web/app/api/media/image/generate/route.ts:500 (quoted code not found in the file now)
- **Where to find it:** Create image (image mode) > Select aspect ratio button (labels found in the code)
- **Needs:** none beyond image mode access

## S44.11 Background transparency option.

- **Expected:** User asks for a transparent background on the generated image.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6439; apps/web/app/api/media/image/lib/image-generation-provider.ts:544; apps/web/app/api/media/image/lib/image-job-executor.ts:301
- **Where to find it:** Create image (image mode) > the button titled Return the image on a transparent background (labels found in the code)
- **Needs:** a paid account and a model that supports editing

## S44.18 Cancel generation.

- **Expected:** User stops an image generation in progress and the job is cancelled (not billed further).
- **Code:** done. Evidence moved: apps/web/features/chat/pages/WebChatPage.tsx:7678; apps/web/features/chat/pages/WebChatPage.tsx:4337; apps/web/lib/hooks/useMediaGeneration.ts:175; apps/web/lib/hooks/useMediaGeneration.ts:158 (quoted code not found in the file now); apps/web/app/api/media/image/cancel/route.ts:74
- **Where to find it:** Composer send button (turns into stop) while an image generation runs (labels found in the code)
- **Needs:** a paid account, and time to click before the image finishes

## S44.19 Retry generation.

- **Expected:** After a failed or stopped generation, user retries it in place with the same prompt.
- **Code:** done. Evidence present: apps/web/features/chat/components/ImageGenerationCard.tsx:1277; apps/web/features/chat/pages/WebChatPage.tsx:3402
- **Where to find it:** A stopped or failed image card > Try again (labels found in the code)
- **Needs:** a way to cause a failure or stop

## S44.20 Variation generation.

- **Expected:** User asks for variations of a generated image.
- **Code:** done. Evidence present: apps/web/features/chat/components/ImageGenerationCard.tsx:549; apps/web/features/chat/components/ImageGenerationCard.tsx:555; packages/contracts/cloud-contracts/src/managed-media.ts:54
- **Where to find it:** A generated image card > Variation button under the image (labels found in the code)
- **Needs:** a paid account and a generated image

## S44.21 Image grid.

- **Expected:** Generated images are browsable together in a grid.
- **Code:** done. Evidence present: apps/web/app/chat/library/page.tsx:4; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1471; apps/web/app/api/library/route.ts:170
- **Where to find it:** Library (/chat/library) > Images tab (labels found in the code)
- **Needs:** a few generated images in the account

## S44.22 Full-screen image viewer.

- **Expected:** User opens a generated image in a full-screen viewer.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:1202; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1243
- **Where to find it:** Library > Images > click a picture to open the file viewer (labels found in the code)
- **Needs:** a generated image in the Library

## S44.23 Prompt and settings inspection.

- **Expected:** User can see the prompt and generation settings (model, ratio, size, quality) used for an image.
- **Code:** done. Evidence present: apps/web/features/chat/components/ImageGenerationCard.tsx:1160
- **Where to find it:** A generated image card in chat > the caption under the image Generated with (labels found in the code)
- **Needs:** a generated image

## S44.24 Reuse prompt.

- **Expected:** User reuses the prompt of an earlier image in one action.
- **Code:** done. Evidence moved: packages/ui/unified-chat/src/components/library/LibraryView.tsx:293; apps/web/features/library/lib/library-chat-handoff.ts:33 (quoted code not found in the file now)
- **Where to find it:** Library > Images > item menu > Remix (labels found in the code)
- **Needs:** a saved generated image in the Library

## S44.25 Reuse settings.

- **Expected:** User regenerates with the same settings (model, ratio) as an earlier image.
- **Code:** done. Evidence moved: apps/web/features/library/lib/library-chat-handoff.ts:60 (quoted code not found in the file now); apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1457; apps/web/shared/stores/web-chat-store.ts:99
- **Where to find it:** Library > Images > item menu > Remix (settings carry over) (labels found in the code)
- **Needs:** a saved image made with a non-default model or ratio

## S44.27 Save to Library.

- **Expected:** Generated images are saved to the user's Library and reappear there later.
- **Code:** done. Evidence present: apps/web/app/chat/library/page.tsx:4; apps/web/features/chat/pages/WebChatPage.tsx:3166; apps/web/app/api/media/image/lib/image-job-executor.ts:493
- **Where to find it:** A generated image card > More actions > Save to Library (labels found in the code)
- **Needs:** a generated image

## S44.28 Add to Project.

- **Expected:** User adds a generated image to a Project.
- **Code:** done. Evidence moved: apps/web/app/api/projects/[id]/knowledge-files/route.ts:380 (quoted code not found in the file now); apps/web/app/api/projects/[id]/knowledge-files/route.ts:381 (quoted code not found in the file now)
- **Where to find it:** Library > Images > item menu > Add to project (labels found in the code)
- **Needs:** a Project and a generated image in the Library

## S44.29 Download full-quality image.

- **Expected:** User downloads the generated image at full quality.
- **Code:** done. Evidence present: apps/web/features/chat/components/ImageGenerationCard.tsx:1094; apps/web/features/chat/components/ImageGenerationCard.tsx:108
- **Where to find it:** A generated image card > More actions > Download (labels found in the code)
- **Needs:** a generated image

## S44.30 Copy image.

- **Expected:** User copies the image itself to the clipboard.
- **Code:** done. Evidence present: apps/web/features/chat/components/ImageGenerationCard.tsx:146; apps/web/features/chat/components/ImageGenerationCard.tsx:938
- **Where to find it:** A generated image card > Copy image (labels found in the code)
- **Needs:** a generated image

## S44.33 Edit image.

- **Expected:** User edits a generated or uploaded image by describing the change, and the source pixels are edited.
- **Code:** done. Evidence moved: apps/web/features/chat/components/ImageGenerationCard.tsx:861; apps/web/features/chat/components/ImageGenerationCard.tsx:457 (quoted code not found in the file now); apps/web/app/api/media/image/lib/image-generation-provider.ts:484
- **Where to find it:** A generated image card > New version (labels found in the code)
- **Needs:** a generated image, or a picture you upload in image mode

## S44.35 Report generated output.

- **Expected:** User reports a generated image as harmful or wrong to trust and safety.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4072; apps/web/features/chat/components/messages/MessageBubble.tsx:1174
- **Where to find it:** A generated image reply > message menu > Report this response (labels found in the code)
- **Needs:** a generated image reply in a conversation

## S44.36 Content/provenance labeling.

- **Expected:** Generated images are labelled as AI-generated (visibly and in machine-readable provenance).
- **Code:** done. Evidence moved: apps/web/features/chat/components/ImageGenerationCard.tsx:968 (quoted code not found in the file now); apps/web/app/api/files/[id]/route.ts:250
- **Where to find it:** A generated image card > caption Generated with (labels found in the code)
- **Needs:** a generated image; a file inspection tool for the metadata check
