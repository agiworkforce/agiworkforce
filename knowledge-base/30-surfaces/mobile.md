---
id: 'SURF-mobile'
type: 'surface'
title: 'mobile app'
basis: 'code inspection, project documents and the verification records of 2026-11-30 to 2026-12-05'
second_reader: 'not challenged'
last_reviewed: '2026-12-13'
revision: 'main after PR 742, 2026-12-26'
corrected_on: '2026-12-26'
---

# mobile app

The mobile app (surface:mobile) is an Expo and React Native client for iOS and Android under apps/mobile. It chats with on-device models in Local mode with no sign-in, and with AGI Cloud after Clerk sign-in and consent. It has no own-key mode. It is not published: the release registry and the web surface-status file both say "Coming soon", and no store listing has been verified. Native purchases are off, so the build sells nothing.

On 2026-12-26 the feature flags, purchase switch, release registry, permissions, Fast mode and versions were read again against main. The rest was last read on 2026-12-13 or earlier.

Labels in the tables below follow `knowledge-base/00-start/evidence-and-status.md`: **executed** (seen in a real run), **code** (read, not run), **requirement**, **inferred**, **unknown**.

## Not done or not verified

| Item                                                                                                          | Why it matters                                                                                  | Where it is tracked                                                                       |
| ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| No store build has been seen running from a store channel; no `v-mobile-*` tag exists; the release workflow has 0 runs | Nothing here is "seen in production". Every Free record is a simulator or emulator on a local server | `mobileReleaseState.json`; `docs/work/engineering-org/wave-01-discovery.md` (read 2026-12-05) |
| The new-customer journey is seen by hand on iOS simulators and Android emulators only (2026-12-13 readiness run) | No real iPhone, iPad or Android phone, no TestFlight or Play build; speech untested (no microphone on the test Mac) | `audit/live-check/mobile-production-readiness-2026-12-13.md`; `verification-records.jsonl` records dated 2026-12-13 |
| Cloud on iPad never exercised; Android Cloud exercised on an emulator 2026-12-13 (sign-up, chat, projects, Library, sign-out) | iPad layout fixes of 2026-12-13 are in code only; the simulator tool had no access to the iPad simulator | MOBILE-IPAD-NOT-EXERCISED-01 (High); `audit/live-check/mobile-ipad-gaps-2026-12-03.md` |
| Free Cloud model picker answered "Could not check Free models" on the local server                            | The server answered 503; the cause (no key-value store or router key locally) is not confirmed | `verification-records.jsonl` S81.02 (partial)                                             |
| Whether the Upgrade-only rule for Free usage applies to a build that sells nothing                            | Founder decision; the build shows plan and reset time, no Upgrade                               | Open question 14, `audit/decisions/open-questions.md`                                     |
| 21 phone features built on 2026-11-13 were checked by unit tests and typecheck only                           | Not seen on a device or server                                                                  | `audit/live-check/mobile-feature-gaps-2026-11-13.md` (Status Open)                        |
| Export-compliance basis says all cryptography is Apple-provided, but WebRTC and MMKV carry their own          | A wrong answer in App Store Connect is a submission risk                                        | MOBILE-EXPORT-COMPLIANCE-WEBRTC-01 (High)                                                 |
| Account and push lifecycle defects (four High): source changes made, all four still open                       | Logout, Siri token, local wipe and push revocation ordering                                     | See Known defects                                                                         |
| No Android store screenshot has been captured                                                                 | The Play listing has no phone frames                                                            | `audit/blockers/36-android-store-screenshots.md`                                          |
| Play and App Review state is second-hand                                                                      | The wave 1 report says Android was rejected by Play on 2026-11-26 and the iOS submission to App Review was in progress on 2026-12-04; whether it was submitted is unknown. Neither console was read for this page | `docs/work/engineering-org/wave-01-discovery.md`, Six-surface readiness |

## What it is and who uses it

**Purpose.** AGI Mobile is the phone client of AGI Workforce. The name under the icon is "AGI Mobile" (`apps/mobile/app.config.js`, `APP_DISPLAY_NAME`) [code]. Bundle id and Android package are both `com.agiworkforce.app` (`app.config.js`) [code].

**Users** [code, inferred]:

- People who want private chat on the phone itself (Local mode, the default). No account is needed after the age gate and onboarding (`src/features/auth/services/rootRouting.ts`, `resolveRootRedirect`).
- Signed-in people who switch to Cloud to use AGI-managed models, projects, sync, tasks, connectors, schedules and Code sessions. Free and paid accounts both can; the plan decides which cloud models and limits apply (`lib/models.ts`, `getCloudModelsForTier`; `src/features/billing/store.ts` reads /api/me).

