---
id: "PLAN-mobile-046"
type: "test-plan"
title: "Mobile · 46. Video-generation studio"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "46"
---
# Mobile · 46. Video-generation studio

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S46.01 Text-to-video composer.

- **Expected:** User writes a text prompt in a video mode and gets a generated video clip back.
- **Code:** done. Evidence present: apps/web/app/api/media/video/generate/route.ts:55
- **Where to find it:** Chat screen > Add to chat (+ button) > Create video > type a prompt in Message input and send (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.05 Video-model picker.

- **Expected:** User picks which video model generates the clip.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:966; apps/mobile/src/features/chat/actions/runVideoGenerationTurn.ts:140; apps/mobile/src/features/video/services/videogen.ts (text found, layout changed)
- **Where to find it:** Chat screen > Add to chat > Create video > Video model list (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.06 Duration selector.

- **Expected:** User chooses the clip duration before generating.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:307; apps/mobile/src/features/video/services/videogen.ts:74
- **Where to find it:** Chat screen > Add to chat > Create video > Length (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.07 Aspect-ratio selector.

- **Expected:** User picks the aspect ratio of the clip.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1075; apps/mobile/src/features/chat/actions/runVideoGenerationTurn.ts:140; apps/mobile/src/features/video/services/videogen.ts (text found, layout changed)
- **Where to find it:** Chat screen > Add to chat > Create video > Aspect ratio (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.08 Resolution selector.

- **Expected:** User picks the output resolution of the clip and gets that resolution.
- **Code:** done. Evidence present: apps/mobile/src/features/video/services/videogen.ts:67; apps/mobile/src/features/video/services/videogen.ts:104
- **Where to find it:** Chat screen > Add to chat > Create video > Quality (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.26 Progress display.

- **Expected:** User sees progress while the video is generated.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/VideoGenProgress.tsx:93; apps/mobile/src/features/video/services/videogen.ts:163
- **Where to find it:** Chat screen > send a video prompt > video card in the chat shows Generating video (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.27 Estimated or actual credit use.

- **Expected:** User sees the estimated or actual credit cost of a video before or after generating.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1483; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1514; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:1152
- **Where to find it:** Chat screen > Add to chat > Create video > Video model rows and the About line under the options (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.28 Cancel request.

- **Expected:** User cancels a video generation in progress and the job stops.
- **Code:** done. Evidence present: apps/mobile/src/features/video/services/videogen.ts:125; apps/web/lib/services/video-job-reconciliation-service.ts:497
- **Where to find it:** Chat screen > send a video prompt > video card > Stop generating (labels found in the code)
- **Needs:** a Cloud-mode account whose plan includes video generation

## S46.29 Retry failed job.

- **Expected:** User retries a failed video job with the same settings.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2570; apps/mobile/app/(app)/chat/[id].tsx:1956
- **Where to find it:** Chat screen > failed video card > Retry (labels found in the code)
- **Needs:** a Cloud-mode account and a video that failed or timed out

## S46.30 Completed clip gallery.

- **Expected:** User browses all completed clips together in a gallery.
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:904; apps/mobile/src/features/library/index.tsx:216 (quoted code not found in the file now); apps/mobile/src/features/library/libraryClient.ts:107
- **Where to find it:** Side menu > Library > Videos (labels found in the code)
- **Needs:** a signed-in account with at least one finished clip

## S46.31 Playback controls.

- **Expected:** User plays, pauses and scrubs a finished clip in the product.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/GeneratedVideo.tsx:29 (quoted code not found in the file now); apps/mobile/src/features/chat/components/VideoPlayerModal.tsx:27
- **Where to find it:** Chat screen > video card > Play, or Side menu > Library > tap a video tile (labels found in the code)
- **Needs:** a finished video clip in the account

## S46.32 Download.

- **Expected:** User downloads a finished clip as a file.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/GeneratedVideo.tsx:210; apps/mobile/src/features/chat/components/GeneratedVideo.tsx:52 (quoted code not found in the file now)
- **Where to find it:** Chat screen > video card > Save, or the player's Save video icon (labels found in the code)
- **Needs:** a finished video clip in the account

## S46.33 Share.

- **Expected:** User shares a finished clip with someone (link or file to another app).
- **Code:** done. Evidence moved: apps/mobile/src/features/library/index.tsx:445; apps/mobile/src/features/library/index.tsx:216 (quoted code not found in the file now)
- **Where to find it:** Side menu > Library > long-press a video tile > Share (labels found in the code)
- **Needs:** a signed-in account with at least one finished clip
