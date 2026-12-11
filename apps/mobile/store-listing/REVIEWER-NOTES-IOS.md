# App Review Notes: AGI for iOS

Status: Current
Owner: Mobile lead
Last updated: 2026-12-03
Applies to: `com.agiworkforce.app`, version 0.0.1

`store-listing/LISTING-METADATA-IOS.json` points
`app_review_information.notes_file` here. App Store Connect's **App Review
Information → Notes** field takes at most 4,000 bytes, so only the text in the
next section goes there. Replace the four bracketed placeholders as you paste:
the demo account's email and password, and the deletion test account's
(`docs/runbooks/mobile-store-first-release.md`, section 10). Enter the demo
account's pair in the Sign-In Information fields too; never commit either. The
rest of this file is the reference behind that text: answer App Review from it
if they ask.

Every statement below is checked against shipped code in `apps/mobile`. When a
behaviour changes, update this file in the same change, App Review reads it as
a factual claim about the binary.

## Paste this into App Review notes

`__tests__/ios-store-submission-config.test.ts` holds this text at 3,900 bytes
or less, so the filled-in credentials still fit under Apple's limit.

```text
AGI Mobile is an AI assistant for people 18 and over, with two modes.
- Local Mode: chats run on this device. No account is needed, and no chat content leaves the device unless the person sends a report.
- AGI Cloud: optional sign-in. Chats run on AGI's servers and the AI provider of the chosen model.

Demo account (also in Sign-In Information; no one-time code). Please keep it; test deletion with the second account.
Email: [REVIEW ACCOUNT EMAIL]
Password: [REVIEW ACCOUNT PASSWORD]
Deletion test account:
Email: [DELETION TEST ACCOUNT EMAIL]
Password: [DELETION TEST ACCOUNT PASSWORD]

Local Mode, no account:
1. The age step comes first: iOS 26 and later may ask to share an age range; otherwise enter 18 or more under "Your age" and tap Continue. An age under 18 locks AGI on that device ("Age requirement"), so please do not test it on the device you review with; "Erase this device’s data" there resets it.
2. Tap Start chatting, then "I understand, continue", then Skip for now (or enter a name and tap Continue).
3. With Apple Intelligence on (iOS 26 and later), the built-in model needs no download: tap Continue. Other devices offer "Download AGI Standard" (2.5 GB, Wi-Fi recommended); "Pick a different model" lists AGI Lite (1.1 GB).

AGI Cloud:
4. Tap "Sign in to use Cloud" on that screen, or later tap Cloud in the Local/Cloud switch in the side menu or Settings.
5. Enter the demo email, tap Continue, then the password. If "Review the Terms for AGI Cloud" appears, accept it. Sign in with Apple is offered wherever Google or GitHub sign-in is.
6. The app asks "Share with AI providers?" and names them. Allow opens AGI Cloud; Not now keeps Local Mode. To withdraw: Settings > Data controls > Privacy > Share with AI providers, off.
7. Web search is on by default (+ > Web search); + also attaches photos and files.
8. Voice: the waveform button beside the message field (Start voice mode). In AGI Cloud it starts live voice; in Local Mode speech is transcribed on the device.

Also in the build: share sheet > AGI Mobile (Save for AGI Review, then Add to chat in the app); an AGI Mobile widget and an Open AGI Mobile control; Siri and Shortcuts actions such as Ask AGI, Summarize and Scan. Ask AGI answers without opening the app and needs Settings > Security and login > Ask from Siri on, in AGI Cloud.

Purchases: none. Version 1 sells nothing: no in-app purchases, no prices, no purchase or upgrade control, and no plan or credit can be bought in this app, on the web or anywhere else. The demo account is on the Free plan, which every account gets: Settings > Account > Plan shows Free. A feature outside that plan says "isn’t included in your plan" or "Not on your plan", with no upgrade or purchase option.

Safety: AGI Cloud screens each message before any model runs and refuses requests that break the usage policy. Settings > Safety > Reduce sensitive content adds a stricter filter in both modes. Report: tap the three-dot button under an answer (or long-press it), then Report. Generated images, research reports, artifacts and items shared by other people have their own Report; shared items also have "Hide <name>".

Account deletion (please use the deletion test account): Settings > Account > Account details > Danger Zone > Delete Account, or Settings > Data controls > Delete account. It asks for the password, then schedules deletion with a 24-hour window; signing back in before it ends offers Cancel Account Deletion. In Local Mode, tap Check deletion status first.

Not in this version: Remote Control and Send to Desktop; the app shows no control for them. Calendar answers need calendar access and events on the device. Permissions are asked only on first use: camera, microphone, speech recognition, photos, calendar, reminders and Face ID. Declining one leaves the rest working.

Contact: review@agiworkforce.com
```

Depends on things outside the binary: the purchases paragraph holds only
while checkout stays closed in production and the demo account stays on the
Free plan, and the AGI Cloud steps hold only while production admits a Free
account to chat, web search and live voice
(`docs/runbooks/mobile-store-first-release.md`, sections 4.5 and 10).

