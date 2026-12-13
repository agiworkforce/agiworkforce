# Mobile production readiness: team board

Status: Current (temporary operational state; delete when the wave closes)
Owner: Team lead (main session) is the only writer. Teammates send updates by message.
Last updated: 2026-12-13

Goal: AGI Mobile works end to end for a new customer on iOS and Android, verified by hand
in the running app. Defects are fixed at their owner, then the same journey is replayed.

## Environment

| Item               | Value                                                                                                                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Integration branch | `fix/mobile-production-readiness`, worktree `.claude/worktrees/mobile-readiness` (lead only)                                                                                                                                |
| Local web server   | `http://localhost:3100`, run by the lead from the integration worktree (local Postgres, Clerk dev, Stripe test)                                                                                                             |
| Clerk instance     | Development instance `handy-jawfish-73.clerk.accounts.dev`; accounts `agi-dev-<name>+clerk_test@example.com`                                                                                                                |
| Mobile build tiers | (A) dev client, `APP_ENV=development`, local stack, Metro per lane. (B) Release-configuration binary, local stack, no Metro. (C) production-config Release binary, read-only checks only. Label every result with its tier. |
| Evidence folder    | `~/agi-qa/evidence/mobile-readiness-1213/<lane>/<ios                                                                                                                                                                        | android>/` |
| Not available      | No physical iPhone or Android phone; Android image has no Play Store; no APNs or FCM on simulators                                                                                                                          |
| Purchases          | `storePurchases.json` `nativePurchases: false`, `billing: false`: this build sells nothing. StoreKit and Play Billing are not in scope; verify absence of purchase controls and cross-surface plan sync instead.            |

## Allocation

| Lane | Teammate       | Worktree / branch                                                  | Metro | iOS simulator (UDID)                                            | Android AVD (serial)       | Accounts                                                                           |
| ---- | -------------- | ------------------------------------------------------------------ | ----- | --------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| L1   | `lifecycle`    | `.claude/worktrees/mobile-l1-lifecycle`, `mobile/l1-lifecycle`     | 8091  | AGI-L1 iPhone 17e `C84C7581-EFB9-41C9-8740-AA77726D17E6`        | AGI_L1 (`emulator-5560`)   | free, basic, stripe-premium, team, team-member, new `agi-dev-mobile-l1-*` sign-ups |
| L2   | `interface`    | `.claude/worktrees/mobile-l2-ui`, `mobile/l2-ui`                   | 8092  | AGI-L2 iPhone 18 Pro Max `285286E9-1E52-46CD-B912-4C8D2C931847` | AGI_L2 (`emulator-5562`)   | premium                                                                            |
| L3   | `conversation` | `.claude/worktrees/mobile-l3-chat`, `mobile/l3-chat`               | 8093  | AGI-L3 iPhone 18 Pro `BEDE5AAA-02B4-48A1-AB51-EFABEE01605F`     | AGI_L3 (`emulator-5564`)   | lane-mobile                                                                        |
| L4   | `device`       | `.claude/worktrees/mobile-l4-native`, `mobile/l4-native`           | 8094  | AGI-L4 iPhone 17 `3189B21A-5DD8-413A-8D59-4A089A8F6A71`         | AGI_L4 (`emulator-5566`)   | ultra                                                                              |
| L5   | `reliability`  | `.claude/worktrees/mobile-l5-reliability`, `mobile/l5-reliability` | 8095  | AGI-L5 iPhone Air `6F0EA644-8B02-4640-8D53-23973F5937FA`        | AGI_L5 (`emulator-5568`)   | window-nearly-full, extra-usage                                                    |
| Lead | main session   | integration worktree                                               | 8081  | AGI-LEAD iPhone 18 Pro `00ECCFD9-EC66-478A-865B-A7592EE9C4B6`   | AGI_LEAD (`emulator-5570`) | max, a fresh sign-up                                                               |

Do not touch the original `iPhone 18 Pro` simulator (6A930A4A…), `Pixel_9_API_36`, the server on :3000,
the main checkout, or other sessions' worktrees.

## File ownership (single writer per file; ask the owner for a change in their files)

- L1 `lifecycle`: `app/(public)/**`, `app/(auth)/**`, `app/legal/**`, `app/index.tsx`, `app/(app)/_layout.tsx`, `app/(app)/profile/**`;
  `src/features/{onboarding,auth,age-assurance,accounts,billing,legal,team,waitlist,service-notices,rollout,release-state}/**`;
  settings routes `cloud-account, cloud-billing, cloud-usage, plans, workspace, age, account-security, safety-security, data-controls, data-use, chat-privacy, cloud-privacy`;
  `services/{authSession,usage,termsNotice,providerConsent,complianceLedger,dsarExport,dsarTemporaryFile,cloudDataExport}.ts`, `src/integrations/clerk*`.
