---
id: "PLAN-desktop-107"
type: "test-plan"
title: "Desktop · 107. Discovery, social, and public-content products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "107"
---
# Desktop · 107. Discovery, social, and public-content products

4 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S107.13 Attribution and source lineage.

- **Expected:** Public and third-party content shows who made it and where it came from (publisher, author, source, versions, "copied from").
- **Code:** done. Evidence present: apps/web/features/chat/components/share/SharedSessionViewer.tsx:89; apps/web/app/share/[token]/page.tsx:45; apps/web/lib/services/org-shared-session-service.ts:303
- **Where to find it:** Chat header > "Share conversation", then open the share link as a second account. The viewer shows "Shared by <name>", the message count and "Expires". (some labels not found in the code; trust the screen)
- **Needs:** A second account in the same workspace

## S107.15 Content reporting.

- **Expected:** A viewer can report a public page or an AI answer as harmful or infringing, and the report reaches the operators.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4065; apps/web/features/chat/components/messages/MessageBubble.tsx:1174
- **Where to find it:** An AI reply > "More message actions" > "Report this response". Report is offered only on AI replies, not on public share pages. (labels found in the code)
- **Needs:** A conversation that already has an AI reply

## S107.20 Publisher participation.

- **Expected:** Third-party publishers can get their plugins or content in front of users: a submission path or a user-added publisher source, with the publisher named.
- **Code:** done. Evidence present: packages/ui/ui/src/directory/PluginDetailView.tsx:972; packages/ui/ui/src/directory/DirectoryPanel.tsx:696; apps/web/app/partners/page.tsx:41
- **Where to find it:** Settings > Plugins > open a plugin you created > "Submit to the directory". Public information: the "Partners" page (site navigation) says "List a plugin in the directory". (labels found in the code)
- **Needs:** A plugin you created that is submittable

## S107.23 Public-content moderation dashboard.

- **Expected:** Platform staff review reported public content in a dashboard, decide on it, and take content down.
- **Code:** done. Evidence present: apps/web/app/api/admin/copyright-notices/route.ts:108; apps/web/app/api/admin/copyright-notices/route.ts:109; apps/web/features/admin/components/CopyrightNoticeQueuePanel.tsx:55; apps/web/features/admin/components/CopyrightNoticeQueuePanel.tsx:186; apps/web/features/admin/pages/OperatorDashboardPage.tsx:501
- **Where to find it:** Operator dashboard (/operator) > content tab > "Rights notices" (staff account only). (labels found in the code)
- **Needs:** A staff operator account