**Product role.** `docs/product/suite.md` says Mobile ships a small Local LLM default and Free Cloud after sign-in, with clear privacy labels, and must not expose BYOK in v1 [requirement].

**Status in one line.** Implemented in code, unpublished in stores, no store build seen running. The 2026-12-13 readiness run drove the new-customer journey by hand on iOS simulators (Release-configuration build) and Android emulators against a local server; its per-platform verdict and open items are in `audit/live-check/mobile-production-readiness-2026-12-13.md`.

## How it is built

| Layer              | What                                                                                                                                                                  | Basis                                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Framework          | Expo SDK 57 (`expo ~57.0.34`), React Native 0.86.3, React 19.3.0, TypeScript 5.9.3, package version 0.0.1                                                              | [code] `apps/mobile/package.json`                                                                        |
| Routing            | Expo Router, file-based routes in `app/`; a Drawer shell in `app/(app)/_layout.tsx`                                                                                   | [code]                                                                                                   |
| Styling            | NativeWind and Tailwind; tokens from `@agiworkforce/design-tokens`                                                                                                    | [code] package.json                                                                                      |
| State              | Zustand stores persisted in MMKV (encryption key in SecureStore)                                                                                                      | [code] `lib/mmkv.ts`                                                                                     |
| Local database     | expo-sqlite `agi_mobile.db` with a SQLCipher key held in SecureStore                                                                                                  | [code] `storage/db.ts`                                                                                   |
| Auth               | Clerk (`@clerk/expo ~4.10.1`), native AuthView, Apple, Google and GitHub providers                                                                                    | [code] `src/integrations/clerk.ts`, `app/(auth)/login.tsx`                                               |
| On-device models   | iOS system model (`AGIFoundationModels` native module), Android AICore, plus downloadable models run by react-native-executorch or llama.rn                           | [code] `packages/platform/local-llm/src/tier1.ts`; package.json                                          |
| Cloud chat         | HTTPS streaming to `POST /api/llm/v1/chat/completions` (`apps/mobile/services/streaming.ts`); Free-quota models use `/api/models/free-quota/completions` (same file)  | [code] `packages/contracts/cloud-contracts/src/free-quota-paths.ts`                                    |
| Native projects    | Generated by prebuild and gitignored; changes go through config plugins in `native/`                                                                                  | [requirement] `apps/mobile/README.md`; AGENTS.md section 5                                               |
| Build service      | EAS Build, profiles development, preview, preview-simulator, beta, production; `appVersionSource: remote`; preview (and preview-simulator, which extends it), beta and production auto-increment (`eas.json`)                        | [code] `apps/mobile/eas.json`                                                                            |

**Boundary enforcement.** Calls that can reach our servers go through `guardedFetch` in `lib/egressGuard.ts`. In Local mode it blocks our cloud hosts (`EgressBlockedError`) except named account and withdrawal controls; in Cloud mode hosts are allowed only while a current permission to share with AI providers exists (`managedCloudOpen()`, `egressGuard.ts`) [code]. TLS pinning is prepared and switched off: `PINNING_ROLLOUT` in `lib/pinning.ts` is `report-only`, so `native/withAGITlsPinning.cjs` puts no pins in a build and `check:tls-pins` watches the pin list [code].

## Folder map and entry points

**Entry chain.** `index.ts` imports its polyfills file, initialises ExecuTorch with the Expo resource fetcher, then loads `expo-router/entry`. `app/_layout.tsx` mounts ClerkProvider, the app-mode door, the cloud sync loop, notifications, the biometric lock and the root redirect. `app/index.tsx` sends the person to the age gate, onboarding or `/(app)` [code].