---

## What the app does

AGI is an AI assistant with two independent modes.

**Local Mode (default, no account).** On supported devices, the app uses
Apple Intelligence on the device without a model download. Other devices use a
quantized open-weight model downloaded on first run and executed through
ExecuTorch or llama.rn. Inference happens entirely on-device; no prompt or
response leaves the device unless the person chooses to send a report about it
(see "Reporting AI-generated content"). Chats are stored in an encrypted
on-device store (MMKV, AES-128 in CFB mode, keyed by 16 random printable
characters, about 105 bits, held in the iOS Keychain); on-device memory and
model records use a local SQLite database encrypted with SQLCipher (AES-256-CBC
with HMAC-SHA512 through Apple CommonCrypto, under a random 256-bit key).
Both keys are kept on this device only (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`,
`lib/mmkv.ts`, `storage/db.ts`), so Local chats restored from a backup onto a
different iPhone or iPad cannot be opened there: the app sets that copy aside rather
than deleting it, and tells the person once that their Local chats were not
restored (`src/features/edge-cases/components/LocalDataResetNotice.tsx`).
Downloaded model files are excluded from iCloud and computer backups, because
they can be downloaded again (`services/modelDownload.ts`,
`src/platform/backupExclusion.ts`).

**AGI Cloud (optional, requires sign-in).** Signing in with an AGI account
enables server-side chat and web search on the Free plan, which is open to
anyone who signs in. Requests go to `https://agiworkforce.com` and
`https://api.agiworkforce.com`. This version sells nothing and has no in-app
purchases; see "Purchases: please read" below.

The two modes never mix silently. Local chats are not uploaded, and switching a
conversation to Cloud is an explicit user action.

Remote Control and Send to Desktop are not in this version: the app shows no
control for them (`lib/v1FeatureFlags.ts`, `companion` and `dispatch` are
`false`).

The app declares no background modes: while `dispatch` is `false`,
`app.config.js` leaves the background task plugin out and removes `fetch` and
`processing`, so the built `Info.plist` has no `UIBackgroundModes` and no
`BGTaskSchedulerPermittedIdentifiers`. The share extension and the widgets
carry the app's name, AGI Mobile, in the share sheet and the widget gallery.

Other entry points in this build: the share extension
(`native/ios/AGIShareExtension`), whose **Save for AGI Review** keeps the item
until the app opens it under **Shared Content** with **Add to chat** or **Send
to Chat** (`src/features/share-preview/index.tsx`); the AGI Mobile widget with
**New chat**, **Camera** and **Voice**, and from iOS 18 an **Open AGI Mobile**
control (`native/ios/AGIWidgets/AGIWidgets.swift`); and the Siri and Shortcuts
actions Start Chat, Ask AGI, Summarize, Analyze Image, Transcribe, Translate,
Scan and Set Reminder (`native/ios/AGIAppIntents/AppShortcuts.swift`). Every
action but Ask AGI opens the app. Ask AGI answers through AGI Cloud without
opening the app, and only after **Ask from Siri** is turned on under Settings →
**Security and login** in AGI Cloud (`src/features/siri/AskFromSiriSetting.tsx`).

## How to review it

Before submission, provide Apple an active AGI Cloud review account through
App Store Connect's secure demo-account fields (email and password; sign-in
needs no one-time code). Do not put its credentials in this repository. The account must remain accessible throughout review and
must be able to exercise Cloud chat and web search. It is on the Free plan,
which every account gets, and a second, disposable account in the Notes is
the one to delete, so the demo account survives for a later review round.
Each must have a password set and must already hold an 18 and over decision
on the server (confirmed once
on the web at `/login/complete`, or in this build); if it does not, the
reviewer is asked **Your age** after sign-in and enters 18 or more.

