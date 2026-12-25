---
id: "PLAN-web-002"
type: "test-plan"
title: "Web · 2. Public website and acquisition screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "2"
---
# Web · 2. Public website and acquisition screens

33 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S2.01 Product homepage.

- **Expected:** A visitor to / sees a product homepage with sign-in / try / download CTAs; a signed-in visitor lands in the product without error.
- **Code:** done. Evidence present: apps/web/app/BrowserIdentityBoundary.tsx:12; apps/web/lib/identity/browser-provider-routes.ts:44
- **Earlier check in the running app:** FAIL: E085 [FAIL; direct navigation]: Navigating / while signed in renders Something Went Wrong. Console reports Clerk useAuth outside ClerkProvider in TelemetryConsentSync. /chat works separately. Logged-out homepage not tested.
- **Where to find it:** Site address / (signed out, private window) (labels found in the code)
- **Needs:** none for the signed-out check; a Free account for the signed-in check

## S2.02 General assistant product page.

- **Expected:** A public page presents the general chat assistant (AGI Web / AI chat) with what it does and a way to start.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:48; apps/web/app/web/page.tsx:76; apps/web/app/features/ai-chat/page.tsx:73
- **Earlier check in the running app:** PASS: E079 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > Chat (labels found in the code)

## S2.03 Research product page.

- **Expected:** A public page presents deep research (cited reports) and how to use it.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:198; apps/web/app/features/deep-research/page.tsx:43
- **Earlier check in the running app:** PASS: E086 [PASS; public page render only]: Public page rendered; forms not submitted and advertised runtime capabilities not inferred.
- **Where to find it:** Footer > Capabilities > Deep research (labels found in the code)

## S2.04 Agentic work product page.

- **Expected:** A public page presents multi-step tasks and a way to start; signed-in visitors reach the product without error.
- **Code:** done. Evidence present: apps/web/app/BrowserIdentityBoundary.tsx:12; apps/web/lib/identity/browser-provider-routes.ts:44; apps/web/app/chat/page.tsx:11; apps/web/proxy.ts:128
- **Earlier check in the running app:** PASS: E087 [PASS; public page render only]: Public page rendered; forms not submitted and advertised runtime capabilities not inferred.
- **Where to find it:** Products > Work (labels found in the code)

## S2.05 Coding-agent product page.

- **Expected:** A public page presents the coding agent (AGI Code: CLI + VS Code) and how to get it.
- **Code:** done. Evidence present: apps/web/app/BrowserIdentityBoundary.tsx:12; apps/web/lib/identity/browser-provider-routes.ts:44; apps/web/proxy.ts:132
- **Where to find it:** Products > Code (labels found in the code)

## S2.09 Desktop application page.

- **Expected:** A public page describes the desktop app truthfully (what it does, availability, download).
- **Code:** done. Evidence moved: apps/web/app/desktop/page.tsx:64 (quoted code not found in the file now); apps/web/app/desktop/page.tsx:141; apps/web/features/marketing/components/system/nav.ts:55
- **Earlier check in the running app:** PASS: E080 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > Desktop (labels found in the code)

## S2.10 Mobile application page.

- **Expected:** A public page describes the mobile app and its availability.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:73; apps/web/app/mobile/page.tsx:82
- **Earlier check in the running app:** PASS: E081 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > Mobile (labels found in the code)

## S2.11 CLI installation page.

- **Expected:** A public page tells a visitor how to install the CLI and offers a working install.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Earlier check in the running app:** PASS: E082 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > CLI (labels found in the code)

## S2.12 IDE extension page.

- **Expected:** A public page describes the IDE extension and its availability.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:68; apps/web/app/vscode-extension/page.tsx:25
- **Earlier check in the running app:** PASS: E083 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > Code for VS Code (labels found in the code)

## S2.13 Browser extension page.

- **Expected:** A public page describes the browser extension and its availability.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:63; apps/web/app/chrome-extension/page.tsx:115
- **Earlier check in the running app:** PASS: E084 [PASS; public product page only]: Public page renders; this does not verify native app availability or execution.
- **Where to find it:** Products > Extension (labels found in the code)

