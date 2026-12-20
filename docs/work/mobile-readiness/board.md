# Mobile production readiness: team board

Status: Current (temporary operational state; delete when the wave closes)
Owner: Team lead (main session) is the only writer. Teammates send updates by message.
Last updated: 2026-12-19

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

| Lane | Teammate         | Worktree / branch                                                  | Metro | iOS simulator (UDID)                                            | Android AVD (serial)       | Accounts                                                                           |
| ---- | ---------------- | ------------------------------------------------------------------ | ----- | --------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| L1   | `lifecycle`      | `.claude/worktrees/mobile-l1-lifecycle`, `mobile/l1-lifecycle`     | 8091  | AGI-L1 iPhone 17e `C84C7581-EFB9-41C9-8740-AA77726D17E6`        | AGI_L1 (`emulator-5560`)   | free, basic, stripe-premium, team, team-member, new `agi-dev-mobile-l1-*` sign-ups |
| L2   | `interface-2`    | `.claude/worktrees/mobile-l2-ui`, `mobile/l2-ui`                   | 8092  | AGI-L2 iPhone 18 Pro Max `285286E9-1E52-46CD-B912-4C8D2C931847` | AGI_L2 (`emulator-5562`)   | premium                                                                            |
| L3   | `conversation-4` | `.claude/worktrees/mobile-l3-chat`, `mobile/l3-chat`               | 8093  | AGI-L3 iPhone 18 Pro `BEDE5AAA-02B4-48A1-AB51-EFABEE01605F`     | AGI_L3 (`emulator-5564`)   | lane-mobile                                                                        |
| L4   | `device`         | `.claude/worktrees/mobile-l4-native`, `mobile/l4-native`           | 8094  | AGI-L4 iPhone 17 `3189B21A-5DD8-413A-8D59-4A089A8F6A71`         | AGI_L4 (`emulator-5566`)   | ultra                                                                              |
| L5   | `reliability-2`  | `.claude/worktrees/mobile-l5-reliability`, `mobile/l5-reliability` | 8095  | AGI-L5 iPhone Air `6F0EA644-8B02-4640-8D53-23973F5937FA`        | AGI_L5 (`emulator-5568`)   | window-nearly-full, extra-usage                                                    |
| Lead | main session     | integration worktree                                               | 8081  | AGI-LEAD iPhone 18 Pro `00ECCFD9-EC66-478A-865B-A7592EE9C4B6`   | AGI_LEAD (`emulator-5570`) | max, a fresh sign-up                                                               |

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

| ID    | Lane | Task                                                                                                                                                                       | Depends on | Status                                                                                                       |
| ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| G-1   | Lead | Dev client builds (iOS, Android), Metro per lane, sign-in and one streamed reply on both platforms                                                                         |            | verified-ios, verified-android (app loads from Metro on AGI-LEAD sim and emulator; lane sign-in in progress) |
| G-2   | Lead | Loopback object storage so attachments work on the local stack                                                                                                             | owner      | done (SeaweedFS 127.0.0.1:9000; Android needs adb reverse tcp:9000)                                          |
| L1-01 | L1   | First-run interruption stack: one prompt at a time (A2, M2, M3, M11, M12, M16, M17, M19, M22, M44, M52)                                                                    |            | doing (bf286a642d merged; coordinator wiring for other lanes open)                                           |
| L1-02 | L1   | Sign-in and sign-up screens (M13, M14, M10, M15), new account registration, email code, recovery                                                                           | G-1        | open                                                                                                         |
| L1-03 | L1   | Sign-out, account switch, isolation, session restore (PROFILE-LOGOUT, WORKSPACE-SWITCH-MEMORY, IDLE-TIMEOUT, SECURITY-PREFERENCES)                                         | G-1        | open                                                                                                         |
| L1-04 | L1   | Plan, usage and entitlements; no purchase control; web Stripe test plan shows on phone (M29, M30, M31, USAGE-WEEKLY-HIDDEN, USAGE-REFRESH-SCOPE)                           | G-1        | open                                                                                                         |
| L2-01 | L2   | Every screen and control, light and dark, small and large phones, iPad, font scaling, Android back                                                                         | G-1        | open                                                                                                         |
| L2-02 | L2   | Listed visual defects (M4, M5, M6, M9/M39, M21, M28, M34, M36, M48, ACCESSIBILITY-DUPLICATE-SWITCH-STATE)                                                                  |            | open                                                                                                         |
| L3-01 | L3   | Composer drops or rewrites typed text (M35, A1)                                                                                                                            |            | open                                                                                                         |
| L3-02 | L3   | Cloud reply persistence (MOBILE-CLOUD-TURN-PERSISTENCE-01, High)                                                                                                           |            | fixed (1b01d37b5f merged; device check pending)                                                              |
| L3-03 | L3   | Model selection: default flips, first turn, picker rows (M18, M20, FIRST-CLOUD-TURN-MODEL, A6)                                                                             | G-1        | open                                                                                                         |
| L3-04 | L3   | Sheets reopen or stack after send (M33, M37, A3)                                                                                                                           |            | open                                                                                                         |
| L3-05 | L3   | Work mode and Code sessions (M40, M41, M42/A4, A5, A7, M43, M46)                                                                                                           | G-1        | open                                                                                                         |
| L3-06 | L3   | Projects, Library, artifacts, connectors, maps, rich rendering (M24, M27, M48 to M52, ARTIFACT-PAGINATION, RECENTS-ORDER, CONNECTOR-APP-RENDERER)                          | G-1        | open                                                                                                         |
| L4-01 | L4   | Voice end to end, permission recovery (VOICE-PERMISSION-SETTINGS-RECOVERY, LIVE-VOICE-PREFERENCES-UNUSED, ANDROID-VOICE-SHORTCUT-ROUTING)                                  | G-1        | doing (ca54d59027 merged; device check pending)                                                              |
| L4-02 | L4   | Camera, photos, documents, upload, download, share (M36)                                                                                                                   | G-2        | open                                                                                                         |
| L4-03 | L4   | Notifications and push lifecycle (NOTIFICATIONS-AFTER-ACCOUNT-SWITCH, SIGNOUT-PUSH-CLEANUP-RETRY, AGENT-PUSH-PREFERENCE-LIFETIME)                                          | G-1        | open                                                                                                         |
| L4-04 | L4   | Deep links, universal links, share sheet (CHAT-UNIVERSAL-LINK-ASSOCIATION, IOS-SHARE-SHEET-ONBOARDING-HANDOFF, SETTINGS-LINK-ENVIRONMENT)                                  | G-1        | open                                                                                                         |
| L4-05 | L4   | Background and resume during stream, upload, voice, Code turn (CLOUD-CODE-REQUEST-LIFETIME)                                                                                | G-1        | open                                                                                                         |
| L5-01 | L5   | Offline queue and replay (OFFLINE-REPLAY-FAILURE-STATE, QUEUED-BUBBLE-LOST-ON-REOPEN, IDENTICAL-OFFLINE-TURNS-COALESCE, REMOVED-CHAT-OUTBOX-REPLAY, PENDING-SEND-RECOVERY) |            | open                                                                                                         |
| L5-02 | L5   | API failures, limits and 429 (window-nearly-full, concurrent-turn limit on resume)                                                                                         | G-1        | open                                                                                                         |
| L5-03 | L5   | Security and privacy: storage, logs, bundle secrets, injected instructions, SENSITIVE-CONTENT-PREFERENCE, DIAGNOSTIC-CONSENT-DESTINATION, EXPORT-COMPLIANCE-WEBRTC         |            | open                                                                                                         |
| L5-04 | L5   | Performance: startup, long chats, lists, memory, repeated navigation                                                                                                       | G-1        | open                                                                                                         |
| L5-05 | L5   | Release readiness: release scripts, Release-configuration binary, privacy manifests, feedback flow                                                                         | G-1        | open                                                                                                         |