- L2 `interface`: `components/ui/**`, `src/ui/**`, `src/shared/**`, `src/navigation/**`, `src/features/{drawer,shell}/**`, `app/(app)/(tabs)/_layout.tsx`,
  settings routes `_layout, index, appearance, accent-color, general, performance, time-and-focus, storage`, `global.css`, `tailwind.config.js`, design tokens used only by mobile.
- L3 `conversation`: `app/(app)/(tabs)/{chat,index,projects}.tsx`, `app/(app)/chat/**`, `app/(app)/{chats,projects,library,artifacts,connectors,agents,tasks,cloud-code,skills,plugins,search,models,compare,study,customize,sites,shared,images,translate,reports}/**` and same-named route files;
  `src/features/{chat,model-picker,projects,library,artifacts,memory,search,research,conversation-actions,archived-chats,shared-links,shared-with-you,skills,plugins,integrations,tasks,agents,cloud-code,compare,study,notebook,reflect,customize,sites,image,schedules}/**`;
  settings routes `memory*, personalization, capabilities, cloud-connectors, integrations, code*, auto-approve, map-provider, reflect, shared-links, archived-chats`;
  `services/{streaming,managedCloudChat,managedCloudProjects,cloudSyncEngine,connectors,attachmentContext,userMessage,failureCopy,docParser,conversationFocus,translateService}.ts`, `lib/models.ts`, `stores/**`.
- L4 `device`: `app/+native-intent.ts`, `app/(app)/{camera,scan,voice,share-preview,widget-setup,open}/**` and same-named route files, `app/(app)/notifications/**`;
  `src/features/{voice,media,notifications,siri,widget-setup,share-preview,continuity,reminders,device-registry,video}/**`;
  settings routes `notifications*, voice*, media, permissions/**, remote-control`;
  `services/{notifications,notificationCategories,notificationChannels,notificationEventTypes,notificationGate,pushPermissionStatus,pushPreferenceSync,pushRegistrationPosts,companionNotifications,localChatAttachments,fileCreation,nativeFileName,replyReadyNotice,backgroundFetch,docxExport,exportMarkdownHtml}.ts`, `lib/{clipboard,safeOpenURL}.ts`, `native/**` (any native change needs a lead rebuild: message first).
- L5 `reliability`: `services/{api,apiErrors,secureFetch,offlineQueue,streamConnectionLost,performanceMonitor,processFootprint,productAnalytics,surfaceProof,llmGate,remoteChatGate,preferences,modelDownload,modelStoragePaths,executorchModels}.ts`,
  `lib/{egressGuard,pinning,sendQueue,mmkv,deviceId,abortSignal,contentFilter,biometricFlagStore,constants,dispatchHmac,dispatchAgentValidator}.ts`, `hooks/**`, `storage/**`, `src/features/{edge-cases,feedback,support}/**`, `app/error.tsx`, `app/+not-found.tsx`, `app/(app)/{feedback,support,about,error}*`, `apps/mobile/scripts/release/**`.
- Lead only: `app.config.js`, `package.json`, `eas.json`, `app/_layout.tsx`, babel and Metro config, lockfiles, native rebuilds, `storePurchases.json`, `v1FeatureFlags.ts`, `audit/registers/known-flaws.md`, `audit/ledger/verification-records.jsonl`, this board.
- Server code (`apps/web/**`) only where it serves the lane's own mobile journey; name the files in your merge request.

## Tasks

Status: open, doing, fixed (code), verified-ios, verified-android, blocked, n/a. IDs from
`~/agi-qa/evidence/mobile-journey/FINDINGS.md` (M*), `CODE-AUDIT.md` (A*) and `known-flaws.md` (MOBILE-*).