## S2.14 Integration directory.

- **Expected:** A logged-out visitor can browse and search a directory of available integrations.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:137; apps/web/app/connectors/mcp-directory/page.tsx:119
- **Where to find it:** Resources > MCP directory (labels found in the code)

## S2.15 Plugin marketplace.

- **Expected:** A logged-out visitor can browse the plugin catalogue read from the live registry, with a path to install.
- **Code:** done. Evidence present: apps/web/app/sitemap-page/page.tsx:37; apps/web/app/plugins/page.tsx:39; apps/web/features/plugins/server/registry-source.ts:35
- **Where to find it:** Sitemap > Product > Plugins (labels found in the code)

## S2.16 Skill directory.

- **Expected:** A logged-out visitor can browse a public directory of skills.
- **Code:** done. Evidence present: apps/web/app/skills/page.tsx:31; apps/web/app/skills/SignedOutSkills.tsx:43
- **Earlier check in the running app:** PARTIAL: E088 [PARTIAL; signed-in redirect]: /skills opens chat Settings > Plugins > Skills for signed-in user. Public logged-out directory not tested.
- **Where to find it:** Resources > Skills (labels found in the code)

## S2.17 Template gallery.

- **Expected:** A public gallery offers curated starting templates a visitor can preview and launch into chat.
- **Code:** done. Evidence moved: apps/web/app/sitemap-page/page.tsx:40; apps/web/app/gallery/GalleryClient.tsx:31 (quoted code not found in the file now); apps/web/app/gallery/GalleryClient.tsx:1245 (quoted code not found in the file now)
- **Where to find it:** Sitemap > Product > Gallery (labels found in the code)

## S2.20 Individual plugin detail pages.

- **Expected:** Each plugin has a public detail page with description, permissions, install info and release history.
- **Code:** done. Evidence present: apps/web/app/plugins/page.tsx:147; apps/web/app/plugins/[id]/page.tsx:75; apps/web/lib/services/plugin-lifecycle.ts:102; apps/web/features/plugins/server/registry-source.ts:119
- **Where to find it:** Sitemap > Product > Plugins, then click a plugin name (labels found in the code)

## S2.21 Individual template preview pages.

- **Expected:** Each template has its own previewable page (addressable URL).
- **Code:** done. Evidence present: apps/web/app/gallery/[templateId]/page.tsx:60; apps/web/app/gallery/[templateId]/page.tsx:55; apps/web/app/gallery/GalleryClient.tsx:919
- **Where to find it:** Sitemap > Product > Gallery, then click a template (labels found in the code)

## S2.22 Consumer pricing page.

- **Expected:** A public pricing page lists individual plans with prices and lets a visitor buy one; its plan copy matches enforcement.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:141 (quoted code not found in the file now); packages/contracts/types/src/billing-catalog.ts:249 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:882 (quoted code not found in the file now); apps/web/app/api/checkout/route.ts:300
- **Earlier check in the running app:** PASS: E068 [PASS; destination render]: Linked public page rendered. No purchases, software installs, or support messages submitted.
- **Where to find it:** Footer > Product > Pricing (labels found in the code)
- **Needs:** none to view; a Free account to reach the checkout step

## S2.23 Team pricing page.

- **Expected:** A public page shows Team per-seat pricing and lets a buyer choose seats and purchase.
- **Code:** done. Evidence present: apps/web/app/pricing/page.tsx:1119; apps/web/app/pricing/page.tsx:1177; apps/web/app/pricing/page.tsx:688
- **Earlier check in the running app:** PARTIAL: E089 [PARTIAL; Teams landing page opens; full team pricing flow not verified]: Page rendered, forms not submitted.
- **Where to find it:** Solutions > Teams (labels found in the code)
- **Needs:** none to view; a Free account to reach the checkout step

## S2.24 Enterprise product page.

- **Expected:** A public page presents the Enterprise offering with a sales path.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:101; apps/web/app/enterprise/page.tsx:64
- **Earlier check in the running app:** PASS: E090 [PASS; public page render only]: Page rendered, forms not submitted.
- **Where to find it:** Solutions > Enterprise (labels found in the code)

