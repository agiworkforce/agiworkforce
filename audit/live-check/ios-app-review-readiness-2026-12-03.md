# AGI Mobile iOS App Review readiness

Status: Code fixes made on branch fix/mobile-ipad-layout; owner steps and the items under Open remain
Owner: Mobile maintainers, with the founder for the owner steps
Last verified: 2026-12-12 (code read against origin/main 241fadb64b; owner steps and store checks not rechecked)
Purpose: What could get the first iOS submission of AGI Mobile rejected, what was fixed, and what is left.
Retention: Delete when version 0.0.1 is approved and every item under Open is fixed or moved to its owner.

## Method

Nine read-only reviewers each checked one area of Apple's App Review Guidelines (payments,
privacy, reviewer access, completeness, metadata, content, technical, iPad, legal) against the
code, the store records and App Store Connect as seen on 2026-12-03. Every finding rated blocker
or likely went to a second reviewer told to refute it; 21 held. 61 more were rated possible. Two
rounds of fixes followed, each lane reviewed by an agent that did not write it. Cloud was then
driven on the iPhone 17 Pro simulator against a local server with Claude Haiku 5.5 and Claude
Sonnet 5.5: the model picker, a formatting sample (heading, lists, table, code, math, quote) and
a web search answer with sources.

## Owner steps before submitting

Only the account owner can do these; App Store Connect refuses the upload or the submission
without the first four.

1. Accept the updated Apple Developer Program License Agreement as Account Holder at
   developer.apple.com/account. Until then every App Store Connect API call, including build
   upload, returns 403 (seen 2026-12-03).
2. Declare EU Digital Services Act trader status (App Store Connect, Business), or the app is
   not offered in the EU.
3. Deploy main to production before the store build: the phone talks to agiworkforce.com, which
   is far behind main, and the Free-plan change (migration 0462) must be live for a Free review
   account.
4. Create the App Review account in production on the Free plan and enter its credentials in
   Sign-In Information (runbook section 10). A paid plan granted by hand in a build that sells
   nothing reads as an unlock under guideline 3.1.1. A second account for testing deletion is
   recommended.
5. Install the TestFlight build on a real iPhone and iPad before submitting; the app has never
   run on a device, and Apple Intelligence has never answered in it.
6. Counsel: the privacy policy says third parties may not protect data equally, where guideline
   5.1.2 expects the policy to confirm equal protection (LEGAL-2); the 18+ minimum age; export
   compliance, since MMKV's AES and WebRTC's BoringSSL ship while the app declares exempt
   encryption.
7. Confirm contact@agiworkforce.com receives mail; the app, listing and notes now all use it.

## Fixed in code

- Upload rejections: the unused expo-sensors module and its motion code are gone (ITMS-90683);
  Expo modules build from source so SDWebImage carries its privacy manifest (ITMS-91061),
  unverified until the first store archive; release builds drop the Expo Dev Launcher local
  network keys.
- Nothing reads as for sale: no credit prices or costs, "Plan" instead of "Subscription", no
  purchase channel in the delete-account alert, the billing screen's unreachable plan sheet
  removed.
- Nothing promised that does not exist: no "Coming soon" connector anywhere on mobile (with a
  guard), no custom connector button while the server refuses them, no Beta label, no Videos
  filter, no harnesses that need a key the phone cannot take.
- Sign in with Apple (4.8): iOS no longer opens web account pages that offer Google and GitHub
  without Apple.
- Stability: the paywall sheet mounts only with a paywall error (it once opened on its own after
  an iPad rotation); full-window modals clear the iPadOS 26 window controls; AGI Lite runs at
  temperature 0.6 with a runaway-output stop after it once answered with hundreds of digits.
- The Terms review gate after sign-in: checkbox on the first text line, links that look like
  links, 44 pt targets, and a centred column on iPad.
- Chat rendering on iPhone and iPad: web-search citations are pills with the site icon and
  short name (icons only through our own /api/favicon route, in Cloud), the Sources pill and
  sheet show site icons, the Sources sheet is a centred card on iPad, and inline math sits on
  the text baseline (measured on the simulator screen before and after).
- Records: listing text without the DPDP line or plan names, one support address, complete
  reviewer notes, Free-plan review account in the runbook and the Android notes.

## Open

| ID                 | Severity | What                                                                                                                                                                                                         |
| ------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PRIVACY-1          | likely   | Confirm in the first store .ipa that no SDWebImage.framework is embedded and SDWebImage.bundle has PrivacyInfo.xcprivacy                                                                                     |
| PRIVACY-9          | possible | Deleting an account does not revoke Sign in with Apple tokens (the delete route only tells the person to remove the app by hand), which Apple's account deletion guidance asks for; server side              |
| WEB-CHAT-PROMPT-01 | possible | The pinned chat prompt is still v26 (`CHAT_SYSTEM_PROMPT_PINNED_VERSION`) and tells phone users "Subscription"; v31 fixes it and v32 to v34 build on it; promotion needs the eval gate, the pin and a deploy |
| METADATA-10        | possible | AGI Lite is Llama 3.2 1B; the Llama licence asks for "Built with Llama" and a copy of the licence; counsel                                                                                                   |
| METADATA-11        | possible | Provider logos in the Cloud model picker have no recorded permission; counsel                                                                                                                                |
| CONTENT-1 to 7     | possible | Hide works on one device only; no app-side filter on open-weight Local models; reports from signed-out Local mode never reach AGI; plugins have no report                                                    |

The remaining possible findings, with evidence, are in the audit run of 2026-12-03 summarised
here; the defects among them are rows in `audit/registers/known-flaws.md`.