| ID    | Lane | Task                                                                                                                                                                       | Depends on | Status |
| ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| G-1   | Lead | Dev client builds (iOS, Android), Metro per lane, sign-in and one streamed reply on both platforms                                                                         |            | doing  |
| G-2   | Lead | Loopback object storage so attachments work on the local stack                                                                                                             | owner      | open   |
| L1-01 | L1   | First-run interruption stack: one prompt at a time (A2, M2, M3, M11, M12, M16, M17, M19, M22, M44, M52)                                                                    |            | open   |
| L1-02 | L1   | Sign-in and sign-up screens (M13, M14, M10, M15), new account registration, email code, recovery                                                                           | G-1        | open   |
| L1-03 | L1   | Sign-out, account switch, isolation, session restore (PROFILE-LOGOUT, WORKSPACE-SWITCH-MEMORY, IDLE-TIMEOUT, SECURITY-PREFERENCES)                                         | G-1        | open   |
| L1-04 | L1   | Plan, usage and entitlements; no purchase control; web Stripe test plan shows on phone (M29, M30, M31, USAGE-WEEKLY-HIDDEN, USAGE-REFRESH-SCOPE)                           | G-1        | open   |
| L2-01 | L2   | Every screen and control, light and dark, small and large phones, iPad, font scaling, Android back                                                                         | G-1        | open   |
| L2-02 | L2   | Listed visual defects (M4, M5, M6, M9/M39, M21, M28, M34, M36, M48, ACCESSIBILITY-DUPLICATE-SWITCH-STATE)                                                                  |            | open   |
| L3-01 | L3   | Composer drops or rewrites typed text (M35, A1)                                                                                                                            |            | open   |
| L3-02 | L3   | Cloud reply persistence (MOBILE-CLOUD-TURN-PERSISTENCE-01, High)                                                                                                           |            | open   |
| L3-03 | L3   | Model selection: default flips, first turn, picker rows (M18, M20, FIRST-CLOUD-TURN-MODEL, A6)                                                                             | G-1        | open   |
| L3-04 | L3   | Sheets reopen or stack after send (M33, M37, A3)                                                                                                                           |            | open   |
| L3-05 | L3   | Work mode and Code sessions (M40, M41, M42/A4, A5, A7, M43, M46)                                                                                                           | G-1        | open   |
| L3-06 | L3   | Projects, Library, artifacts, connectors, maps, rich rendering (M24, M27, M48 to M52, ARTIFACT-PAGINATION, RECENTS-ORDER, CONNECTOR-APP-RENDERER)                          | G-1        | open   |
| L4-01 | L4   | Voice end to end, permission recovery (VOICE-PERMISSION-SETTINGS-RECOVERY, LIVE-VOICE-PREFERENCES-UNUSED, ANDROID-VOICE-SHORTCUT-ROUTING)                                  | G-1        | open   |
| L4-02 | L4   | Camera, photos, documents, upload, download, share (M36)                                                                                                                   | G-2        | open   |
| L4-03 | L4   | Notifications and push lifecycle (NOTIFICATIONS-AFTER-ACCOUNT-SWITCH, SIGNOUT-PUSH-CLEANUP-RETRY, AGENT-PUSH-PREFERENCE-LIFETIME)                                          | G-1        | open   |
| L4-04 | L4   | Deep links, universal links, share sheet (CHAT-UNIVERSAL-LINK-ASSOCIATION, IOS-SHARE-SHEET-ONBOARDING-HANDOFF, SETTINGS-LINK-ENVIRONMENT)                                  | G-1        | open   |
| L4-05 | L4   | Background and resume during stream, upload, voice, Code turn (CLOUD-CODE-REQUEST-LIFETIME)                                                                                | G-1        | open   |
| L5-01 | L5   | Offline queue and replay (OFFLINE-REPLAY-FAILURE-STATE, QUEUED-BUBBLE-LOST-ON-REOPEN, IDENTICAL-OFFLINE-TURNS-COALESCE, REMOVED-CHAT-OUTBOX-REPLAY, PENDING-SEND-RECOVERY) |            | open   |
| L5-02 | L5   | API failures, limits and 429 (window-nearly-full, concurrent-turn limit on resume)                                                                                         | G-1        | open   |
| L5-03 | L5   | Security and privacy: storage, logs, bundle secrets, injected instructions, SENSITIVE-CONTENT-PREFERENCE, DIAGNOSTIC-CONSENT-DESTINATION, EXPORT-COMPLIANCE-WEBRTC         |            | open   |
| L5-04 | L5   | Performance: startup, long chats, lists, memory, repeated navigation                                                                                                       | G-1        | open   |
| L5-05 | L5   | Release readiness: release scripts, Release-configuration binary, privacy manifests, feedback flow                                                                         | G-1        | open   |

## Merge log

| When | Lane | Commit | Reviewed by lead | Notes |
| ---- | ---- | ------ | ---------------- | ----- |