## S2.25 Plan-comparison table.

- **Expected:** A plan-comparison table lists plans against features, and each cell matches enforcement.
- **Code:** done. Evidence moved: packages/contracts/types/src/billing-catalog.ts:249 (quoted code not found in the file now); packages/contracts/types/src/billing-catalog.ts:259 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:141 (quoted code not found in the file now); apps/web/app/pricing/page.tsx:149 (quoted code not found in the file now)
- **Where to find it:** Footer > Product > Pricing, then scroll to Compare plans (labels found in the code)

## S2.26 Usage and credit explanations.

- **Expected:** Public pages explain how managed usage, allowances and credits work.
- **Code:** done. Evidence moved: apps/web/app/pricing/page.tsx:1242; packages/ui/i18n/locales/en/pricing.json:205 (quoted code not found in the file now); apps/web/content/support/usage-and-credits.md:2; apps/web/app/help/[slug]/page.tsx:38 (quoted code not found in the file now)
- **Where to find it:** Footer > Resources > Help, then open 'Usage limits, credits and top-ups' (labels found in the code)

## S2.27 Download center with platform selection.

- **Expected:** A download page offers installers per platform/architecture, reporting what is actually published.
- **Code:** done. Evidence moved: apps/web/features/marketing/components/system/nav.ts:49 (quoted code not found in the file now); apps/web/app/download/DesktopDownloadAvailability.tsx:57; apps/web/app/download/DesktopDownloadAvailability.tsx:138 (quoted code not found in the file now); apps/web/app/download/page.tsx:119 (quoted code not found in the file now)
- **Earlier check in the running app:** PASS: E069 [PASS; destination render]: Linked public page rendered. No purchases, software installs, or support messages submitted.
- **Where to find it:** Products > Downloads (labels found in the code)

## S2.28 Changelog and release notes.

- **Expected:** A public changelog lists dated releases.
- **Code:** done. Evidence moved: apps/web/features/marketing/components/system/nav.ts:137 (quoted code not found in the file now); apps/web/app/changelog/page.tsx:7; apps/web/app/release-notes/ReleaseNotesPage.tsx:6 (quoted code not found in the file now)
- **Earlier check in the running app:** PASS: E075 [PASS; destination render; no forms submitted]: Linked page rendered. Support/contact submissions not performed.
- **Where to find it:** Resources > Release notes (labels found in the code)

## S2.29 Product announcement pages.

- **Expected:** Individual product announcements have their own public pages.
- **Code:** done. Evidence moved: apps/web/app/release-notes/[slug]/page.tsx:57; apps/web/app/release-notes/ReleaseNotesPage.tsx:52 (quoted code not found in the file now)
- **Where to find it:** Resources > Release notes, then click a release (labels found in the code)

## S2.30 Documentation portal.

- **Expected:** A public documentation portal indexes guides and API docs.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:129; apps/web/app/docs/page.tsx:148
- **Earlier check in the running app:** PASS: E074 [PASS; destination render; no forms submitted]: Linked page rendered. Support/contact submissions not performed.
- **Where to find it:** Resources > Documentation (labels found in the code)

## S2.31 Help center.

- **Expected:** A public help centre offers searchable articles.
- **Code:** done. Evidence moved: apps/web/features/marketing/components/system/nav.ts:206; apps/web/app/help/page.tsx:63; apps/web/app/help/[slug]/page.tsx:36 (quoted code not found in the file now)
- **Earlier check in the running app:** PASS: E071 [PASS; destination render]: Linked public page rendered. No purchases, software installs, or support messages submitted. | E073 [PASS; search result navigation]: Temporary chats help article rendered at result URL; initial click snapshot was premature and replaced with settled evidence.
- **Where to find it:** Footer > Resources > Help, then type in "Search help articles" (labels found in the code)

## S2.32 Service-status page.

