# Device setup for each lane (lead-verified 2026-12-13 on AGI-LEAD iPhone 18 Pro and AGI_LEAD)

Replace <UDID>, <AVD>, <SERIAL> (emulator-<port>), <PORT> (your Metro) and <WT> (your worktree) with your lane's values from the board.

## Metro (yours only), run in the background and wait for "Waiting on http://localhost:<PORT>"

    cd <WT>/apps/mobile && source ~/agi-qa/env.sh && NODE_OPTIONS=--max-old-space-size=4096 npx expo start --dev-client --port <PORT>

## iOS simulator

    source ~/agi-qa/env.sh; U=<UDID>
    xcrun simctl boot $U; xcrun simctl bootstatus $U -b
    xcrun simctl ui $U appearance dark          # interface also checks light
    applesimutils --byId $U --biometricEnrollment YES
    xcrun simctl install $U /Users/siddhartha/agi-qa/ios-dd-mobile-readiness/Build/Products/Debug-iphonesimulator/Mobile.app
    xcrun simctl openurl $U "agiworkforce://expo-development-client/?url=http%3A%2F%2Flocalhost%3A<PORT>"

Then tap "Open" on the system alert (simulator tool, or `maestro --udid $U test` a flow with `- tapOn: "Open"`, appId com.agiworkforce.app), wait 10 to 40 s for the bundle, and tap Continue on the one-time developer-menu intro. Face ID prompt: `applesimutils --byId $U --biometricMatch` (or `--unmatchFace` to test failure). Screenshot without the tool: `xcrun simctl io $U screenshot <file>`. A clean reinstall: `xcrun simctl uninstall $U com.agiworkforce.app` then install again (keychain survives an uninstall on iOS; `xcrun simctl keychain $U reset` clears it).

## Android emulator

    source ~/agi-qa/env.sh
    emulator -avd <AVD> -port <port> -no-snapshot-save -no-boot-anim -gpu host     # background
    adb -s <SERIAL> wait-for-device; adb -s <SERIAL> shell getprop sys.boot_completed   # repeat until 1
    adb -s <SERIAL> shell cmd uimode night yes
    adb -s <SERIAL> install -r /Users/siddhartha/Desktop/agiworkforce/.claude/worktrees/mobile-readiness/apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
    adb -s <SERIAL> reverse tcp:<PORT> tcp:<PORT>; adb -s <SERIAL> reverse tcp:3100 tcp:3100
    adb -s <SERIAL> shell am start -a android.intent.action.VIEW -d "agiworkforce://expo-development-client/?url=http%3A%2F%2Flocalhost%3A<PORT>" com.agiworkforce.app

Install WITHOUT `-g` so runtime permission prompts are real. Reverse ports are lost when the emulator restarts: run them again. Screenshot: `adb -s <SERIAL> exec-out screencap -p > <file>`.

## Rules

- Your Metro serves your worktree only; Fast Refresh reloads only your devices.
- The dev client is tier A (APP_ENV=development, local stack). Release behaviour is checked later on tier B builds made by the lead.
- When MinIO (G-2) or the HTTPS origin (G-3) is ready, the lead will send the extra reverse port or URL.

## Local object storage (G-2, ready 2026-12-13)

SeaweedFS S3 on 127.0.0.1:9000 (buckets agi-local-public, agi-local-private), wired into the :3100 server. iOS reaches it directly (ATS allows local networking). Android: `adb -s <SERIAL> reverse tcp:9000 tcp:9000` so presigned upload URLs on 127.0.0.1:9000 resolve.

## HTTPS origin (G-3, ready 2026-12-13, iOS only)

`https://localhost:3443` is a TLS proxy to :3100 with a local CA already trusted by all six AGI-* simulators (`xcrun simctl keychain <UDID> add-root-cert ~/agi-qa/https-proxy/ca.pem` re-trusts after an erase). Code paths that refuse plain http (live voice, sign-out push cleanup) need it. To use it, set `EXPO_PUBLIC_API_URL=https://localhost:3443` in YOUR worktree's `apps/mobile/.env.local` and restart your Metro with `--clear`. Android cannot trust this CA (system store only), so switch back to `http://localhost:3100` and restart Metro with `--clear` before an Android session. Batch your iOS-https work to limit switching. Say in each evidence record which origin you used.

## Dev clients rebuilt (2026-12-13, batch 2): use these from now on

- iOS (every lane): /Users/siddhartha/agi-qa/ios-dd-mobile-readiness-prodent/Build/Products/Debug-iphonesimulator/Mobile.app: production entitlements, no HTTP URL cache (MOBILE-URLCACHE), no forced RTL. Uninstall the old app first (`xcrun simctl uninstall <UDID> com.agiworkforce.app`).
- Android (every lane): same path as before (integration apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk, copy at ~/agi-qa/builds/mobile-readiness/app-debug-tierA.apk): /chat App Link filter, font-scale and nav-bar refresh on config change, no missing-sound channel error, no forced RTL. `adb install -r` keeps data; uninstall for a clean test.
- Integration JS now includes the Clerk resource cache (70da02f21b): Clerk loads offline from its cache.

## Storage over HTTPS (2026-12-13, later)

The server now presigns uploads to https://localhost:9443 (a TLS front for SeaweedFS with the same local CA). The app refuses plain-HTTP upload destinations that are not the API's own origin, which is the correct production rule. iOS simulators trust the CA, so chat attachments upload on iOS from either API origin. Android cannot trust the local CA, so direct (presigned) chat attachment uploads are a documented Android gap on this stack; Library uploads go through the server and still work on Android. Android: `adb reverse tcp:9443 tcp:9443` only if you test the failure path.

## Dev clients rebuilt (2026-12-13, batch 3): use these from now on

Same paths as batch 2 (iOS: ~/agi-qa/ios-dd-mobile-readiness-prodent/Build/Products/Debug-iphonesimulator/Mobile.app; Android: the integration app-debug.apk, copy at ~/agi-qa/builds/mobile-readiness/app-debug-tierA.apk). New native content: expo-device (feedback device model) and Reanimated FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS:false (fixes the Android drawer stuck open after a navigation during its close). Tier B release builds for the final acceptance: iOS ~/agi-qa/ios-dd-mobile-readiness-tierb/Build/Products/Release-iphonesimulator/Mobile.app (API https://localhost:3443), Android ~/agi-qa/builds/mobile-readiness/app-release-tierB.apk (static checks only on the emulator).

## Local database note (2026-12-13, final wave)

The shared local database `agiworkforce_dev` already holds another branch's migrations 0474 and
0475 (Stripe event, free usage admission) in its ledger. This branch's
push migration (`0475_mobile_push_session_lifetimes.sql` since the merge with main on 2026-12-19; it
was numbered 0474 on this branch until then) was applied to it directly with psql, outside the ledger:
it only adds a table and a nullable column and is idempotent, so a later ledger run of the
renumbered migration is safe. The migration tool reports drift on 474 for that reason.