**Age is checked before entry.** AGI is for people 18 and over
(since 2026-11-20). If the device has no current result and the app restores
an account with a current 18 and over decision, the app uses that account's
decision for the signed-in session. A device that recorded an age under 18
stays blocked. Without a current result, the age screen comes before
onboarding, Local Mode and Cloud sign-in. On iOS 26 and later, where
iOS offers age features, the app asks the Declared Age Range API
(`expo-age-range`) only whether the person is 18 or over
(`src/features/age-assurance/ageAssurance.ts`); an unavailable, declined or
inconclusive answer falls through to **Your age**: "This service is for
adults. You must be at least 18 years old to use it. Enter your age to
continue.", a number field and **Continue**. The device keeps the outcome
and the threshold, never the age, and does not ask again; a result stored
under the earlier 13 or 16 rule is not accepted. An age under 18 shows
**Age requirement** ("This device recorded an
age under 18. Only erasing AGI’s data on this device resets it.") on every
path, Local Mode included, with **Export this device’s data** and **Erase
this device’s data**, and, when signed in, **Sign out** and **Account data
and deletion** (`src/features/auth/components/AgeRefused.tsx`). There is no
minor-safe mode and no Parental Controls screen; Settings → **Account** → **Age** shows
only whether this device met the age.

For a signed-in account the app reads the server's decision on every launch
and every account change and reports the device's evidence to
`POST /api/eligibility`; AGI Cloud opens only when the server answers
confirmed. The server keeps only the decision
(`apps/web/db/neon/0425_adult_eligibility.sql`) and, without a current 18
and over decision, refuses Cloud chat, images, speech, live voice,
transcription, embeddings and device sign-in tokens
(`apps/web/lib/server/adult-eligibility-gate.ts`).

1. **Local Mode requires no account at all.** After the age step, tap through
   onboarding, and chat. This exercises the core product. Where iOS reports
   Apple Intelligence available (iOS 26 and later, turned on, model ready;
   `native/ios/AGIFoundationModels.swift`), onboarding uses the built-in
   system model without a download and offers **Continue**. Otherwise it
   offers **Download AGI Standard**, shown as a 2.5 GB download with Wi-Fi
   recommended (the catalog's default model,
   `packages/platform/local-llm/src/catalog.ts`); **Pick a different model**
   lists AGI Lite, 1.1 GB. Please allow the download to finish, or tap
   **Sign in to use Cloud** on that screen to skip it.
2. **AGI Cloud.** In the side menu or Settings, tap **Cloud** in the
   Local/Cloud switch. Sign-in is the app's own form,
   not a browser (`app/(auth)/login.tsx`,
   `src/features/auth/components/MobileSignIn.tsx`): **Email address**,
   **Continue**, then a password or an emailed code. Sign in with Apple sits
   beside Google and GitHub. Clerk's native sheet opens from **More sign-in
   options** (on the password step, **Forgot password or try another way**),
   or when a sign-in needs a step this form does not handle. An account that has not accepted the current Terms sees
   **Review the Terms for AGI Cloud** first. Then the app asks about AI
   providers (step 3); after **Allow** the chat opens. The demo account is
   on the Free plan, so no introduction to a paid feature opens on its own.
3. **Consent before AGI Cloud opens.** After sign-in and the Terms, and
   whenever a signed-in person taps **Cloud** in Local Mode, the app asks
   **Share with AI providers?**, names each provider, and offers **Details**,
   **Not now** and **Allow**. Without **Allow** the app cannot be in AGI
   Cloud: **Not now** keeps it in Local Mode, signed in, and tapping **Cloud**
   asks again (`src/features/chat/store/cloudModeDoor.ts`,
   `services/providerConsent.ts`). The permission belongs to the account that
   gave it; another account on the same device is asked itself. Without it the
   network chokepoint refuses every request to AGI Cloud except the signed-in
   account controls (Terms, account deletion and its status and cancellation,
   the identity check for deletion, data export), the controls a withdrawal
   needs, and a content report the person chooses to send
   (`lib/egressGuard.ts`). Messages, attachments, picture requests,
   the image editor and live voice check the permission again before they send
   (`services/llmGate.ts`,
   `src/features/chat/actions/mediaGenerationConsent.ts`,
   `src/features/voice/services/liveVoiceSession.ts`).
4. **Withdrawing it.** Settings → **Data controls** → **Privacy** → **Share with AI providers**,
   captioned "AGI Cloud needs this. Off keeps Local Mode." The switch shows in
   AGI Cloud, and in Local Mode while the account's permission is on. Turning
   it off withdraws the permission at once: the app returns to Local Mode and
   stays there, Ask from Siri is turned off, live voice and answers being
   written stop, and the account's active schedules and running tasks are
   paused, never cancelled. When there was something to pause, one line says
   what was paused or what could not be. Turning it on asks the same question
   (`src/features/settings/cloud-privacy/CloudProviderSharingGroup.tsx`).

## Why the app asks for each permission

Every permission, notifications included, is requested **on first use, from a
user action**, never on launch and never on screen mount
(`src/features/settings/permissions/registry.ts`). Notification permission is
requested only when the user taps **Turn on notifications** in Settings →
Notifications (`services/notifications.ts` → `enablePushNotifications`) or
**Allow Notifications** in Settings → General → Permissions → Notifications. Signing in to
AGI Cloud registers the device for push only when notifications are already
allowed, and never shows the prompt (`app/_layout.tsx`,
`services/notifications.ts` → `registerForPushNotifications`).
Declining any one of them leaves the rest of the app fully usable. Settings →
General → Permissions shows the current status of Microphone, Speech Recognition, Camera,
Photos & Files, Notifications, Calendar, Reminders and, on a device with Face
ID, Face ID (`src/features/settings/permissions/registry.ts`).

| Permission                                                 | Where it is used                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Camera (`NSCameraUsageDescription`)                        | Taking a photo to attach to a chat and scanning documents/text for on-device OCR.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Microphone (`NSMicrophoneUsageDescription`)                | Voice input in the chat composer, and live voice mode in an AGI Cloud chat: AGI Cloud sets up the WebRTC call with the voice provider, then the audio streams directly between the device and that provider (`src/features/voice/services/liveVoiceSession.ts`, `apps/web/app/api/voice/live/sessions/route.ts`, and the app's own Privacy, Data use & access screen, `src/features/settings/cloud-privacy/DataUseScreen.tsx`); the transcript is saved to that chat. Declared as Audio Data in the privacy manifest. |
| Speech Recognition (`NSSpeechRecognitionUsageDescription`) | Transcribing that voice input. Uses the on-device iOS Speech framework via `expo-speech-recognition` (`src/features/voice/services/voiceInput.ts`).                                                                                                                                                                                                                                                                                                                                                                   |
| Photo Library (`NSPhotoLibraryUsageDescription`)           | Choosing an existing image to attach to a chat.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Photo Library Add (`NSPhotoLibraryAddUsageDescription`)    | Saving an image the user chooses to save into the photo library (`services/fileCreation.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Face ID (`NSFaceIDUsageDescription`)                       | Optional app lock, opt-in from Settings → Safety (`src/features/auth/hooks/useBiometricGate.ts`). Off by default.                                                                                                                                                                                                                                                                                                                                                                                                     |
| Calendar / Reminders                                       | Optional. Calendar is read when the user asks about their schedule in a Cloud chat, and the events read (titles, times, places, notes) go to AGI Cloud and the model provider (`src/features/integrations/services/phoneDeviceSteps.ts`); an event is added only after the user confirms it in a chat. Reminders are only written, when the user creates or confirms one (`src/features/reminders/service.ts`); they are never read.                                                                                  |
| Translation (no permission prompt)                         | On-device translation through Apple's Translation framework (`native/ios/AGITranslate.swift`). No text is sent to a server.                                                                                                                                                                                                                                                                                                                                                                                           |
| Notifications                                              | Optional. A notice when a reply finishes while the app is in the background (`services/replyReadyNotice.ts`), and pushes from AGI Cloud about the account's replies, scheduled tasks and agent runs (`apps/web/lib/services/push-notification-service.ts`).                                                                                                                                                                                                                                                           |

The app does **not** link `expo-location` and requests no location permission.
The app contains no HealthKit code and requests no Health permission, the Apple
Health connector was removed in July 2026.

## Purchases: please read

**This version is free and has no in-app purchases. Nothing is sold in the app
and nothing in the app links to a purchase.**

One build-level value decides it: `src/features/billing/storePurchases.json` sets
`"nativePurchases": false`, and
`src/features/billing/nativePurchaseAvailability.ts` exports it as
`NATIVE_PURCHASES_AVAILABLE`, which every purchase path reads. It is fixed at
build time; no server response or over-the-air update can turn it on. With it
false:

- The app shows no purchase, upgrade, top-up, restore-purchases,
  compare-plans or contact-sales control, and no price.
- The app never opens a StoreKit connection.
  `src/features/billing/useMobileIap.ts` picks an inert implementation at build
  time, and `src/features/billing/mobileIapService.ts` refuses catalog and
  verify calls and never reads the App Store storefront, so the app never calls
  `/api/mobile/iap/*`.
- The purchase client library `expo-iap` (5.8.3, `package.json`) is still linked
  into the binary and its config plugin is still registered in `app.config.js`,
  so the StoreKit framework is present, but nothing calls it.
- On the server, the `/api/mobile/iap/*` routes (owner
  `apps/web/lib/server/mobile-iap-catalog.ts`) stay off unless the deployment
  sets `MOBILE_IAP_ENABLED`. This version never calls them either way.

What you will see under **Settings → Account → Plan**: a screen titled **Plan**
(`src/features/settings/cloud-billing/index.tsx`, the
`if (!NATIVE_PURCHASES_AVAILABLE)` branch) with:

- **Current plan**, and the renewal or end date if the plan has one.
- **Billing**, as plain text with no link, only for an account that already
  holds a paid plan: **Managed on the web**, **By your organization** (a
  workspace plan), **Included with your account** (a personal plan given without
  a purchase), or **Managed where you subscribed**. A Free-plan account gets no
  Billing row.
- **What your plan includes**, which lists the current plan's features only.
- **Usage**: on a paid plan, the account's usage read natively from the usage
  API; on the Free plan, a short explanation of how its limits reset, with no
  meters (`src/features/settings/cloud-usage/index.tsx`).
- **Help with your plan**, which opens the in-app support screen.

How a locked feature is presented: the chat sheet says the item "isn’t
included in your plan" (or that the plan's allowance is used up for now) and
offers **Close**, plus **Choose an open model** when the locked item is a
model, with no upgrade button, plan comparison or link
(`src/features/chat/components/PaywallBottomSheet.tsx`). A screen whose feature
the plan leaves out, such as Connectors on the Free plan, reads **Not on your
plan** and "Your current plan does not include this." (`src/lib/Capabilities.tsx`).
Server messages are shown without any sentence or alternative about upgrading,
pricing, access codes, the waitlist or credits (`services/failureCopy.ts`), and
server notices about billing are not shown. A model the plan does not include
is not listed in the model picker.

Paid plans exist for the AGI Cloud web product, but none is on sale: no plan
or credit can be bought in this app, on the web or anywhere else. The app
neither sells nor advertises plans, names no price, and has no link to a
purchase.

The demo account is on the Free plan, which every account gets, so
**Settings → Account → Plan** shows **Current plan** Free and no **Billing** row.
It needs no purchase setup: there are no sandbox purchases to make, no products
to load and nothing to restore.

Before submitting (operator step, not for the reviewer): do not attach in-app
purchase products to this version in App Store Connect. Selling in the app needs
`nativePurchases` set to `true`, a new build and a new review. The paid plans
that exist were given without a purchase, and an account that holds one gets
that plan's access after signing in here; keep the demo account on Free
(runbook D6).

## External links

This section identifies website, legal and support destinations in the
current mobile source. `openExternalUrl` (`lib/safeOpenURL.ts`) accepts only
reviewed HTTPS hosts; other link handlers are described separately below.

Pages on `agiworkforce.com` are opened through `src/platform/webContentPage.ts`.
`openWebContentPage` adds `from=mobile` to the address and opens the page in
the in-app Safari sheet. `openWebAccountPage` adds the same marker, opens only
`/settings/account` and `/settings/security`, and opens nothing for any other
address.

**A. Account destinations.** These account links render in this version:

| #   | Control                                                                                 | Opens                                                     | Call site                                                       | Who sees it                                                                                                    |
| --- | --------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A1  | **Continue** on the "Change your email" alert                                           | `agiworkforce.com/settings/account`                       | `src/features/settings/cloud-account/index.tsx`                 | Any signed-in Cloud account. Email change is not implemented in-app; the alert says so before it opens Safari. |
| A2  | **Advanced Account Security**, **Add or remove a sign-in method**, **Open Web account** | `agiworkforce.com/settings/security`, `/settings/account` | `src/features/settings/account-security/index.tsx`              | Any signed-in Cloud account. Opens in an in-app Safari sheet.                                                  |
| A3  | **Turn on** in the two-factor banner                                                    | `agiworkforce.com/settings/security`                      | `src/features/settings/account-security/WorkspaceMfaBanner.tsx` | A member of a workspace that requires two-factor authentication. In-app Safari sheet.                          |
| A4  | A security recommendation on the workspace administration screen                        | an `agiworkforce.com/workspace/*` admin page              | `src/features/team/WorkspaceAdministration.tsx`                 | A workspace administrator. In-app Safari sheet.                                                                |

No link in the app opens a page about pricing, billing, invoices, sales or
upgrades. The `agiworkforce.com` pages it opens carry `from=mobile`, which makes
the site leave out its pricing and contact-sales links; that website change
(`apps/web/lib/embedded-page.ts`) is live since 2026-11-21 (operator check, not
for the reviewer: that day production's `/terms` opened that way linked to
neither `/pricing` nor `/contact-sales`; the other embedded pages were not read,
so read them again before review).

**B. Non-billing destinations.** In the in-app Safari sheet, through
`openWebContentPage`: the sign-in and account-creation flows open Terms,
Privacy, data-use and acceptable-use pages on `agiworkforce.com`; the account
Terms confirmation also links to Terms and Privacy (`app/(auth)/login.tsx`,
`src/features/auth/components/MobileSignUp.tsx`). Settings → Data controls → Privacy links to
Privacy, Data rights requests and Terms
(`src/features/settings/cloud-privacy/index.tsx`). Settings → Customize → Personalization links its
custom-instructions helper to the acceptable-use page
(`src/features/settings/personalization/index.tsx`). The updated Terms notice
opens `/terms` (`services/termsNotice.ts`). The desktop-pairing safety
disclosure opens `agiworkforce.com/security`
(`src/features/companion/components/PairingRiskDisclosure.tsx`), but it is on
the Remote Control screen, which this version does not show. In Safari:
password recovery opens `agiworkforce.com/login`, whose password step offers
Forgot password, and account recovery opens `agiworkforce.com/recover`
(`app/(auth)/reset-password.tsx`); when the server refuses a locked or
suspended account, the alert's **Open on the web** opens the reset-password or
appeal page (`services/api.ts`).

**C. Opened in an in-app Safari sheet, not the browser.** The sheet is
`SFSafariViewController` presented as a page sheet (`lib/safeOpenURL.ts`), so
the person never leaves the app. Through `openWebContentPage`: the Settings header's help menu →
About opens `/privacy`, `/terms`, `/acceptable-use`, `/help` and `/status`
(`app/(app)/about.tsx`); the same menu opens the Help Center, Terms of Use and
Privacy Policy (`src/features/settings/index.tsx`); Settings → General → Permissions opens a help article
(`src/features/settings/permissions/index.tsx`); the first-run disclosure opens
`/privacy`, `/terms` and the India notice at `/privacy/india`
(`src/features/onboarding/components/FirstRunDisclosureModal.tsx`); the cloud
provider consent opens `/privacy` and the provider list at `/subprocessors`
(`src/features/settings/cloud-privacy/NamedProviderConsentModal.tsx`,
`services/providerConsent.ts`). A notification whose target has no screen in
the app opens its web page (`services/notifications.ts`). A link in assistant
output, and a map place or route card, also opens in the sheet and is never
auto-followed; a non-`http(s)` scheme requires a confirmation alert first
(`src/features/chat/components/MarkdownInline.tsx`,
`src/features/chat/components/InteractiveCardBlock.tsx`). **Open** on an
artifact the person has published opens its public page through
`openExternalUrl` (`src/features/chat/components/ArtifactFullScreen.tsx`).

**D. Not `agiworkforce.com`, or not a web page.** Settings → Customize → Connectors
authorizes a connector in an in-app authentication session
(`services/connectors.ts`, `authorizeConnectorInApp`). The Connect GitHub
button in the new cloud code session sheet runs the GitHub App install from the
app (`src/features/cloud-code/githubInstall.ts`). It first opens
`agiworkforce.com/github/connect`, which names the requesting AGI account before
GitHub, and always returns through the verified link
`https://agiworkforce.com/github/installed`: inside an authentication session on
iOS 17.4 and later, as a universal link in Safari on older iOS, and as a verified
App Link from a browser tab on Android. The app then names the GitHub account and
asks before linking it (`app/(app)/github/installed.tsx`). The legal screen
`app/legal/article-50.tsx` opens the EU AI Act text at
`artificialintelligenceact.eu`. A cloud task that asks the user to open a link
shows an **Open link** button for it
(`src/features/tasks/components/CloudRunInputForm.tsx`). The remaining
`Linking.openURL` targets are not web pages: `mailto:` to
`contact@agiworkforce.com`, the app's `SUPPORT_EMAIL`
(`src/features/support/contact.ts`; `app/(app)/about.tsx`,
`services/contentReport.ts`, `src/features/feedback/index.tsx`)
and to the account's own address for the desktop link
(`src/features/companion/components/DesktopSetupChecklistView.tsx`, also on
the Remote Control screen), an
`otpauth:` link to an authenticator app
(`src/features/settings/account-security/TwoFactorSection.tsx`), and the
iOS/Android device-settings intents.

**E. Present in source but not rendered in this version.** These controls
exist in the source for a build that sells through the App Store. None of them
renders while `NATIVE_PURCHASES_AVAILABLE` is `false`:

- `src/features/settings/cloud-billing/index.tsx`: **View invoices**
  (`agiworkforce.com/billing`), **Workspace administration**
  (`agiworkforce.com/settings/team`), **Manage on web** (the subscription-owner
  alert), **Help with a purchase** (`agiworkforce.com/help`), the Terms and
  Privacy links under the purchase list, and the Stripe billing-portal link,
  which is also dead behind `FEATURES.billing === false`. All of them are on the
  purchase screen, which this version never draws: Settings → Account → Plan
  returns the no-purchase screen described above first.
- `src/features/chat/components/PaywallBottomSheet.tsx`: **Contact Sales**
  (`agiworkforce.com/contact-sales`). The sheet draws no upgrade, plan or sales
  button while `NATIVE_PURCHASES_AVAILABLE` is `false`.
- `app/(app)/settings/workspace.tsx`: **Create on web** and **Open workspace
  settings on the web** (`agiworkforce.com/settings/team`). Both, like the web
  billing links above, require `useWebBillingLinksAllowed`
  (`src/features/billing/webBillingLinks.ts`) to read a US App Store storefront,
  and this version never reads the storefront.

If any remaining link is a problem under Guideline 3.1.1, please tell us which
one and we will remove or gate it.

## Account deletion

Required by Guideline 5.1.1(v). Deletion is requested in the app and needs no
support ticket. The Notes give a second, disposable account for testing it;
the demo account has to survive for any later review round. The identity check
asks a password account for its password again
(`src/features/auth/components/StepUpModal.tsx`).

In Cloud mode: Settings → **Account** → **Email** → **Danger Zone** →
**Delete Account** → confirmation alert → identity check →
`DELETE /api/user/delete-account`. From either mode, Settings → **Data
controls** → **Delete account** opens the same screen (after sign-in, if
signed out; if the app then asks **Share with AI providers?**, either answer
leads to the same screen). In Local Mode the **Danger Zone** shows **Check
deletion status**; tapping it asks AGI Cloud for the account's deletion status
without switching modes or asking about AI providers, and then shows **Delete
Account**, or **Cancel Account Deletion** when a deletion is scheduled.
Deletion, its cancellation and **Export Cloud Data** never need the permission
to share with AI providers (`lib/egressGuard.ts`). Sources:
`src/features/settings/cloud-account/index.tsx` (screen),
`src/features/settings/cloud-account/deleteAccountConfirmation.ts` (the
confirmation text) and `apps/web/app/api/user/delete-account/route.ts` (server).

What the request does:

- It schedules deletion of the AGI Cloud account and its cloud data and returns
  a cancellation deadline 24 hours later. The app shows the deadline and signs
  out. Signing back in before the deadline lets the person cancel it from the
  same screen.
- After the deadline a daily job ends any Stripe billing still live, erases the
  account's data and stored files, and deletes the sign-in identity, so erasure
  can finish later than the deadline. The scheduling receipt says this and does
  not claim that erasure is complete.
- Data under an active legal hold, and the records the privacy policy lists as
  kept after deletion (https://agiworkforce.com/privacy), are kept. The
  confirmation says so before the person confirms.
- On-device Local Mode data is not touched. It is cleared separately from
  Settings → Data controls, which also offers a full local export (chats,
  memory, settings, installed models) that runs entirely on the device.

A Free-plan account is scheduled straight away. A paid plan does not stop the
deletion either:

- **A paid plan that still renews, bought on the web.** Scheduling the deletion
  also sets the plan not to renew, so no renewal can charge after the account
  is gone. If the person undoes the deletion inside the window, the renewal is
  turned back on.
- **A paid plan that still renews, bought through Apple or Google** (an older
  store purchase; this version sells nothing). We cannot cancel it, so the
  deletion is scheduled and the receipt says that the store keeps billing until
  the person cancels there, with a link to the store's own subscription
  settings.
- **A paid plan already cancelled**: deletion is scheduled straight away.
- **A personal paid plan given without a purchase**, on an account with no web
  billing account: deletion is scheduled straight away. The plan ends when
  erasure runs, and nothing is charged or refunded. Its Plan screen shows
  **Billing: Included with your account**.

In every paid case the remaining paid time ends when erasure runs, and the
confirmation and the receipt both say that the unused time is not refunded.

When the server refuses, nothing is scheduled and the app shows the server's
reason:

- **A payment still being collected**: deletion is refused until it is settled.
- **A plan change already scheduled** on a web plan: the message asks the person
  to keep their current plan in Billing first.
- **A plan billed by invoice, or a plan with a web billing account whose
  purchase cannot be identified**: the message asks the person to contact
  support.
- **The only owner of a workspace**: the message names the workspace and asks
  for another owner or for the workspace to be deleted first.

## Privacy and data collection

- Local Mode uploads no chat content. The one thing Local Mode sends to AGI
  without a sign-in is a content report, and only after the person taps
  **Send** on it (see "Reporting AI-generated content"). Signed in, Local Mode
  also reaches AGI for account controls that carry no chat content: Terms,
  account deletion and its status and cancellation, the identity check for
  deletion, data export, and, when the person turns off sharing with AI
  providers, pausing their scheduled and running tasks and revoking Ask from
  Siri (`lib/egressGuard.ts`).
- In every mode, signed in or not, `expo-updates` asks Expo's update service
  for an update on each launch, sending Expo's per-install client ID and, after
  a failed launch, the launch error (`app.config.js` sets `updates.url` and no
  `checkAutomatically`). App Privacy declares this as Device ID and Crash Data;
  Expo does not link either to a person.
- Signing in to AGI Cloud collects, linked to the account and never for
  tracking: email address, name (if the sign-in method provides one), user ID,
  device ID (an app-generated install ID with the device name and OS version,
  sent on every active session to list the device in the account), the content
  of Cloud chats (text, live-voice audio, attached photos and files, and the
  calendar events a chat reads), chat search queries (Search History), the
  support tickets and feedback the user writes (Customer Support) and the
  diagnostics a support ticket attaches unless the person turns that off (Other
  Diagnostic Data), all for app functionality; and product interaction, for
  analytics, governed by the **Product analytics** switch in Settings → Data controls → Privacy
  (`src/features/settings/cloud-privacy/ProductAnalyticsConsentGroup.tsx`).
- Besides AGI's hosts, the device talks to Clerk for sign-in, Apple's push
  service, Expo for update checks, and, in live voice, the voice provider
  directly.
- `NSPrivacyTracking` is `false`. The app contains no IDFA/AdSupport code, no
  ad SDK, and no cross-app tracking.
- The privacy manifest is generated from `ios.privacyManifests` in
  `app.config.js`; the submission copy is `store-listing/ios/PrivacyInfo.xcprivacy`.
- Privacy policy: https://agiworkforce.com/privacy

## AI content disclosure

Three separate mechanisms, described exactly so you can check each one:

- **First run** shows a blocking disclosure, "Before you start", before the
  app is usable. It states "You are chatting with an AI, and it can make
  mistakes.", says what Local Mode and AGI Cloud collect, and links to the
  Privacy Policy and the India DPDP notice. **Why we show this** expands the EU
  AI Act Article 50(1) text verbatim
  (`src/features/onboarding/components/FirstRunDisclosureModal.tsx`, copy from
  `composeShortFirstRunDisclosure` in
  `packages/contracts/compliance/src/article50-disclosure.ts`). Acceptance is
  recorded against a hash of the copy (`recordDisclosureAcceptance`).
- **Every completed assistant turn that records its model** carries a
  provenance footer naming its source: "AGI Cloud · <model name>" (or "AGI
  Cloud" alone when the model is not known), or "Local Mode · <model name>" for
  on-device inference. The turn's role label is the model name or "AGI", never a
  person's name (`src/features/chat/components/ProvenanceFooter.tsx`, rendered
  from `getProvenance` in `src/features/chat/components/MessageBubble.tsx`). The
  footer names the system rather than printing the literal words "AI-generated".
- **The Data controls export** (Settings → Data controls → Export Local Data)
  wraps each conversation transcript in a machine-readable Article 50(2)
  provenance marker naming the provider and model
  (`buildMarkedTranscript` in `services/dsarExport.ts`). The ordinary conversation export and share
  in the chat screen, PDF, plain text, Markdown, copy-to-clipboard
  (`services/fileCreation.ts`), carries role labels only and does **not** add
  that marker. We state the difference here rather than let the export marking be
  read wider than the code supports.

We do not claim full compliance with India's DPDP Act 2023. The itemised notice
is published at https://agiworkforce.com/privacy/india, consent withdrawal and
the export/delete controls described above are implemented, and the obligations
we have not met, verifiable parental consent under s.9, notice in Eighth
Schedule languages under s.6(4), and India data residency, are listed at
https://agiworkforce.com/trust.

## Reporting AI-generated content

Filtering comes before reporting. AGI Cloud screens each message before any
model runs and refuses one that breaks the usage policy (`moderateManagedPrompt`
in `apps/web/lib/moderation/index.ts`, called from
`apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`); image
requests and generated images have their own checks
(`apps/web/lib/moderation/image-request-classifier.ts`,
`apps/web/lib/moderation/output-moderation.ts`). Settings → **Safety** → **Reduce sensitive content** adds a stricter filter, "Filters
clearly explicit and harmful requests in Local and Cloud chats."
(`src/features/settings/safety-security/index.tsx`).

Anything the AI produced can be reported from the app; in Local Mode no
account is needed:

- **A finished answer**: **Report…** in the menu that the three-dot button
  under the answer opens (VoiceOver: **More message actions**), and in the same
  menu on a long press (`src/features/chat/components/MessageBubble.tsx`).
- **A generated image**: a Report control in its full-screen viewer
  (`src/features/chat/components/ImageFullScreen.tsx`).
- **A research report or an artifact preview**: a Report control in its header
  (`src/features/research/ReportsScreen.tsx`, `src/features/artifacts/index.tsx`).
- **An item shared with the person**: its own **Report**
  (`src/features/shared-with-you/SharedItemSafetyActions.tsx`).

Each opens one report sheet with six categories and an optional note
(`src/features/chat/components/ReportFlagButton.tsx`). `services/contentReport.ts`
saves the report on the device first, then sends it to
`POST /api/mobile/content-report` (`apps/web/app/api/mobile/content-report/route.ts`).
In Local Mode the egress guard blocks that send, and the sheet asks **Send this
report to AGI?**: only a tap on **Send** lets that one report through
(`consentedReport` in `lib/egressGuard.ts`). Otherwise the report stays on the
device and the sheet says "Saved on this device. Nothing was sent." **Email
support instead** hands it to the mail app.

## Export compliance

Operator facts, not for the reviewer. `ITSAppUsesNonExemptEncryption` is
`false` in `Info.plist`, and whether that answer stands is open for the owner
and counsel. From the operating system: TLS via URLSession, the Keychain via
`expo-secure-store`, `SecRandomCopyBytes` via `expo-crypto`, and SQLCipher
compiled against Apple CommonCrypto (`-DSQLCIPHER_CRYPTO_CC`). Not from the
operating system: `react-native-mmkv` compiles MMKV's own OpenSSL-derived AES
(AES-128 in CFB mode) into the app to encrypt the local chat store
(`lib/mmkv.ts`), and `react-native-webrtc` links the JitsiWebRTC framework,
which contains BoringSSL and secures live voice media. All of these are
industry-standard algorithms; none is proprietary. Apple's export compliance
documentation says an industry-standard algorithm not provided within the
Apple operating system needs a French encryption declaration uploaded in App
Store Connect when the app is distributed in France, which is in the
availability list.

## Contact

- App Review contact: `review@agiworkforce.com`
- User support: `contact@agiworkforce.com` / https://agiworkforce.com/support
