---
id: "PLAN-web-046"
type: "test-plan"
title: "Web · 46. Video-generation studio"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "46"
---
# Web · 46. Video-generation studio

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S46.01 Text-to-video composer.

- **Expected:** User writes a text prompt in a video mode and gets a generated video clip back.
- **Code:** done. Evidence present: apps/web/app/api/media/video/generate/route.ts:55
- **Where to find it:** Composer > "Add attachments and tools" button (icon only, the plus) > Create video, then type in the box "Describe the video you want" and press send (labels found in the code)
- **Needs:** a plan that includes video (the code offers "Create video" only when video generation is available to the account; which plan is not confirmed)

## S46.05 Video-model picker.

- **Expected:** User picks which video model generates the clip.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6857; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6885; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer in video mode > the button showing the video model name (opens the list of video models) (labels found in the code)
- **Needs:** a plan that includes video with more than one video model in the catalog

## S46.06 Duration selector.

- **Expected:** User chooses the clip duration before generating.
- **Code:** done. Evidence present: packages/contracts/types/src/model-catalog.ts:2405; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1436; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6668; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3874
- **Where to find it:** Composer in video mode > the length pill that shows a number of seconds (for example "8s") > pick a "seconds" entry (labels found in the code)
- **Needs:** a plan that includes video; a model that offers more than one length

## S46.07 Aspect-ratio selector.

- **Expected:** User picks the aspect ratio of the clip.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6561; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer in video mode > the aspect-ratio pill (for example "16:9") > pick an option (labels found in the code)
- **Needs:** a plan that includes video; a model that offers more than one aspect ratio

## S46.08 Resolution selector.

- **Expected:** User picks the output resolution of the clip and gets that resolution.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6614; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer in video mode > the quality pill (shows the quality label for the resolution) > pick an option (labels found in the code)
- **Needs:** a plan that includes video; a model that offers more than one quality

## S46.26 Progress display.

- **Expected:** User sees progress while the video is generated.
- **Code:** done. Evidence present: apps/web/lib/hooks/useMediaGeneration.ts:686
- **Where to find it:** Chat > the video message after sending, in the box "Your video is still being generated" (labels found in the code)
- **Needs:** a plan that includes video; a clip that is still generating

## S46.27 Estimated or actual credit use.

- **Expected:** User sees the estimated or actual credit cost of a video before or after generating.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6705; apps/web/features/chat/components/Composer/VideoCostEstimate.tsx:24
- **Where to find it:** Composer in video mode > the small text "About" followed by a credit amount, next to the length, ratio and quality pills (labels found in the code)
- **Needs:** a plan that includes video; a signed-in account with a credit balance

## S46.28 Cancel request.

- **Expected:** User cancels a video generation in progress and the job stops.
- **Code:** done. Evidence present: apps/web/lib/services/video-job-reconciliation-service.ts:497
- **Where to find it:** Chat > the video placeholder while it generates > "Stop generating" (labels found in the code)
- **Needs:** a plan that includes video; a clip that is still generating when the tester clicks

## S46.29 Retry failed job.

- **Expected:** User retries a failed video job with the same settings.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:3973; apps/web/features/chat/pages/WebChatPage.tsx:4308
- **Where to find it:** Chat > the failed video message > "Try video again" (labels found in the code)
- **Needs:** a video job that has failed and is allowed to be retried (hard to produce on demand)

## S46.30 Completed clip gallery.

- **Expected:** User browses all completed clips together in a gallery.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:95; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1295; apps/web/app/api/library/route.ts:170
- **Where to find it:** Sidebar > Library > Videos tab (labels found in the code)
- **Needs:** at least one finished video in the account

## S46.31 Playback controls.

- **Expected:** User plays, pauses and scrubs a finished clip in the product.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3444; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1295; apps/web/app/api/files/[id]/route.ts:262
- **Where to find it:** Chat > the finished video message, under "Your video is ready." (native player controls); or Library > Videos > open a clip (labels found in the code)
- **Needs:** a finished clip

## S46.32 Download.

- **Expected:** User downloads a finished clip as a file.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3456; apps/web/features/chat/components/messages/MessageBubble.tsx:3444; apps/web/app/api/files/[id]/route.ts:302
- **Where to find it:** Chat > the finished video message > hover over the clip and click "Download video" (icon at the top right of the clip) (labels found in the code)
- **Needs:** a finished clip; a Mac with a browser that saves downloads