| Path (under apps/mobile)             | Holds                                                                                                                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/(app)`                          | Main shell: tabs, chat, chats, projects, artifacts, library, voice, camera, scan, translate, study, schedules, tasks, connectors, skills, plugins, agents, companion, cloud-code, models, search, settings |
| `app/(auth)`, `app/(public)`         | login and reset-password; age-gate and onboarding                                                                                                                                                        |
| `app/legal`                          | Legal pages, including Article 50                                                                                                                                                                        |
| `apps/mobile/src/features/`                     | Feature folders: auth, chat, billing, model-picker, age-assurance, release-state, rollout, waitlist, voice, memory, projects, settings, companion, siri, share-preview, study, and others |
| `src/integrations`, `src/lib`        | clerk.ts, universalLinks.ts, controlAckTracker.ts; `runtimeMode.ts` (fail-closed dev or release classification)                                                                                          |
| `services/`, `storage/`, `stores/`   | Device services (api, streaming, cloudSyncEngine, modelDownload, executorchModels, llmGate, providerConsent, notifications); SQLite repositories; Zustand stores                                          |
| `lib/`, `native/`, `components/`     | egressGuard, pinning, mmkv, sendQueue, constants, v1FeatureFlags; config plugins; UI primitives                                                                                                          |
| `__tests__/`                         | Shared tests, plus tests beside features                                                                                                                                        |
| `store-listing/`                     | LISTING-METADATA-IOS.json, LISTING-METADATA-ANDROID.json, REVIEWER-NOTES for each, `apps/mobile/store-listing/android/data-safety.json`, `apps/mobile/store-listing/ios/PrivacyInfo.xcprivacy`, `apps/mobile/store-listing/screenshots/RUNBOOK.md` (no committed frames)                |
| `app.config.js`, `eas.json`          | Expo config and EAS profiles                                                                                                                                                                             |

**Key switches** [code]. `lib/v1FeatureFlags.ts` FEATURES: `cloudChat`, `auth`, `projects`, `schedules`, `connectors`, `skills`, `cloudTasks`, `webSearch`, `research`, `imageGen` and `codeExecution` are true; `billing`, `dispatch`, `companion`, `videoGen`, `bankLinking`, `pluginMarketplaceAdmin`, `appLanguage` and `linkBrowser` are false. `app.config.js` reads `dispatch` and `companion` to decide background tasks and pairing links. Plan gating of a true flag happens on the server, not in this file [inferred].

**Settings home.** `src/features/settings/index.tsx` draws a short list under a search field and the Local and Cloud switch (decision `D-2026-12-04-02`). Cloud, signed in: Account (small photo and name), Switch account (the active email, opens the device account list), Customize, General, Notifications, Voice, Safety, Security and login, Code, Storage, Data controls, Log out. Local: Profile in place of the two account rows, no Security and login, Log out only while an account is signed in. The header info button opens a menu: Help Center, Privacy Center (the in-app Privacy page), Terms of Service, Privacy Policy, the feedback screen, Export diagnostics (asks before sharing) and About with the version. What moved down one level: the Account page (`settings/account`) holds Account details (the row shows the email address; sessions, sync, export, log out and deletion), Plan, Usage, Age and Workspace; Customize holds Personalization, Memory, Capabilities, Device Integrations, Media and, in Cloud, Reflect, skills, Connectors and Agents; General holds Appearance, Accent color, Quick Access, Time and focus and Permissions; Safety holds the content safeguards and App Lock; Data controls holds Privacy, and in Cloud Shared Links and Archived chats. Settings search still finds every page by its old name (`src/features/search/mobileDestinations.ts`, `settingsSearchEntries.ts`); a page only Settings search offers is marked `settingsSearchOnly`. Customize is classified as a device destination, so it opens in Local with only its account-free rows [code].

## Sign-in and gates

| Claim                                                                                                                                                                      | Level | Source                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------------- |
| Clerk is the provider; preview and production builds throw unless the publishable key starts with the live prefix                                                          | code  | `src/integrations/clerk.ts`; `app.config.js`                                      |
| Beta and production EAS profiles set the providers `google,github,apple`                                                                                                   | code  | `eas.json`                                                                   |
| On iOS the app shows all third-party providers together with Sign in with Apple, or none (App Store rule 4.8)                                                              | code  | `src/features/auth/services/loginProviders.ts`                                          |
| Email and code sign-in, provider-sharing consent and sign-out worked on a Free account on an iOS simulator against a local server                                           | executed | S3.01, S86.09; Apple, Google and passkey sign-in not exercised                       |
| Every person without a confirmed age passes the age gate first, Local mode included. `isAgeGateConfirmed` is true for a confirmed device or a required status with an account confirmation | code  | `rootRouting.ts`; `ageGate.ts`; `__tests__/age-gate-guards-cloud-not-local.test.ts` (titled "Local Mode included") |
| Cloud needs, in order, the age gate, accepted Terms, adult eligibility and a provider-sharing consent                                                                      | code  | `ageGate.ts`, `termsAcceptanceStore`, `adultEligibilityStore`, `apps/mobile/services/providerConsent.ts` |
| A session that ends while Cloud was active owes a sign-in; optional biometric lock; a second account on one device                                                         | code  | `endedSession.ts`; `useBiometricGate`; accounts feature                                 |
| 18+ on every surface, mobile included, with the decision held by the server and no birth date kept                                                                       | requirement | R-08, `docs/decisions/2026-11-28-recorded-founder-instructions.md`                   |

## Modes: Local, own key, Cloud

The persisted mode is only `'local' | 'cloud'` (`src/features/chat/store/appModeStore.ts`), default `'local'` [code].

| Mode           | Supported?   | Who                                                       | Where it runs                                                                                                                         | Basis                                                                                                                      |
| -------------- | ------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| mode:local     | Yes, default | Anyone past the age gate and onboarding; no account       | On the phone: system model or a downloaded model. Chats in encrypted SQLite and MMKV. Model files download from a public model host    | [code] `tier1.ts`, `catalog.ts`, `storage/db.ts`                                                                            |
| mode:own-key   | Not exposed  | Nobody                                                    | No provider-key screen exists. The only API-key sheet is for connectors. `byokKeys` is accepted and never consulted                   | [code] `apps/mobile/services/remoteChatGate.ts`; [requirement] `docs/product/suite.md`                                          |
| mode:cloud     | Yes, gated   | Signed-in Clerk users with age, Terms and sharing consent | AGI servers                                                                                                                           | [code] `cloudModeDoor.ts`; `streaming.ts`                                                                            |

**Switch rule.** Every write to the mode store passes `admitAppMode`: Cloud is admitted only while a current provider-sharing consent exists; otherwise the app stays Local and starts the consent flow (`cloudModeDoor.ts`). Withdrawing consent returns the app to Local [code].

## Free behaviour on a build that sells nothing

`nativePurchases` is `false` in `src/features/billing/storePurchases.json`, read by `app.config.js`, `nativePurchaseAvailability.ts` and the store-listing scripts. The app shows no purchase, upgrade, top-up or restore control, never opens a store connection, and the Android manifest drops the Play Billing permission (`app.config.js`). `FEATURES.billing` is also false. Both listing files declare no in-app purchases (`LISTING-METADATA-IOS.json`, `LISTING-METADATA-ANDROID.json`). Changing the switch needs a new store build and review; an over-the-air update or the server cannot flip it [code]. Screens branch on it (`NATIVE_PURCHASES_AVAILABLE` in settings workspace, remote control, profile, schedules) so a locked feature names no purchase path [code].

| Claim                                                                                                                                                                                                       | Level                                                    | Source                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A Free account in Cloud mode got a streamed reply from the Free-quota Anthropic model named in record S17.02 through `/api/llm/v1/chat/completions` (200, provider anthropic), with partial text and Stop mid-stream, and the turns stored server-side | executed (iOS 26.5 simulator, local server)              | S17.02                                                                                       |
| After terminate and relaunch the app stayed signed in and in Cloud, and the chat reopened with both turns                                                                                                   | executed (same setup)                                    | S5.10                                                                                        |
| With the Free window full, a Cloud turn is refused (429, no provider call) with "You have reached the free usage limit on your account. Try again in about 5 hours. Local mode keeps working." and a "Resets in" notice with "Notify me when it resets"; no meter, percent, credits or Upgrade | executed (same setup); lift at reset not exercised       | S10.28; `docs/product/commercial.md`, Free Plan; D-2026-12-01-06                             |
| Settings, Account, Usage on Free reads "Free plan" and "Usage resets every 24 hours, week and month, and varies by model and task.", with no meters and no Upgrade. This does not meet the Upgrade-only rule (D-2026-12-02-06) as written | executed, outcome partial (same setup)                   | S4.39; `src/features/settings/plans/usageResetLine.ts`; open question 14                     |
| The reset line is computed from the plan's own windows; Free's short window is a day, paid plans' five hours                                                                                               | code                                                     | `usageResetLine.ts`; `MANAGED_USAGE_LIMITS` in `packages/contracts/types`               |
| The Free Cloud picker listed three models, the default being a GPT model, and read "Could not check Free models" because `GET /api/models/free-quota` answered 503 locally                                    | executed, outcome partial; cause not confirmed           | S81.02                                                                                       |
| Log Out asks "Log out of AGI Cloud on this device?", then the app is Local and lists no Cloud chats                                                                                                          | executed (same setup)                                    | S86.09                                                                                       |
| Library still shows storage and download meters to Free (seen again 2026-12-06); D-2026-12-02-06 says no meters, and desktop and web now hide them                                                                                                                        | code; seen 2026-12-06                         | MOBILE-FREE-LIBRARY-QUOTA-UX-01                                                              |
| Local chat has no plan check in the route or egress path; `mapBillingPlanToUIPlan` maps free, byok and local-only to the local UI tier                                                                | code                                                     | `tierGuard.ts`                                                                               |

**How these records were made (limits of the instrument).** One iPhone 17 Pro Max simulator on iOS 26.5; a debug Expo dev client binary built 2026-11-19 with simulator entitlements; JavaScript bundled by Metro from a working tree that was not clean; a local compiled web server on a local database copy with provider keys blanked, so no provider call was paid; a Clerk development instance and a seeded Free account. Steps were driven by firing the app's own handlers through Metro's inspector, with native alerts captured in JavaScript, so no hardware tap or keyboard was exercised. The app was confirmed by `lsof` to reach only the local server and Clerk. This is not a store build and not production [from the record limitations].

**Open question 14 (founder).** R-05 says a Free usage screen shows only Upgrade. A build that sells nothing cannot show one. The code and `docs/product/commercial.md` currently show plan and reset time with no Upgrade; the answer decides whether that stays or the screen changes.

**Free versus subscribed in Cloud.** The tier store starts every account at Free, then `/api/me` confirms the plan (`apps/mobile/src/features/billing/store.ts`, `planCheck.ts`). The cloud model list is filtered by tier for surface `mobile/cloud-chat` (`lib/models.ts`). Free-quota models come from a catalogue endpoint (`apps/mobile/src/features/model-picker/freeQuotaCatalogue.ts`). Limits and entitlements are the server's; the phone reads `/api/usage` and `/api/usage/limits`. Plan numbers live in `packages/contracts/types/src/managed-usage-limits.ts` and `billing-catalog.ts`; no model IDs are written here [code].

## Permissions the phone asks for

Purpose texts and plugins are in `apps/mobile/app.config.js`; the settings page that lists their state is `src/features/settings/permissions/registry.ts` [code].

| Permission               | Used for                                                           |
| ------------------------ | ------------------------------------------------------------------ |
| Camera                   | Scanning documents, attaching photos                               |
| Microphone, speech       | Voice input and voice conversations                                |
| Photos                   | Attaching picked photos; saving images the person chooses to save  |
| Calendars, reminders     | Answering about the schedule; adding entries the person confirms   |
| Face ID or fingerprint   | App Lock                                                           |
| Notifications            | Replies and finished work                                          |

Location, contacts and health data are not requested. Android keeps other permissions out with `blockedPermissions`, the billing one included while nothing is sold. The oldest Android the build supports is `minSdkVersion` in the same file. iPad is supported in the build and not yet exercised (MOBILE-IPAD-NOT-EXERCISED-01) [code].

## Shared code

Files under `app`, `src`, `services`, `stores`, `lib`, `components`, `storage` and `hooks` that import the package on 2026-12-05 (count again with `grep -rlE "from '@agiworkforce/<name>(/|')"`) [code]:

| Package                                          | Files | Used for                                                               |
| ------------------------------------------------ | ----- | ---------------------------------------------------------------------- |
| @agiworkforce/types                              | 342   | Contracts, plan tiers, model catalog accessors, product names          |
| @agiworkforce/cloud-contracts                    | 245   | Wire shapes and paths for the web API                                  |
| @agiworkforce/unified-chat                       | 82    | Shared chat UI and logic, also used by desktop, web, Chrome and VS Code |
| @agiworkforce/utils                              | 48    | Helpers                                                                |
| @agiworkforce/client-runtime                     | 25    | Auth provider list, shared client runtime                              |
| @agiworkforce/artifacts                          | 20    | Artifact handling                                                      |
| @agiworkforce/local-llm                          | 14    | On-device catalog, capability probe, tiers                             |
| @agiworkforce/compliance                         | 10    | LLM gate, Article 50 disclosure, routing consent ledger                |
| design-tokens, i18n, sync, routing               | 2 to 6 | Tokens, languages, sync, routing                                      |

`@agiworkforce/provider-runtime` is declared in package.json and imported nowhere in these folders; mobile does not call inference providers directly [code, inferred]. Mobile also keeps its own chat feature in `src/features/chat` beside `unified-chat`, so behaviour can drift; whether it duplicates the shared engine was not traced [unknown].

Server endpoints used (path literals): /api/me, /api/usage*, /api/llm/v1/chat/completions, /api/models/free-quota/completions, /api/mobile/push-token, /api/mobile/content-report, /api/mobile/age-assurance/app-transaction, /api/mobile/iap/catalog, /api/artifacts/publish, /api/uploads/presign, /api/memory, /api/schedules, /api/study/sessions [code]. Web routes dedicated to mobile are under `apps/web/app/api/mobile`: age-assurance, agent-status, content-report, feedback, iap, intent, intent-token, push-token [code].

## Build, run and test

Commands come from `apps/mobile/README.md`, package.json and `docs/agent-context/commands.json`. None were run for this page [unknown as executed].

| Task                  | Command                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Dev server            | `pnpm --filter @agiworkforce/mobile dev`                                                                         |
| Run iOS or Android    | `pnpm --filter @agiworkforce/mobile ios` or `android`                                                            |
| Typecheck, lint       | `pnpm --filter @agiworkforce/mobile typecheck`; `lint` (max-warnings 0)                                          |
| Tests                 | `pnpm --filter @agiworkforce/mobile test`: Node script tests, then Jest in shards (`apps/mobile/scripts/run-jest-shards.mjs`) |
| Detox smoke (iOS sim) | `pnpm --filter @agiworkforce/mobile test:e2e:ios:ci`                                                             |
| EAS builds            | `build:dev`, `build:preview`, `build:prod`                                                                       |
| Guards                | `check:expo-deps`, `check:tls-pins`; from the root `pnpm check:no-hex-mobile`, `pnpm check:mobile-hygiene`        |

Native on-device models need a development or release build; Expo Go cannot run the app because of llama.rn, ExecuTorch, WebRTC and MMKV [inferred]. Heavy jobs go through `scripts/dev/heavy-job.sh` (AGENTS.md section 12). Listing limits are asserted by `__tests__/ios-store-submission-config.test.ts`; the registry and the web label by `__tests__/mobile-release-state.test.ts` [code]. CI runs mobile through `pnpm test:affected --filter=@agiworkforce/mobile` and an iOS simulator end-to-end job; there is no Android end-to-end job (MOBILE-ANDROID-E2E-ABSENT-01) [code].

## Release state

| Claim                                                                                                                                                                                                                                  | Level                              | Source                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| The registry says `released: false`, `statusLabel: Coming soon`, maturity experimental, channel nightly, availability unavailable; Apple and Google are both `unpublished` with `listingId: null`; it is the only place that may state a store listing | code                               | `apps/mobile/src/features/release-state/mobileReleaseState.json`                                     |
| The web label agrees: `mobile: COMING_SOON_LABEL` and the mobile download action has `onNotifyList: true`; a test asserts the two agree and that no `v-mobile-*` tag exists                                       | code                               | `apps/web/lib/surface-status.ts`; `__tests__/mobile-release-state.test.ts`                           |
| No `v-mobile-*` tag exists in this checkout                                                                                                                                                                                            | executed (`git tag -l`, 2026-12-05) | repository                                                                                          |
| `release-mobile.yml` (tags `v-mobile-*` or manual dispatch with a protected-environment publish step) has had 0 runs                                                                                                                    | executed (GitHub API read of 2026-12-04, second-hand) | `docs/work/engineering-org/wave-01-discovery.md`                           |
| A production Android bundle (version 13) was installed from test-signed splits on Android emulators: API 34 reached the age screen online and offline with empty crash logs; API 36 passed the release smoke and reached Start chatting | executed (2026-11-30, emulator)    | `verification-records.jsonl` the `android-smoke.sh` release script record, `LaunchSplashRelease.test.tsx` |
| Play delivery, a Play-signed install, a reviewer device and Cloud on Android were not exercised                                                                                                                                         | unknown                            | same records, limitations                                                                           |
| Store listing files are submission drafts, not evidence of a live listing                                                                                                                                                              | code                               | `store-listing/`; registry `evidence` fields                                                        |
| Store status reported elsewhere: iOS 0.0.1 submission to App Review in progress on 2026-12-04 (PR #644, open and unmerged), whether it was submitted is unknown; Android rejected by Play on 2026-11-26 with a fix on another branch                                              | unknown (second-hand, not re-read) | `docs/work/engineering-org/wave-01-discovery.md`; `audit/live-check/ios-app-review-readiness-2026-12-03.md` |
| Release machinery in the repo: verifiers under `scripts/release/` (store listings, privacy declarations, associations, IPA check, bundle scan, preflight) and runbooks `mobile-store-first-release.md`, `mobile-store-products.md`, `mobile-eas-signing.md` | code                               | `apps/mobile/scripts/release/`; `docs/runbooks/`                                                    |
| Native purchases are off; selling later also needs the server side in `docs/runbooks/mobile-store-products.md`                                                                                                                         | code                               | `storePurchases.json`                                                                               |

**Build identity.** Package version `0.0.1`; EAS `appVersionSource` is remote; preview, preview-simulator, beta and production auto-increment [code].

**Founder-only steps.** Store submission, listing publication and any owner steps (agreements, accounts, review account) are founder actions: see `docs/runbooks/mobile-store-first-release.md` and `audit/decisions/founder-actions.md`. This page does not submit anything.

## Differences from the unified experience

| Area                       | Mobile                                                                                                                                                                                       | Basis                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Modes                      | Local and Cloud only; no own-key mode                                                                                                                                                        | [code] [requirement]                                                                        |
| Purchases                  | None in the app (`nativePurchases: false`). Paid upgrades on Web are waitlist or access-code gated, and nobody can buy a plan before 2027-01-01 (D-2026-12-01-06)                                                                                                                                                 | [code] `storePurchases.json`; `docs/product/suite.md`                                  |
| Code and computer tools    | Absent: terminal, git, working directory, local MCP, plugin install, browser automation, desktop automation, file system, local code run                                                      | [code] `docs/product/surface-feature-matrix.md` capability table                            |
| Study mode                 | A study route and screen exist (`app/(app)/study.tsx`, `src/features/study/StudyScreen.tsx`)                                              | [code]                       |
| Council                    | The phone picks a council (default, ready-made or saved), shows who sits in it and the estimate, starts it, follows it while the chat is on screen, answers its holds, shows its report and asks before going on over an answer. A start that gets no answer keeps the chat, and Retry asks for the same council; a text that outgrew the estimate is asked about with new figures. Changing roles, models or limits seat by seat, saving a council, and one agent's own conversation, pause or stop stay on the web. Following stops in the background and never stops the council | [code] `apps/mobile/src/features/council`; Jest only, not seen running on a device |
| Video, Fast mode           | Video absent (`videoGen: false`). Fast mode is built (`src/features/model-picker/fastMode.ts`, `SpeedControl`, the `speed` field in `apps/mobile/services/streaming.ts`) and shown nowhere, because no model in the catalog offers it today (docs/decisions/2026-12-22-closed-models-from-their-creator.md) | [code]                                                                                      |
| Dispatch and Code companion | Routes exist (`app/(app)/companion`) but `dispatch` and `companion` are false, so pairing links and background tasks are compiled out                                                       | [code] `v1FeatureFlags.ts`; `app.config.js`                                           |
| Present only here          | System-model on-device chat, Siri ask intent, share extension, widgets, biometric lock, notifications, voice, camera scan                                                                    | [code]                                                                                      |
| Enterprise                 | Workspace policy effects and model restrictions are unverified, and the audit log is not shown here                                                                                                          | [code] matrix                                                                               |
| Library                    | Matches web: Upload files in Cloud mode (provider consent, the chat attachment type and size rules, progress, each refused file named with its reason) and the web chip order (All, Images, Videos, Documents, Artifacts, Uploads, Generated files). The phone-only Code, Charts and Research chips were removed; search still matches an artifact's kind | [executed] iOS and Android simulators, 2026-12-13; `apps/mobile/src/features/library/` |
| Sync                       | Cloud chats sync through `apps/mobile/services/cloudSyncEngine.ts` and the shared sync package; Local chats stay on device unless a confirmed manual copy to Cloud is made. When a session ends by itself, unsent words and unsynced edits wait `UNSENT_WORK_KEPT_DAYS` for the same account; signing out erases them at once (`src/features/auth/services/keptUnsentWork.ts`)                                | [code] MOBILE-LOCAL-CHATS-STORE-COPY-01                                                     |

## Known defects

`audit/registers/known-flaws.md` holds the rows whose ID starts with MOBILE- (`grep -c '^| *MOBILE' audit/registers/known-flaws.md` counts them). Search by ID there; this page does not copy rows. Rows that matter most for a first release:

- **High (2026-12-13, after the readiness run):** MOBILE-PUSH-APNS-CREDENTIALS-01 and MOBILE-EXPORT-COMPLIANCE-WEBRTC-01 (owner), MOBILE-ANDROID-REVIEWER-NO-USABLE-PATH-01 and MOBILE-ANDROID-LAUNCH-REVIEW-REMOVAL-01 (Play), MOBILE-IPAD-NOT-EXERCISED-01. The push revocation, local wipe order and logout rows were closed or narrowed on 2026-12-13 (`audit/registers/known-flaws.md`).
- **Release configuration:** MOBILE-LLAMA-ENTITLEMENT-UNGUARDED-01, MOBILE-REVIEW-ACCOUNT-PLAN-GRANT-01.
- **Copy and privacy:** MOBILE-PRIVACY-PAGES-LOCAL-01, MOBILE-READ-ALOUD-PRIVACY-COPY-01, MOBILE-VOICE-AUDIO-DISCLOSURE-01, MOBILE-LOCAL-CHATS-STORE-COPY-01.
- **Start-up:** MOBILE-COLD-START-CLOUD-DEMOTION-01 (a slow start can relaunch a Cloud user in Local).
- **Packaging:** MOBILE-LOCAL-LLM-PEER-RANGE-01; MOBILE-TESTS-RED-ON-MAIN-2026-10-23 (full Jest needs sharding to avoid heap exhaustion).

The first store build still has to show that EAS signs both extension targets, which `app.config.js` now lists (`appExtensions`).

**Visual QA re-shoot (2026-12-06).** On the iPhone 17 Pro and iPhone SE simulators (JavaScript handlers, patched development client, local stack), eight P1 fixes are seen working in light mode: the voice hint, the one-sentence send details, the SE model picker, the Free Connectors line, plain Chats rows, artifact tiles without source text, the Account page and the one-line service notice (S12.14, S41.20, S9.02, S55.01, S5.13, S4.25, S4.41, S8.47 pass). Two stay partial: the Free limit notice cuts its reset time (MOBILE-FREE-LIMIT-NOTICE-RESET-TRUNCATED-01) and the SE drawer shows two recent chats (MOBILE-DRAWER-RECENTS-SE-TWO-ROWS-01). Dark mode, offline, Max, Android and the artifact detail screen were not re-shot. [executed]

## How to verify

Read-only checks from the repository root:

- Release state: read `apps/mobile/src/features/release-state/mobileReleaseState.json` and `apps/web/lib/surface-status.ts`; `git tag -l 'v-mobile*'` lists nothing while unpublished.
- Modes: `appModeStore.ts`, `cloudModeDoor.ts`, `lib/egressGuard.ts`; confirm no provider-key screen by searching `apps/mobile` for one.
- Sign-in routing: `rootRouting.ts` and its tests.
- Purchases: `storePurchases.json`; Feature flags: `lib/v1FeatureFlags.ts`; Local catalog: `packages/platform/local-llm/src/catalog.ts` (`shipsInV1`).
- Free evidence: `audit/ledger/verification-records.jsonl`, surface mobile (17 records dated 2026-11-30, 2026-12-04 and 2026-12-05).
- Heavy checks (typecheck, tests, builds) go through `scripts/dev/heavy-job.sh`. Behaviour needs a simulator or device build; an iPad and an Android emulator are separate checks.
- Cloud on a simulator against a local server (2026-12-05 setup): one heavy-job slot runs the compiled web app on localhost over a migrated local database copy, Metro with `expo start --dev-client` and one booted simulator, then stops all three. Use a dev client binary that carries simulator entitlements, because a build without them cannot use SecureStore and stops on "Secure storage unavailable". The app's local env file names the local server and the test Clerk key; confirm with `lsof` that the app reaches only those. Without OS-level input the app can be driven through Metro's inspector by calling the React handlers; native alerts then have to be captured in JavaScript. Mark the dev menu introduction as seen or its sheet covers the app.
- Release scripts: `pnpm --filter @agiworkforce/mobile release:preflight` and the `release:verify-*` scripts.

## Open questions

Founder (business):

- Open question 14: how R-05 applies to a Free usage screen on a build that sells nothing (`audit/decisions/open-questions.md`).

Unknown, answerable from the repository or a console read:

- Is there any TestFlight or Play internal build, was the iOS build submitted to App Review, and where does the Play resubmission stand? The repository holds no tag and no run; the consoles were not read.
- Which exact plans get which cloud models on mobile? Decided by server tables and the generated catalog; not traced here.
- When will dispatch and companion (Desktop steering) be enabled? Routes exist, flags are false.
- Does `src/features/chat` duplicate the shared chat engine, and what is the mobile role of `provider-runtime` and `routing`?

Resolved since the last version of this page: a Local-only person does pass the age gate, and the 18+ decision is R-08 (see Sign-in and gates).

## Documents found out of date

- `docs/runbooks/mobile-store-first-release.md` (Last updated 2026-11-21): says the Android app has never been built or run; records of 2026-11-30 show a production bundle installed and launched on two emulators.
- `apps/mobile/lib/egressGuard.ts` comments: describe Local mode as on-device plus BYOK and BYOK direct-to-provider as allowed; no mobile code path stores or uses a provider key and `docs/product/suite.md` forbids BYOK in v1.
- `knowledge-base/70-qa/start-here/free-launch-readiness.md`, Mobile column: several rows say "none" for Free although the 2026-12-05 records S3.01, S17.02, S5.10, S10.28, S4.39 and S86.09 now cover sign-in, a chat turn, history after relaunch, limits and sign-out on a simulator.
