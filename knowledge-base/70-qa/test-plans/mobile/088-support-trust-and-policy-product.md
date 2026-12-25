---
id: "PLAN-mobile-088"
type: "test-plan"
title: "Mobile · 88. Support, trust, and policy product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "88"
---
# Mobile · 88. Support, trust, and policy product

9 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S88.03 Contact-support flow.

- **Expected:** A signed-in user can reach support from the product, describe a problem, and follow the replies.
- **Code:** done. Evidence present: apps/mobile/src/features/support/SupportTicketsScreen.tsx:211; apps/mobile/src/features/support/SupportTicketScreen.tsx:105; apps/mobile/src/features/support/service.ts:94; apps/mobile/app/(app)/about.tsx:319
- **Where to find it:** Open the side menu > Settings > info button > About > Contact Support > New ticket (labels found in the code)
- **Needs:** a Cloud account (signed in) in Cloud mode; replies come from the support team, so a reply may not arrive during the test

## S88.04 Report-a-bug flow.

- **Expected:** A user can report a bug from the product, with enough context (build, platform) for support to act.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:599 (quoted code not found in the file now); apps/mobile/src/features/feedback/index.tsx:32; apps/mobile/src/features/feedback/index.tsx:50 (quoted code not found in the file now); apps/web/app/api/mobile/feedback/route.ts:66
- **Where to find it:** Open the side menu > Settings > info button > Report App Issue > Bug Report (labels found in the code)
- **Needs:** a Cloud account for the stored-report path; a mail app for Local mode

## S88.05 Product feedback.

- **Expected:** Users can send general product feedback from inside the product and it is stored for the team.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:599 (quoted code not found in the file now); apps/mobile/src/features/feedback/index.tsx:34; apps/mobile/src/features/feedback/index.tsx:50 (quoted code not found in the file now)
- **Where to find it:** Open the side menu > Settings > info button > Report App Issue > General Feedback (labels found in the code)
- **Needs:** a Cloud account for server storage; a mail app for Local mode

## S88.06 Feature request.

- **Expected:** Users can submit a feature request from inside the product and it is stored for the team.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/index.tsx:599 (quoted code not found in the file now); apps/mobile/src/features/feedback/index.tsx:33; apps/mobile/src/features/feedback/index.tsx:50 (quoted code not found in the file now)
- **Where to find it:** Open the side menu > Settings > info button > Report App Issue > Feature Request (labels found in the code)
- **Needs:** a Cloud account for server storage; a mail app for Local mode

## S88.07 User-reviewable diagnostic bundle.

- **Expected:** A user can produce a diagnostic bundle, see what it contains, and choose to share it with support.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/index.tsx:895; apps/mobile/src/features/settings/diagnostics/shareDiagnostics.ts:49
- **Where to find it:** Open the side menu > Settings > info button > Export diagnostics (labels found in the code)

## S88.08 Request/error identifier.

- **Expected:** When a request fails, the user sees a reference id they can quote to support.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/utils/messageStreamError.ts:189; apps/web/lib/error-handler.ts:346
- **Where to find it:** Chat > the notice under a reply that failed (labels found in the code)
- **Needs:** a reply that fails; this cannot be forced reliably from the UI

## S88.16 Privacy-rights request portal.

- **Expected:** A user can submit access, correction or erasure requests and see their status in a privacy portal.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-privacy/index.tsx:149
- **Where to find it:** Open the side menu > Settings > Data controls > Privacy > Helpful resources > Data rights requests (labels found in the code)
- **Needs:** a Cloud account (Privacy is under Settings > Data controls)

## S88.18 Content-reporting flow.

- **Expected:** A user can report a harmful or problematic response from where it appears, and the report reaches moderation.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/components/MessageBubble.tsx:1128 (quoted code not found in the file now); apps/mobile/src/features/chat/components/ReportFlagButton.tsx:136 (quoted code not found in the file now); apps/mobile/services/contentReport.ts:141 (quoted code not found in the file now)
- **Where to find it:** Chat > long-press an AI reply > Report… (some labels not found in the code; trust the screen)
- **Needs:** a Cloud account for server delivery; in Local mode the report is saved on the device or sent by email

## S88.20 Safety-warning appeal.

- **Expected:** When a response is refused for safety reasons, the user can appeal or report the refusal from that notice.
- **Code:** done. Evidence present: apps/mobile/src/features/chat/components/MessageBubble.tsx:2951; apps/web/app/api/mobile/feedback/route.ts:13
- **Where to find it:** Chat > the notice under a reply the model declined for safety reasons > Report (labels found in the code)
- **Needs:** a reply that is refused for safety reasons; a Cloud account for server submission