## Merge log

| When       | Lane | Commit                                    | Reviewed by lead | Notes                                                                 |
| ---------- | ---- | ----------------------------------------- | ---------------- | --------------------------------------------------------------------- |
| 2026-12-13 | L3   | 1b01d37b5f..93476033bd (8 commits)        | yes, diff read   | merged as 843f87b988                                                  |
| 2026-12-13 | L4   | ca54d59027                                | yes              | merged as 3b66d3e3d9; ebf4db1fc3, bf1b22e6f3 held for security review |
| 2026-12-13 | L1   | bf286a642d                                | yes              | merged as ec83b58bc2; 2788168685 held for security review             |
| 2026-12-13 | Lead | voice link opens chat tab with voice=open | self             | committed inside 40205a5dbb (a failed commit left it staged)          |

## Lead tasks added

- G-3 HTTPS origin https://localhost:3443 for iOS: done. Android cannot trust the local CA.
- G-4 iOS dev client with production entitlements (push token, Apple sign-in): open.
- G-5 Android App Link for /chat (app.config.js) with bf1b22e6f3: open, after review.
- Owner rule 2026-12-13: one booted device per lane, shut down when idle, no new devices.

## Security review 1 (independent, 2026-12-13)

- 2788168685 accepted with follow-ups, merged with 6c0cb69204 as 2c96abdd19. Open: queued sign-out retry uses an expired 60 s token and drops on 401; server must clear a push token from other users' rows on POST (device), client must keep 401 retries pending and persist them (lifecycle). MOBILE-SIGNOUT-PUSH-CLEANUP-RETRY-01 stays open.
- ebf4db1fc3 rejected as the live-voice fix: double-decoding bypass (`?%2576oice=live`, `?a=%26voice%3Dlive`) reaches chat/[id] and starts the microphone. Fix: no URL parameter starts voice (one-time in-memory handoff); notification data.route to an allowlist. device + conversation. Branch mobile/l4-native held until fixed and device-verified.
- bf1b22e6f3 accepted; Android /chat filter (pathPattern) added by the lead at merge (G-5).

## Merge log, continued (2026-12-13)

- L4 mobile/l4-native through eae74b6153 (link gate + in-app voice handoff 79f258f5cc, notification route allowlist 8226cf73dc, server push takeover eae74b6153, AASA /chat, permissions link): merged as e43b4a10c8, diffs read.
- L2 8c621c946c, 9a5cb3df6c (settings switch announcement, M34, drawer touch guard, sheet `closing` state): merged as 156a43175c.
- Lead d76ffdee36: Android /chat App Link filter (G-5 done in config; Android dev client rebuild pending).
- G-4 done: iOS dev client with production entitlements at ~/agi-qa/ios-dd-mobile-readiness-prodent/.../Mobile.app (integration ios/ is currently prebuilt with production entitlements).
- Owner approvals 2026-12-13: Clerk dev host sign-in; consents (Allow provider sharing, Terms at sign-up, age 30) for +clerk_test accounts on the local stack.
- Open on integration: NoPurchasesUsageNavigation.test.tsx 2 failures since 6c0cb69204 (lifecycle fixing).
- L3-01 (M35): device logging shows native onChange carried the rewrites under the simulator tool's fast HID typing; hardware-keyboard typing exact; control field also lost text. Provisional: harness, not app. Android adb check pending; physical-phone typing unverified.

