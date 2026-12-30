# AGI Mobile production readiness, iOS and Android (2026-12-13)

Status: Current
Owner: Mobile maintainers, with the founder for the owner steps and decisions
Last verified: 2026-12-19
Purpose: Whether AGI Mobile is ready for a first public store release on each platform, what the
readiness run fixed, and what remains open, blocked or for the owner to decide.
Retention: Delete when both platforms have a first approved store release and every item under
Open is closed or moved to its owner.

## Verdict

| Platform | Verdict                                                                              | Why                                                                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS      | Ready for internal testing (TestFlight); not ready for App Review                    | The new-customer journey passes on an iPhone simulator with a Release-configuration build. Before submission: owner steps (APNs key, export compliance basis, guideline 3.1.3(b) decision, production deploy in order), a first run on a real iPhone and iPad, and the iPad pass (MOBILE-IPAD-NOT-EXERCISED-01, High).           |
| Android  | Ready for internal testing (Play internal track); not ready for the production track | The new-customer journey passes on an emulator with the dev client, and the release APK launches to the age screen in 1.4 s with no crash. Before release: Firebase configuration for push (no FCM in any local build), a review account in Play Console (MOBILE-ANDROID-REVIEWER-NO-USABLE-PATH-01), and a run on a real phone. |

Internal test builds talk to the production server, which does not run this branch's server
half: migration 0475 and the push session fence, the durable-run attribution fix (b3fe3ce287),
the route ranking fix (ec69bcc3b5), the Free refusal reason (`free_reason`) and the Code send
replay. So for either platform, internal testing starts only after this branch is merged,
migrations 0470 to 0475 are applied to production (this branch's is 0475), and the web app is
deployed; then the phone builds are made.

Nothing in this file is a physical-device or production result. Every result is from an iOS
simulator or an Android emulator against a local server.

## Method

- **Team.** One lead and lane owners for lifecycle and accounts, interface, conversation,
  workspace (projects, Library, connectors), native features and reliability. They drove the app
  by hand, fixed each defect at its owner, replayed the journey on the device and ran the tests.
  Security-relevant fixes went to an independent reviewer before merging; the last four sign-out
  follow-ups (2eb7363f2f to c58791fe24) merged after the re-review and were not reviewed again. A
  final tester who
  wrote none of the fixes ran the new-customer journey on clean devices.
- **Local stack.** The web server from this branch on a local Postgres, the Clerk development
  instance, Stripe test mode for web billing, S3-compatible storage on the Mac, and real managed
  model providers. iOS used a local HTTPS origin behind a CA the simulators trust; Android used
  plain HTTP over `adb reverse`, because an emulator release build cannot trust a user CA.
  Setup: `docs/work/mobile-readiness/devices.md`.
- **Build tiers.** A: dev client from Metro (`APP_ENV=development`). B: Release configuration
  with its JavaScript bundled, on the local stack. Production-configuration builds were used for
  packaging checks only (16 KB page size, download size, release scripts). Builds stayed local on
  the owner's instruction; no EAS, TestFlight or Play upload.
- **Devices.** iPhone 17e, 17, Air, 18 Pro and 18 Pro Max simulators on iOS 27.2; Android
  emulators on API 36 and API 31. The iPad simulator was booted once but not driven: the
  simulator tool was never granted access to it.
- **Evidence.** Screenshots and logs under `~/agi-qa/evidence/mobile-readiness-1213/<lane>/` on the
  test Mac; runtime and automated records dated 2026-12-13 in
  `audit/ledger/verification-records.jsonl`.

## What changed

Branch `fix/mobile-production-readiness` holds 297 commits over main 241fadb64b, 204 of them fixes
or features, across 619 files. At 729ab727c6 every check this branch touches passes: `pnpm
typecheck:all`; all 236 guards of `pnpm check:llm-operability`; the web Vitest suite in its three
CI shards (57,086 tests) and the routing and cloud-contracts suites; and the full mobile Jest suite
(14,936 tests, last run at b6813bec64, with no mobile file changed since). Under the full sharded
web lane two web test files outside this branch failed once each and pass alone
(WEB-TESTS-FLAKY-UNDER-SHARDS-01), so the signed `ci:prove` proof was not written; the shards
passed when run one at a time with the lane's environment. The final iOS Release build at
f11a7452d8 launched signed in to Cloud and showed the new Free copy
(`~/agi-qa/evidence/mobile-readiness-1213/lead/ios/90-91`).

On 2026-12-19 main 75b4858aeb was merged into the branch (ab7455b1ab) for landing. On the merged
tree at f4904f8339 the same checks were run again: the type check passes; 234 of 236 guards pass
and the web suite passes 57,176 tests with one failure, where the two guards and the one test fail
on main itself because of dates that have passed (two expired security waivers and a hard-coded
period end), not because of this branch; mobile Jest passes after two fixes the merge exposed (an
old plan id in tests, and the release verifier not expecting the `/chat/<uuid>` association path
this branch added, which the mobile script tests catch and the earlier Jest-only runs did not).
No device was run after the merge. The landing state is on `docs/work/mobile-readiness/board.md`.

Fixes with the widest effect:

- Cloud replies the phone does not finish are saved by the server (MOBILE-CLOUD-TURN-PERSISTENCE-01).
- Durable agent runs start again on every surface: since 2026-12-08 the workflow input schema
  refused the `surface` attribution field and every durable turn fell back to the request. The
  defect is on main since 2d30c0dfd4 (2026-12-08); whether production runs that commit is
  unknown. The fix, b3fe3ce287, is only on this branch.
- Chat and Work are one composer with Run as task in the + sheet (D-2026-12-13-01).
- Sign-out and push: a phone's push registration ends with the session that signs out, a late
  registration cannot restore a signed-out account's notifications, and a local wipe retires the
  push token first (migration 0475; the core fence was accepted by an independent security
  review).
- A resent Code goal follows the same turn instead of starting a second paid one, and a finished
  turn is never rewritten as failed (MOBILE-CLOUD-CODE-SEND-UNCERTAIN-01).
- Android: the drawer no longer sticks open, the home screen no longer goes dead after a cold
  start, and a reload no longer re-opens the last shared item or link.
- Links from outside the app can no longer start the microphone or read files; notification taps
  open only allow-listed routes and refuse another account's alerts.
- Caches: authenticated responses stay out of the iOS URL cache, private images stay off disk,
  and picked attachment copies are removed at sign-out.
- iPad: twenty layout findings fixed in code (reading column, form cards, page sheets, 44 pt
  targets), and hardware-keyboard commands on iOS (Return sends, Cmd+N, Esc). None is seen on an
  iPad yet.
- Unverified on device but tested: the stalled-stream notice says interrupted, not stopped, and
  offers Continue.

## Final acceptance (independent tester, build 232909581c)

| Journey                                                                        | iOS (simulator, tier B)                                                                                                                                                                      | Android (emulator, tier A)                                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| First launch, age, onboarding                                                  | pass                                                                                                                                                                                         | pass                                                       |
| Sign-up with email code and password, Terms, provider consent                  | pass                                                                                                                                                                                         | pass                                                       |
| One composer, Run as task in the + sheet (Free shows it locked with the plans) | pass                                                                                                                                                                                         | pass                                                       |
| Streamed reply, stop, regenerate, copy, edit (seeded premium account)          | pass                                                                                                                                                                                         | pass                                                       |
| One turn per offered Cloud model                                               | 8 of 8                                                                                                                                                                                       | 6 of 8 clean; 2 with raw gateway text                      |
| Rich rendering (heading, list, table, code, math, link)                        | pass                                                                                                                                                                                         | pass                                                       |
| Run as task across 60 s in the background, durable run                         | pass                                                                                                                                                                                         | inconclusive                                               |
| Project with a chat, synced across platforms                                   | pass                                                                                                                                                                                         | pass                                                       |
| Library upload                                                                 | fail on the local stack (the server builds the upload URL from its internal port behind the local TLS proxy; SELFHOST-UPLOAD-ORIGIN-BEHIND-PROXY-01); hosted production passed earlier (M38) | pass                                                       |
| Connectors; live voice open and close                                          | pass                                                                                                                                                                                         | connectors pass; voice blocked (no speech on the emulator) |
| Notification tap from background                                               | pass (simulated push)                                                                                                                                                                        | blocked (no FCM in the dev build)                          |
| Push registration and its end at sign-out                                      | pass (no 403)                                                                                                                                                                                | blocked                                                    |
| Terminate and relaunch                                                         | pass                                                                                                                                                                                         | pass                                                       |
| Offline cold start                                                             | not run                                                                                                                                                                                      | pass                                                       |
| Plan and usage, no purchase control                                            | pass                                                                                                                                                                                         | pass                                                       |
| Settings; Report a problem with a chat reference                               | pass                                                                                                                                                                                         | pass                                                       |
| Hardware Return sends once                                                     | pass                                                                                                                                                                                         | not applicable                                             |
| Sign out, sign in again                                                        | pass                                                                                                                                                                                         | pass                                                       |
| Release APK cold launch                                                        | not applicable                                                                                                                                                                               | pass (1.4 s to the age screen, no crash)                   |

Free-plan turns were refused throughout the final run because another session had spent the
shared Free pool on the local database; the paid steps used the seeded premium account.

## Open

High, blocking a public release:

- MOBILE-IPAD-NOT-EXERCISED-01: the iPad pass needs the simulator tool's access to the iPad
  simulator, then a real iPad.
- MOBILE-PUSH-APNS-CREDENTIALS-01: no APNs key in the Expo project (owner).
- MOBILE-EXPORT-COMPLIANCE-WEBRTC-01: the export-compliance answer (owner decision).
- MOBILE-ANDROID-REVIEWER-NO-USABLE-PATH-01: closed on 2026-12-29. On a device that cannot run a
  local model, one tap now leads to Cloud sign-in, and Play Console holds a review account.
- MOBILE-ANDROID-LAUNCH-REVIEW-REMOVAL-01: Play's "does not open" rejection is not reproduced; the
  release APK opened in 1.4 s on the emulator.

Medium, worth fixing before release: MOBILE-PUSH-RELEASE-BYPASS-01, MOBILE-SIRI-ROTATION-DISABLE-01,
MOBILE-CSS-INTEROP-STATE-RETENTION-01, OPENROUTER-ACCOUNT-ZDR-01 (check the production OpenRouter
account's retention setting), WEB-CLOUD-CODE-KEY-PER-ATTEMPT-01 (web). After the run the register
holds 141 MOBILE- rows: 5 High, 47 Medium, 89 Low. The full list is the MOBILE- rows of
`audit/registers/known-flaws.md`.

Found by the final acceptance run and fixed the same day, then seen on an iPhone simulator dev
client and in the final live smoke below: CHAT-WORKFLOW-RAW-FAILURE-REASON-01 (raw gateway text appended to replies on every surface; the
router ranked an untried route above a measured healthy one, ec69bcc3b5, and a retried provider
attempt no longer counts as a failed step, 131a057612), FREE-POOL-LIMIT-COPY-01 (the phone words
every Free refusal itself and never says Upgrade, c3221748bd, 9c4246683c), MOBILE-STOP-SLOT-LAG-01
(a press that began on Stop never opens live voice, b85ba38549, 9b9b02ace8), the approvals chip
and the assistant's name in Personalization. A crash seen once after closing live voice was a dev
client reload and did not occur on the Release build in 3 runs.

Final live smoke at f11a7452d8 (seeded premium account, 5 provider turns per platform): on the
iOS Release build and the Android dev client, Claude Haiku 5.5, Gemini 4 Hydrogen and Claude
Sonnet 5.5 replies were clean, and all 10 turns took the direct provider route with no OpenRouter
attempt. Send showed Stop at once on iOS, and Stop mid-stream showed "Response stopped." on both
platforms. On iOS a press held from Stop until after the reply ended did not open voice. The same
hold on Android was inconclusive, because the dev client showed Send for 0.3 to 1.5 s after Send
(MOBILE-ANDROID-SEND-TO-STOP-DELAY-01). Evidence:
`~/agi-qa/evidence/mobile-readiness-1213/final-smoke/`.

Not verifiable on this Mac or in this run:

- Speech: the Mac has no audio input, so dictation, transcription, the spoken reply and barge-in
  are unverified on both platforms.
- iOS Library and attachment upload on the local stack (see SELFHOST-UPLOAD-ORIGIN-BEHIND-PROXY-01).
- Remote push through APNs or FCM; universal links and App Links (need a signed build on the real
  domain); TestFlight and Play internal testing; performance on real hardware.
- Hardware-keyboard Esc, Cmd+N, Shift+Return, input-method composition and the iPadOS menu bar
  (the simulator tool cannot press them; Simulator.app is absent under this Xcode).
- iPhone Cloud checks that wait for the owner's consent tap on the AGI-L4 simulator: the Files
  picker, and a Code turn across the background.

## Owner decisions

- Apple guideline 3.1.3(b): whether a plan bought on the web may unlock features in an app that
  sells nothing in app. The app shows plan and usage with no purchase control.
- Export compliance basis (MOBILE-EXPORT-COMPLIANCE-WEBRTC-01).
- Android size: R8 minification is off and two on-device inference engines ship (llama.rn and
  ExecuTorch). Neither blocks Play.
- Whether a Free turn may replay earlier tool output from its history (it does, marked as outside
  content).

## Owner steps before a store submission

In this order:

1. Apply migrations 0470 to 0475 to production (production is recorded at 0469; this branch's
   migration became 0475 when main took 0474 for the plan rename), deploy the web app, and only
   then ship the phone build that sends `release=session`.
2. Upload an APNs key to the Expo project; add the Firebase configuration for Android push.
3. Put a review account (email and password, Free plan) in App Store Connect and Play Console.
4. Install TestFlight and Play internal builds on a real iPhone, a real iPad and a real Android
   phone, and repeat the final acceptance table there.
5. The remaining steps in `audit/live-check/ios-app-review-readiness-2026-12-03.md` (agreements,
   trader status, policy items).
