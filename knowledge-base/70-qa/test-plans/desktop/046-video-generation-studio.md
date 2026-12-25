---
id: "PLAN-desktop-046"
type: "test-plan"
title: "Desktop · 46. Video-generation studio"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "46"
---
# Desktop · 46. Video-generation studio

12 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S46.01 Text-to-video composer.

- **Expected:** User writes a text prompt in a video mode and gets a generated video clip back.
- **Code:** done. Evidence present: apps/web/app/api/media/video/generate/route.ts:55
- **Where to find it:** Composer > + menu > Create video, then type a prompt and send (labels found in the code)
- **Needs:** a paid account (Create video is offered only to an entitled tier)

## S46.05 Video-model picker.

- **Expected:** User picks which video model generates the clip.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6857; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6885; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer (video mode on) > Select video model button (labels found in the code)
- **Needs:** a paid account

## S46.06 Duration selector.

- **Expected:** User chooses the clip duration before generating.
- **Code:** done. Evidence present: packages/contracts/types/src/model-catalog.ts:2405; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:1436; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6668; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3874
- **Where to find it:** Composer (video mode on) > Select video length button (labels found in the code)
- **Needs:** a paid account

## S46.07 Aspect-ratio selector.

- **Expected:** User picks the aspect ratio of the clip.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6561; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer (video mode on) > Select video aspect ratio button (labels found in the code)
- **Needs:** a paid account

## S46.08 Resolution selector.

- **Expected:** User picks the output resolution of the clip and gets that resolution.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6614; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3888; apps/web/app/api/media/video/generate/route.ts:873
- **Where to find it:** Composer (video mode on) > Select video quality button (labels found in the code)
- **Needs:** a paid account, a finished clip to check the resolution

## S46.26 Progress display.

- **Expected:** User sees progress while the video is generated.
- **Code:** done. Evidence present: apps/web/lib/hooks/useMediaGeneration.ts:686
- **Where to find it:** Chat, after sending a video prompt > progress placeholder in the reply (labels found in the code)
- **Needs:** a paid account, a video generation in progress

## S46.27 Estimated or actual credit use.

- **Expected:** User sees the estimated or actual credit cost of a video before or after generating.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:6705; apps/web/features/chat/components/Composer/VideoCostEstimate.tsx:24
- **Where to find it:** Composer (video mode on, a video model selected) > estimate note near the video pills (labels found in the code)
- **Needs:** a paid account with credits

## S46.28 Cancel request.

- **Expected:** User cancels a video generation in progress and the job stops.
- **Code:** done. Evidence present: apps/web/lib/services/video-job-reconciliation-service.ts:497
- **Where to find it:** Chat, during a video generation > Stop generating button on the progress placeholder (labels found in the code)
- **Needs:** a paid account, a video generation still in progress

## S46.29 Retry failed job.

- **Expected:** User retries a failed video job with the same settings.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:3973; apps/web/features/chat/pages/WebChatPage.tsx:4308
- **Where to find it:** Chat, a failed video reply > Try video again button (labels found in the code)
- **Needs:** a failed video job marked retryable (hard to produce on demand)

## S46.30 Completed clip gallery.

- **Expected:** User browses all completed clips together in a gallery.
- **Code:** done. Evidence present: packages/ui/unified-chat/src/components/library/LibraryView.tsx:95; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1295; apps/web/app/api/library/route.ts:170
- **Where to find it:** Sidebar > Library > Videos tab (labels found in the code)
- **Needs:** a Free or paid account with at least one finished clip

## S46.31 Playback controls.

- **Expected:** User plays, pauses and scrubs a finished clip in the product.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3444; packages/ui/unified-chat/src/components/library/LibraryView.tsx:1295; apps/web/app/api/files/[id]/route.ts:262
- **Where to find it:** Library > Videos tab > click a clip; or the clip in the chat reply (labels found in the code)
- **Needs:** a finished clip in the account

## S46.32 Download.

- **Expected:** User downloads a finished clip as a file.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3456; apps/web/features/chat/components/messages/MessageBubble.tsx:3444; apps/web/app/api/files/[id]/route.ts:302
- **Where to find it:** Chat, finished video reply > Download video button (top-right of the clip) (labels found in the code)
- **Needs:** a finished clip in a chat