## 2026-12-13, later

- Merged: L3 through 4386c91694 (backdrop gate 79dd990b74, closing gate, voice handoff switch 8905c37f05, sync clears stale error, 44pt toggle) as 7b05866bc7; L2 5099346474, d882700071 as 04944b6e80; L5 66f8097d65 as e8cbaa2870; L4 2599160b0d, d366fa85c8 as 71ce9cb684.
- CRITICAL open (L2 found, Android AGI_L2): signed-in home takes no taps after cold start; closed AddToChat/Paywall backdrops listed as full-screen clickable nodes. Backdrop gate merged; interface replaying.
- Verified on device: L3-02 cloud turn persistence (iOS, kill during Thinking, reply present); voice-link bypass inputs open chat without voice (iOS, 8905c37f05); L5 safety sync, diagnostics consent, 503 retry, 5-hour-limit 429 (iOS); offline queue, identical turns, replay retry (Android).
- M35 closed as harness (iOS HID typing and Android input before focus); physical-phone typing unverified. M37 not reproducible on current integration. M18 reproduced (default model shown before plan tier is known): conversation + lifecycle.
- OWNER INSTRUCTION 2026-12-13: "there is no seperate toggle for work, now it is unified follow apps/web". conversation removes WorkModeSwitch/ModeToggle and matches web (Run as task in + menu, server auto-promotion); interface fixes the resulting layout.
- Owner approved the defusedxml download for release:verify-privacy-declarations (reliability).
- Tier B iOS (Release config, local https://localhost:3443, production entitlements) building.

## Team changes (2026-12-13)

- L3 `conversation` -> `conversation-2`, L2 `interface` -> `interface-2`, L5 `reliability` -> `reliability-2` (each predecessor ran out of context and handed back a report; predecessors stopped).
- Merged: L2 a6af006e38 (duplicate switch row closed) as 70da6e9e56; L3 4707190b46 (queued prompts in versioned chats) as aea1f66e86; L5 da4334c306 (refused replay fails once) as 6b7d78dbcd.
- CRITICAL Android dead home: verified fixed on AGI_L2 after 79dd990b74 (cold start, hamburger, Back, Settings round trip). Residual: closed sheet backdrops still in the TalkBack tree (conversation-2).
- Decisions by the lead: M5 platform-native switches (Android drawn Material 3; iOS native UISwitch plus 3:1 edge ring), contrast test only gains checks; iOS size checks on the existing iPhone 17e and iPad mini simulators; M18 uses the last-known tier for the same account, else a neutral chip; keychain items wiped on first launch after reinstall (lifecycle).
- Tier B iOS built (~/agi-qa/ios-dd-mobile-readiness-tierb, Release, https://localhost:3443, production entitlements). Coarse numbers at load 39-68: cold start 5.75-7.6 s; memory 131 MB -> 303 MB plateau over 40 chat switches.
- Store requirements (reliability, 2026-12-13): Xcode 26 SDK since 2026-04-28; Play target API 36 since 2026-08-31 (met); Play 16 KB page size for updates by 2027-02-01 (check native libs on tier B APK); age-rating questions in ASC; export compliance basis (WebRTC/MMKV crypto) is an owner decision.
- Owner decisions still open: Apple 3.1.3(b) (web-bought subscriptions usable in an app that sells no IAP); export compliance basis.
- Merged L3 0c2cf061be (HEADER_TEXT_SCALE_LIMIT import move, 50 files) and 21219be0c1 (OWNER: Chat and Work unified like web: switch deleted, work_mode 'auto' per Cloud turn, Run as task in the + sheet, Free locked row with plan notice, withheld notice under the answer). Integration typecheck passes. Device verification by conversation-2 in progress.
- Android builds: new tier A dev client (with /chat filter) and tier B release APK (~/agi-qa/builds/mobile-readiness/). Play 16 KB page size: PASS (zipalign, ELF LOAD 0x4000, RELRO). Size: ~105-116 MB per-device arm64 download, under Play's limits; follow-ups (non-blocking): R8 minify off, two on-device inference engines (llama.rn + executorch).
- Merged L1 through dd016e26d9 as 521a43462b: push release stays pending across restarts and stops OS delivery while pending; welcome + Art. 50 disclosure on one screen; China toggles out of first run (off, consent on enable); login footer links; DrawerSceneTouchGuard wired (M28); cloud-account log out via confirmSignOut; local setup primary action; reinstall reset helper.
- Lead 60eafa70fa: reinstall reset wired before anything reads the keychain; App Lock flag read moved after it (race fixed); tests check the order. Device check by lifecycle pending.

## 2026-12-13, evening

- Merged since last note: L3 send button/keyboard offset/sheets (077cfa00d6), model chip and kept model (e9fed824c4); L4 config-change plugin and channel sound (6ee260698e); url-cache iOS cache policy (fa87b33c3f); L1 consent per account, usage wording, install check, profile avatar (ccd00d0e8d), code field (65993b7e67); L2 RTL JS half (4c00e4039c); L5 empty-store signal and delete-all discard (e822eaeca7).
- Lead commits: RTL plugin options removed (d1a4808028), Clerk resource cache for offline start (70da02f21b), known-flaws rows MOBILE-URLCACHE-CHAT-AFTER-LOGOUT-01 and MOBILE-IMAGECACHE-AUTH-AFTER-LOGOUT-01 (2b7ed85fb9).
- Native batch 2 built (clean prebuild): iOS dev client with production entitlements at ~/agi-qa/ios-dd-mobile-readiness-prodent (cache policy, no forced RTL); Android dev client (font-scale/nav-bar plugin, /chat filter).
- Team: conversation-2 handed back; L3 split into `conversation-3` (chat core, mobile-l3-chat) and `workspace` (Projects, Library, artifacts, connectors, maps; mobile-l3b-workspace, lead's AGI-LEAD devices). Added specialists: `context-history` (follow-up turns lose Work tool results), `url-cache` (done).
- Lead decisions: sends while the plan is unknown go on the Auto route (server picks for the real plan); offline Run as task keeps its work mode in the queue.

## 2026-12-13, final wave

- Integration at ee6ac9a298: full mobile Jest 14,820 tests in 1,215 files pass, mobile typecheck clean.
- Merged: L4 device-2 through 8ba0c3c311 (live voice close after 60 s, first-tap voice, gear confirm,
  voice bar node leak, attachment copies in Caches/AttachmentCopies) as a9533ca5d3;
  MOBILE-PICKER-CACHE-AFTER-LOGOUT-01 closed for iOS (88cbd5c81b). css-interop patch parked
  (MOBILE-CSS-INTEROP-STATE-RETENTION-01, lockfile peer churn).
- Decision record: D-2026-12-13-01 Chat and Work are one composer (ee6ac9a298).
- Owner rule, tightened: one booted simulator or emulator across the whole team at a time; the lead
  hands out the slot. Queue: stream-interrupt (holder), device-3, ipad, identity (optional), final
  acceptance.
- Team: `stream-interrupt` (MOBILE-LOCK-INTERRUPTED-STREAM-AS-USER-STOP-01, mobile-l3-chat),
  `device-3` (share handoff, iOS notification taps, picker edges, Android pass, Code turn across
  background; mobile-l4-native), `ipad` (MOBILE-IPAD-NOT-EXERCISED-01 and the iPad gaps file;
  mobile-l2-ui), `identity` (four High sign-out, push, Siri and wipe ordering rows;
  mobile-l1-lifecycle).
- After merges: tier B rebuild (iOS Release https://localhost:3443, Android release), then an
  independent final acceptance run on AGI-LEAD.

## 2026-12-13, close of the run

- Outcome: `audit/live-check/mobile-production-readiness-2026-12-13.md` (verdict per platform, final
  acceptance, open items, owner steps). Integration head: the final commits on
  `fix/mobile-production-readiness`; nothing pushed.
- Every lane owner has reported; no teammate is running. No simulator or emulator is booted.
- Waiting on the owner, then resumable from this board:
  1. Tap "Allow" on "Share with AI providers?" on AGI-L4 (agi-dev-ultra, local stack). Then wake
     `device-3` for T3 (Files picker in Cloud) and T6 (Code turn and Run as task across 60 s in the
     background; check web-3100.log for no durable fallback line).
  2. Grant the iOS simulator tool access to the iPad Pro 13-inch (M5) simulator 513B483B. Then wake
     `ipad` for its device checklist (in its final report and the iPad gaps file) and `ios-keys`
     for the iPadOS menu bar.
- Local stack to restart before resuming (all stopped at the close): SeaweedFS (`weed server` with
  `-s3 -s3.port=9000`), the HTTPS proxy on :3443 and the storage proxy on :9443 (`node` on the two
  proxy scripts in the QA folder), the web server (`next dev -p 3100` from this worktree's
  `apps/web` with `NODE_EXTRA_CA_CERTS` set to the local CA), and Metro (`expo start --dev-client`).
- Shared local database: this branch's push migration (now 0475) was applied outside the ledger
  (see devices.md); the Free pool counter was spent by another session and was left alone.

### Pending device checks (copied here so they survive this session)

Owner approvals for these checks, quoted exactly from the owner's answers in chat on 2026-12-13:

- Asked: "May my teammates and I sign local test accounts in on the simulators and emulators by
  typing their agi-dev-…+clerk_test@example.com address and Clerk's fixed development code 424242
  into your Clerk development instance handy-jawfish-73.clerk.accounts.dev (no real mail, no
  production), including registering new +clerk_test accounts there?" Answer: "Yes, allow that
  host (Recommended)".
- Asked: "May my teammates accept the app's own consent screens for the local +clerk_test test
  accounts on the simulators and emulators: tap Allow on "Share with AI providers?", accept the
  Terms and Privacy Policy during test sign-ups, and enter a test age of 30 at the age step? Local
  stack only, never production." Answer: "Yes, for test accounts (Recommended)". Some agents'
  permission rules refuse a relayed approval; the owner then taps it.

After the owner taps Allow on AGI-L4 (iPhone 17, 3189B21A, agi-dev-ultra):

- T3: in Cloud, the Files picker with the "L4 tests" documents (spaces, emoji, Cyrillic and CJK
  names, .zip, .exe, .docx, .pdf, .csv, a 9000x6000 JPEG, a 12000x8000 PNG); typed text survives
  each; unsupported types are refused clearly.
- T6: a Code turn and a Run as task turn, app in the background for 60 s, return. The result is
  recovered, and web-3100.log shows no "Durable initial agent turn could not start" line. If the
  simulator keeps the socket open, record "lost-answer path not exercised", not a pass.
- MOBILE-NOTIFICATION-TAP-LOCAL-MODE-01 on Android: a temporary log of audience, signed-in flag and
  route in handleNotificationResponse (services/notifications.ts), then fix at the cause.

After the owner grants the simulator tool access to the iPad Pro 13-inch (M5) simulator 513B483B,
in Cloud with agi-dev-premium, landscape and portrait, full screen and a split window:

1. Sign-in gates and the Clerk AuthView in the form column (does the native view draw a band?).
2. Project detail tabs; Sites and the notebook; Library chips and selection bar; Reports states.
3. Live voice: the orb is still sized from the window; check it against the 720 pt column.
4. AddMemorySheet as a centred card with the keyboard up; settings pickers; Passkeys as a page
   sheet with the sidebar hidden.
5. A long first message in a new Cloud chat ends with the AI title after sync.
6. Toast and MFA banner centred beside the sidebar; Show sidebar on a settings sub-page.
7. IPAD-SHEET-01 (model picker card height) and IPAD-PAYWALL-01.
8. Hardware keys: Esc stops a reply and closes the drawer or a sheet, Cmd+N starts a new chat,
   Shift+Return adds a line, Return does not send while an input method is composing, and the
   commands are listed in the iPadOS menu bar; fast typing then an immediate Return sends the
   whole text once (needs a person on a hardware keyboard; the simulator tool cannot press these).
9. An iPhone and Android regression pass on the same screens.

### Shared state left by the run

- `.playwright-mcp/` in the main checkout (66 files, made by a lifecycle teammate): not removed,
  because the main checkout holds another person's work; delete it when convenient.
- Local databases: `agiworkforce_identity_test` (made by the identity teammate for the push fence
  live test; keep it for re-runs or drop it); `agiworkforce_dev` holds this branch's push table (migration 0475) outside its ledger.
- Clerk development instance: new +clerk_test users made during the run (lane sign-ups and
  agi-dev-final-ios-1213 / agi-dev-final-android-1213); 19 stale +clerk_test users were deleted on
  the owner's instruction. Throwaway passwords stayed in scratch files, never in the repo.
- Simulators: AGI-L4 still has device-2's "L4 tests" documents and photos; AGI-L3 and AGI-L4 hold
  Local test chats. Microphone privacy on AGI-L4 may be revoked.
- `~/agi-qa/https-proxy/proxy.mjs` now also sends `x-forwarded-port: 3443`.
- Clerk development instance: the final smoke's first sign-in lost a keystroke and started a
  sign-up for `agi-dev-premium+clerk_test@example.co` (no final m), stopped at "Create a
  password". Check for a pending sign-up or user with that address and remove it.
- AGI-L3 is signed in as agi-dev-premium; AGI_LEAD holds a fresh install with age, onboarding and
  provider consent done for agi-dev-premium.
- Local CI test database `agiworkforce_test` (used by `pnpm ci:prove`) and
  `agiworkforce_identity_test`: on 2026-12-19, after main was merged in, the old-numbered push
  migration was rolled down and the merged chain applied, so both hold main's
  0474_premium_and_ultra_plan_keys and this branch's 0475_mobile_push_session_lifetimes (475
  applied, 0 drift). A branch that still carries another 0474 or 0475 will see ledger drift there.
- Final checks at 729ab727c6: typecheck:all, 236 of 236 guards, web Vitest in 3 shards (57,086
  tests), full mobile Jest (14,936, at b6813bec64). The signed ci:prove proof was not written
  because two unrelated web tests flake under the full lane (WEB-TESTS-FLAKY-UNDER-SHARDS-01).

## 2026-12-19, landing on main

The owner asked for the branch to be merged to main. Route: push, pull request, merge queue
(ruleset `main-protection`, required check "CI complete", merge method MERGE). A merge deploys
nothing: `Deploy Production Surfaces` and `Deploy Staging Web` are disabled, and the mobile release
workflow runs only on `v-mobile-*` tags. This session does not deploy and applies no production
migration; another session (the integration session) holds the owner's request for the deploy.

Done on the branch:

- Merged main 75b4858aeb (ab7455b1ab). 18 conflicts: five mobile tests (kept this branch's
  versions with main's `pro` to `premium` rename; `WorkModeSwitch.test.tsx` stays deleted), the two
  index files (both sides' rows), the evidence ledger (every record from both sides), the defect
  register (821 rows: base, minus what either side closed, plus what either side added; nothing
  closed came back), and nine generated files (rebuilt).
- The push migration is 0475 for now (75d4dc0634); main took 0474 for the plan rename.
- Fallout fixed: old plan id in five mobile tests (c2c1ce69dd); the release verifier did not expect
  the `/chat/<uuid>` association path this branch added to the web app (ed1f18932e, missed before
  because only the Jest shards were run, not the mobile `test:node` scripts).

Checks on the merged tree (f4904f8339):

| Check                                                 | Result                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm typecheck:all`                                  | pass                                                                                        |
| `pnpm check:llm-operability`                          | 234 of 236; the two failures are main's expired waivers (below)                             |
| Mobile `pnpm test` (script tests and all Jest shards) | 129 node and 6 Python script tests pass; Jest 14,935 of 14,936, the one failure fixed after |
| Web Vitest, three CI shards                           | 57,176 pass, 1 fails: `UpgradeChooser.test.tsx`, which fails on main too (below)            |
| Routing, cloud-contracts, types, unified-chat Vitest  | 1,459, 1,567, 2,868 and 3,859 pass                                                          |
| `cargo test -p agiworkforce-cli --lib usage_summary`  | 45 pass                                                                                     |
| Knowledge-base rebuild test, feature matrix check     | 12 of 12; pass                                                                              |
| Migration chain on an empty PostgreSQL 16 database    | 475 applied, 0 pending, 0 drift; 0475 rolls down and re-applies                             |
| Secret scan of this branch's own commits              | 24 patterns over 25,118 added lines, no hit                                                 |

Main's red CI, and how this branch gets past it:

- Main's own CI has been red since 2026-12-15 (run 49537734571) on three date-expired checks: five
  `scripts/semgrep-allowlist.json` entries expired 2026-12-14; the
  `picomatch-redos-no-upstream-fix` exclusion in `.github/security-gate-policy.json` expired
  2026-12-17; `apps/web/app/upgrade/UpgradeChooser.test.tsx` hard-coded a period end of
  2026-12-14. No pull request can pass "CI complete" until they are fixed.
- The integration session fixed them in pull request 704 (branch `fix/main-ci-1219`, tip
  6da3fa0582) and asked this session not to touch those files. Its last commit splits
  `knowledge-base/tools/03_render_pages.py` so a Semgrep taint rule stops timing out in "Security
  scans"; a rebuild here after merging it changed nothing but the build stamp.
- The pre-push hook runs the whole guard chain at HEAD, so this branch could not be pushed with
  those checks red. Pull request 704's branch is therefore merged in here (063ec4253c, then
  11d6882588 for its last commit); the queue lands it with a merge commit, so its six commits keep
  their hashes. The one conflict was
  `pnpm-lock.yaml`: its lockfile was taken and `pnpm install --lockfile-only` added this branch's
  `expo-device` (22 lines), with the new trust policy raising nothing.
- Run the checks with `source ~/agi-qa/env.sh`. Without it `python3` is the system 3.9 and
  `check:ci-guardrails` fails in `scripts/run-semgrep.test.mjs` (`sysconfig.get_preferred_scheme`
  needs 3.10).

Landing rule from the integration session (2026-12-19): first ready lands first. Pull requests
698 (support, nine migrations, since renumbered to 0476 through 0484), 700 (Chrome) and 707 (this branch) each need a migration
number, and the chain must be contiguous (`scripts/lib/neon-migrations.mjs:63`), so numbers are
taken in landing order. The first with required checks green and nothing left to push sends the
integration session "claim" with its pull request number, gets its number back and queues. Each of
the others then merges main, renumbers to the next free number, pushes and claims in turn. The
integration session keeps the list of production migrations and applies them before it deploys.

This branch is pull request 707 and carries `0475_mobile_push_session_lifetimes`. The number
stands if 707 claims first. If another pull request claims first:

1. `git fetch origin main` and merge it. Merge only when a landing forces it (a conflict, or the
   number is taken): every merge costs the register, ledger and knowledge-base conflicts, the full
   push hook and a CI run.
2. Renumber the push migration to the number the integration session gives: the SQL file and its
   down file (the down file names the ledger filename),
   `mobile-push-session-lifetimes.live.test.ts`, the comment in
   `apps/web/lib/server/mobile-push-registration.ts`, four entries in
   `scripts/config/migration-dependency-allowlist.json`, the MOBILE-PUSH-RELEASE-BYPASS-01 row,
   the assessment, `knowledge-base/40-systems/sync-and-continuity.md`, this board and devices.md.
   Roll the old number down on `agiworkforce_test` and `agiworkforce_identity_test` first.
3. Rebuild the knowledge base and the feature matrix; rerun type check, guard chain, mobile
   `pnpm test`, the web shards and the empty-database apply.
4. Push, then claim.

What a trial merge against the open pull requests showed (2026-12-19, read-only):

- Pull request 698 (e316234a4e) conflicts in `audit/ledger/verification-records.jsonl`,
  `audit/registers/known-flaws.md` and `scripts/config/migration-dependency-allowlist.json`. It
  also changes, without a textual conflict, files where this branch names the push table or a
  count: `apps/web/lib/server/account-erasure.ts`, `apps/web/lib/services/deletion-manifest.ts`,
  `docs/architecture/RETENTION_MATRIX.md`, `packages/contracts/types/src/domain-registry.json`,
  `scripts/check-db-isolation.mjs`, `scripts/config/rls-boundary-allowlist.json`,
  `scripts/check-cloud-contract-ownership.mjs`, `packages/contracts/cloud-contracts/src/index.ts`,
  `apps/web/features/chat/pages/WebChatPage.tsx`, `apps/web/content/support/support-claims.json`
  and `apps/web/app/__tests__/published-safety-claims.test.ts`. Rerun the deletion manifest,
  erasure, isolation and claims tests after merging: lists and counts that both sides extend
  merge cleanly and then fail.
- Pull request 705 (`integrate/six-1219`, adba6de406, no migrations) conflicts in
  `MessageBubble.tsx` and `MessageSkeleton.tsx` and in five generated knowledge-base files
  (rebuild). It also changes `ChatInput.tsx`, `ModelPickerSheet.tsx`, `ModelRow.tsx`, three mobile
  tests and `apps/cli/src/usage_summary.rs` without a textual conflict.
  Planned resolution: in `MessageSkeleton.tsx` keep both imports (`contentColumn` and
  `useReduceMotion`; the merged file uses both). In `MessageBubble.tsx` both sides fixed the same
  defect (906fe9665c here, 42c5fa056e there): take 705's `rendersWorkPlan` argument and keep this
  branch's condition inside it, `(agiWorkPlan?.length ?? 0) > 0 ||
agiWorkPlanReview?.awaitingApproval === true`, with `rendersResearchPlan: Boolean(research)`;
  then run `MessageBubbleMounts.test.tsx` and `messageTurnNotices.test.ts`.
- Pull request 700 (Chrome, owned by the session named "Agent teams capability") adds the same
  stripe-event migration as 698 (`0476_stripe_event_utc_and_unprocessable.sql` since 698 renumbered)
  and its own free-usage admission migration; both take their numbers after this branch's 0475.

If main has to be merged again, besides the steps above:

- `git merge-base --is-ancestor 6da3fa0582 origin/main` must hold. If pull request 704 landed with
  other commits, take main's `pnpm-lock.yaml` and `pnpm-workspace.yaml` and add `expo-device`
  again with `pnpm install --lockfile-only`.
- Two branches that take the same migration number do not conflict in git. Look for a duplicate
  number and run the empty-database apply before pushing.
- Queue only when the required checks are green on the final head and `origin/main` is still the
  commit that was merged; `gh pr merge` before that turns on auto-merge instead. Never `--admin`.
- Update the pull request body with the final number and the checks at the final head. Record
  the verification with `pnpm evidence:record` at that head, not before.
- Another session relayed an owner instruction on 2026-12-19: everything on main by the end of the
  day, then only `main` left. Deleting this run's branches and worktrees needs the owner's
  confirmation in this session first; do not delete what other sessions made.

### 2026-12-19, later: main merged again, the citation fix, and the trust-claims date

- f5775103b2 merged main d903c5a940 (the web-flaws stack and the gate fix, pushed straight to
  main). One conflict, `apps/web/lib/workflows/cloud-agent-workflow.settle.test.ts`: kept main's
  `readPersistedAssistantTurn` import and its "how a leg ended" block, then this branch's partial
  completion test. Knowledge base and feature matrix rebuilt. Checks on the merged tree: web
  Vitest in three shards, 57,582 pass and 0 fail; mobile `pnpm test`, all but one.
- That one was `MessageContentRenderer.surfaces.test.tsx`, "asks before handing a mailto citation
  to Mail". Main's bf37bc6586 (WEB-CITATION-BLOCK-URL-VALIDATION-01) made `parseCitation` keep
  http and https only, so the phone lost the mailto citation; the test failed on main too.
  03d9db5f0b keeps the unchecked address beside `href` and lets only `assistantFence` apply
  `safeHref`: the web card still links http and https only, and the native path keeps mailto
  behind its question. Pull request 705 carries the same commit as d68b9c60e0. Pull request 710,
  which widened the parser instead, was closed by its session.
- CI on 03d9db5f0b: 59 checks passed, 1 failed. "JS tests (web 3 of 3)" failed only on
  `apps/web/app/trust/trust-claims-index.test.ts`: 28 rows of `docs/compliance/trust-claims.json`
  were last reviewed 2026-09-21 and passed the 90-day limit at 00:00 UTC on 2026-12-20, while the
  shard was running. `pnpm check:trust-claims` fails the same way on every tree, main included, so
  the push hook and a merge-queue run fail too. A rerun cannot pass.
- The connectors session's fix is pull request 712: b419910e95 on top of 4433a45186. It re-checks
  31 rows, moves the review date of the 23 that still hold and corrects eight, with new versions
  of the trust page and the India notice. Do not edit `docs/compliance/trust-claims.json` here.
- 3e4a2abb66 merged b419910e95 with no conflict. On the merged tree: `check:trust-claims`,
  `check:policy-versions`, `check:privacy-claims`, `check:security-claims` and `check:em-dash`
  pass; web trust, status, privacy and policy archive tests, 27 files and 318 pass; the workflow
  settle test, 69 pass; unified-chat markdown suite, 1,009 pass; mobile `MessageContentRenderer`
  suites, 263 pass; knowledge base test, 12 of 12; feature matrix unchanged; defect register
  1,328 rows with no duplicate ID. Two evidence records were added at 3e4a2abb66. The whole web
  and mobile suites were not rerun here after this merge; CI runs them.
- Next: push once, then claim 0475 with the integration session when "CI complete" is green, and
  queue only on its reply. If pull request 712 lands on main first, nothing changes for this
  branch: it already holds both commits.
- Code scanning on 03d9db5f0b: CodeQL green and no alert added. Alerts 1081 to 1084
  (`apps/cli/src/tui/tui_app.rs`) are fixed in pull request 705. Alert 1075
  (`apps/web/lib/server/email-pseudonym.ts`) hashes an email address, not a password; the
  integration session leaves it to the owner to dismiss.

### 2026-12-20: 0475 confirmed, the fixed landing order, and the merges of 708 and 705

- CI on 3bfde5810e finished green at 23:49 CST on 2026-12-19: 61 checks passed, none failed, and
  CodeQL added no alert. The integration session confirmed `0475_mobile_push_session_lifetimes`
  for this branch. Pull request 698 has since renumbered to 0476 through 0484.
- 707 was not queued. Pull request 708 was first in the merge queue and both append to
  `audit/ledger/verification-records.jsonl`, so the queue could not build main, 708 and 707
  together. GitHub shows a pull request as clean against main only; before queueing, trial-merge
  the head against whatever is queued ahead (`git merge-tree --write-tree --name-only`).
- The integration session trial-merged every pair of the eleven open pull requests (41 of 55
  conflict) and fixed the order: 708, 705, 707, 698, 700, 706, 711, 709, 714, 715, 680. Each
  merges its predecessors' heads before it pushes, so its CI overlaps their landings.
- 98a67d3419 merged 708 (5218a9db67). One conflict, the evidence ledger. Rule for every later
  merge: take the incoming side's lines first and append this branch's own after them, so merges
  differ by a suffix only; a whole line must never repeat.
- 4cf7bae5fa merged 705 (f7546cc6cf). `MessageSkeleton.tsx` keeps both imports. `MessageBubble.tsx`
  passes `rendersResearchPlan: Boolean(research)` and 705's `rendersWorkPlan` with this branch's
  awaiting-approval condition inside it; the shared notice treats the two flags alike. The five
  knowledge base index files were regenerated with `04_build_indexes.py` and `06_finalize.mjs`.
- Do not run a full knowledge base rebuild on a tree that holds 708 until pull request 714 lands:
  708 edited `knowledge-base/40-systems/connectors-plugins-and-skills.md` by hand with no build
  input, so a full rebuild reverts that page and `pnpm test:knowledge-base` fails on its last
  test. The page is kept here as 708 wrote it and no build input was added on this branch.
- Checks on 4cf7bae5fa: mobile type check clean; mobile `pnpm test`, 1,225 Jest suites and 14,945
  tests pass, 0 fail; CLI `usage_summary` tests, 46 pass; unified-chat suite, 3,891 pass; web
  Vitest in three shards, 57,640 pass and 0 fail. `pnpm test:knowledge-base` passes 11 of 12; its last
  test names only the connectors page and the three index files that depend on it. No evidence
  record was added for this merge, so that the ledger stays a suffix for the branches that have
  already merged this head; the pull request body carries the numbers.
- Pushed once as 341df4911f at 01:12 CST. What followed is in the next section.
- CROSS-CITATION-CARD-LINK-POLICY-01 (41778a4ed6) records that the web citation card links http
  and https only while the web's other links and the cards on mobile, VS Code and Chrome also
  admit mailto. It is an open product choice, not a blocker.

### 2026-12-20, later: landed on main inside pull request 713

- CI on 341df4911f finished green at 05:34 CST: 62 checks passed, none failed, and every CodeQL
  analysis passed. 707 was never queued by itself.
- Why: pull request 705 was removed from the merge queue at 11:29 UTC with `checks_timed_out`. The
  queue allows 180 minutes, a full run takes about 165 with free runners, and 705's run never got
  a runner. The integration session changed the rule: one queue entry at a time, the highest green
  pull request in the stack, with everything beneath it landing inside it.
- Pull request 713 (dc013e6daa, which contained 341df4911f) entered the queue at 12:50 UTC and
  merged at 13:42 UTC as 6753e77ed4. GitHub marked 705 and 707 merged in the same minute.
- Checked on main at 6753e77ed4: it contains 341df4911f; `0475_mobile_push_session_lifetimes.sql`
  is byte for byte this branch's file and the only 0475 file (the chain ends at 0485); the four
  migration allowlist entries, all 406 evidence lines and this branch's register rows are there,
  with no repeated line and no duplicate id; the only mobile files that differ from 341df4911f are
  six that f7684ddbe2 and 815b328985 changed. Main differs from 713's head only by the dependency
  update of pull request 702.
- Of the 140 files outside `apps/mobile` that this branch's own commits changed, 98 are identical
  on main. The rest were only added to or were changed by later named commits, except two that
  were read: the Free refusal builder in `request-processor.ts` gained Chrome's `reason` field
  and still passes `free_reason` through to the body the phone reads, and five register rows of
  other surfaces were reworded by their owners.
- Level reached: on main. Not deployed, and no production migration applied by this work. The
  record on main (`scripts/config/production-migrations-applied.json`) says 0469; the integration
  session reports that production itself is at 0473 and corrects the record after its deploy.
  Either way 0475 is not applied yet and must be applied before the web deploy that carries this
  branch's code. The integration session runs that deploy when the owner asks.

Open after landing, mobile:

- The iOS simulator smoke waited 20 seconds for the first screen, which follows launch by about a
  minute on hosted runners; it passed only while the recorder was slow to start (job
  156193694282 failed on it). 2c899e824b gives the first screen its own four minutes. It is
  statically checked, rides in the tail of the chain, and has its first real run there.
- A question whose parent row the server does not hold is refused with 503
  `user_message_persistence_failed` before any model request. The server saves a phone's Free
  answer only through the sync push (it saves one itself only on its Free Auto path, which the
  phone does not use), so a follow-up to a Free answer the push has not delivered meets it. The
  widest path is a follow-up queued during the answer, which `flushDeferredSend` releases while
  the push is still running. Read from the code, not seen on a device.
  - Pull request 680 lands a guard for a paid follow-up: it goes without the server-save fields
    until the push has delivered the parent (MOBILE-CLOUD-TURN-HELD-FOR-PUSH-01).
  - The sends that still meet the 503, a Free follow-up among them, are
    MOBILE-UNPUSHED-PARENT-503-01; a device run of a Free follow-up queued during an answer
    comes first.
  - Opening a chat before its last turn is pushed moves the thread back
    (MOBILE-REOPEN-BEFORE-PUSH-ORPHANS-TURN-01).
  - The rule in `serverSavedTurn` for a question carrying inlined document text was
    unreachable and is removed (MOBILE-DOC-TEXT-SAVE-RULE-DEAD-01, closed). A Cloud send
    uploads every attachment or stops, so its wire text is what was typed; a test in
    `cloud-live-turn-state.test.ts` pins that, and fails if a Cloud path ever inlines text.
    A turn with a document is saved by the server like any other.
- Pull request 709 carries four mobile rows to close once it lands, with a device run of the
  journey where a paid account sends before its plan loads, and of a refused first send, still
  owed:
  - MOBILE-SAME-CHAT-DOUBLE-SEND-WINDOW-01
  - MOBILE-NEWCHAT-REFUSED-SEND-EMPTY-CHAT-01
  - MOBILE-NEWCHAT-REFUSAL-LATE-KEYS-STAY-BEHIND-01
  - MOBILE-TYPED-VIDEO-RENDER-TIER-01
- CROSS-CITATION-CARD-LINK-POLICY-01 waits for the owner's choice of one link rule.
- Still waiting on the owner from the readiness run: simulator access to the iPad Pro 13-inch,
  and the "Allow" tap on "Share with AI providers?" on AGI-L4.
- The lane branches and worktrees in the allocation table are all contained in main and hold no
  uncommitted work. None has been deleted; that waits for the owner's word.