- **Expected:** A public service-status page shows current health from live checks.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:142; apps/web/app/status/page.tsx:92
- **Earlier check in the running app:** PASS: E070 [PASS; destination render]: Linked public page rendered. No purchases, software installs, or support messages submitted.
- **Where to find it:** Resources > Status (header menu) or Footer > Resources > Status (labels found in the code)

## S2.33 Trust and security center.

- **Expected:** A public trust and security centre explains security posture and data handling.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:150; apps/web/app/trust/page.tsx:280
- **Earlier check in the running app:** PASS: E063 [PASS; page and content render only]: Linked page opens with readable content; backend enforcement or form submission not tested.
- **Where to find it:** Resources > Trust centre (header menu) or Footer > Legal > Trust centre (labels found in the code)

## S2.34 About and company information.

- **Expected:** An About view gives product and company information.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:143; apps/web/app/about/page.tsx:78
- **Earlier check in the running app:** PASS: E078 [PASS; destination render; no forms submitted]: Linked page rendered. Support/contact submissions not performed.
- **Where to find it:** Resources > About (header menu) or Footer > Company > About (labels found in the code)

## S2.35 Contact and support page.

- **Expected:** A contact / support page lets a visitor reach the company.
- **Code:** done. Evidence moved: apps/web/features/marketing/components/system/nav.ts:152; apps/web/app/contact/page.tsx:17 (quoted code not found in the file now); apps/web/app/support/page.tsx:30 (quoted code not found in the file now)
- **Earlier check in the running app:** PASS: E077 [PASS; destination render; no forms submitted]: Linked page rendered. Support/contact submissions not performed.
- **Where to find it:** Resources > Contact (header menu) or Footer > Company > Contact (labels found in the code)

## S2.36 Enterprise contact form.

- **Expected:** A form lets a prospect request an Enterprise conversation and the request is stored.
- **Code:** done. Evidence present: apps/web/features/marketing/components/WaitlistDialog.tsx:116; apps/web/features/marketing/components/WaitlistDialog.tsx:67; apps/web/app/api/waitlist/public/route.ts:182
- **Earlier check in the running app:** UI_ONLY: E091 [UI_ONLY; public page render only]: Page rendered, forms not submitted.
- **Where to find it:** Products > Desktop (footer Surfaces > Desktop) > "Discuss Enterprise access" (labels found in the code)

## S2.38 Privacy, terms, cookies, and accessibility pages.

- **Expected:** Public privacy, terms, cookies and accessibility pages exist and are linked site-wide.
- **Code:** done. Evidence present: apps/web/features/marketing/components/system/nav.ts:237; apps/web/app/privacy/page.tsx:1037; apps/web/app/terms/page.tsx:255; apps/web/app/cookies/page.tsx:314; apps/web/app/accessibility/page.tsx:71
- **Earlier check in the running app:** PARTIAL: Terms, Privacy, Acceptable Use, Data Use, Cookies and legal index render. Accessibility page was not visited. | E058 [PASS; legal index navigation]: Terms & policies opens legal index in new tab, with Terms, Privacy, Acceptable use, Data use, Cookies and other policy links. This is visibility/navigation proof, not legal compliance certification. | E059 [PASS; page render]: Policy body rendered at linked localhost URL; no consent submitted. | E060 [PASS; page render]: Policy body rendered at linked localhost URL; no consent submitted. | E061 [PASS; page render]: Policy body rendered at linked localhost URL; no consent submitted. | E062 [PASS; page render]: Policy body rendered at linked localhost URL; no consent submitted. | E066 [PASS; page and content render only]: Linked page opens with readable content; backend enforcement or form submission not tested.
- **Where to find it:** Footer > bottom legal row: "Privacy", "Terms", "Cookies", "Accessibility" (labels found in the code)

## S2.40 Logged-out previews of shareable content.

- **Expected:** A logged-out visitor opening a public share link sees the shared content.
- **Code:** done. Evidence moved: apps/web/app/share/[token]/page.tsx:31; apps/web/app/share/[token]/page.tsx:91 (quoted code not found in the file now)
- **Where to find it:** Signed-in chat > open a conversation > conversation title menu > "Share…" > "Share conversation"; then open the link in a signed-out private window (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account with a conversation, and a private browser window
