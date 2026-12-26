# apps/mobile

Status: Current
Owner: Mobile surface maintainers
Last updated: 2026-12-26

The Expo and React Native surface, built for the App Store and Google Play. The
repository-wide map is in `ARCHITECTURE.md`; the rules that govern changing any
of it are in `AGENTS.md`. What the app does, what it keeps on the phone, its
endpoints and what has been seen working are in
`knowledge-base/30-surfaces/mobile.md`. The app is unpublished: the release state
is `src/features/release-state/mobileReleaseState.json`.

## Shape

| Directory       | Holds                                                          |
| --------------- | -------------------------------------------------------------- |
| `app`           | Expo Router routes: `(app)`, `(auth)`, `(public)` and `legal`  |
| `src`           | Features, navigation, integrations, i18n, theme and shared UI  |
| `components`    | UI primitives (`components/ui`) the screens compose            |
| `services`      | Device-side services the features call                         |
| `storage`       | The on-device database and its repositories                    |
| `stores`        | App state stores                                               |
| `lib`           | Device helpers: egress guard, TLS pinning, send queue, MMKV    |
| `native`        | Config plugins and native module glue                          |
| `store-listing` | Store metadata and reviewer notes, not developer documentation |

**The native projects are generated.** `apps/mobile/ios` and
`apps/mobile/android` are gitignored and produced by prebuild. A native change
goes through a config plugin under `native`, never through a hand edit to
generated output, because the next prebuild discards it.

The Android share-intent plugin leaves any `MainActivity.kt` containing
`rewriteShareIntent` unchanged. Plugin fixes therefore require a clean release
prebuild from a fresh generated Android project, followed by a new native build;
rerunning the plugin on an already patched project or shipping a JavaScript-only
update does not apply them. Preserve any local native changes before regeneration.

## Switches

Two files decide what a build contains. `app.config.js` reads both, so a change to
the second, or to `dispatch` or `companion` in the first, needs a new native build.
The purchase switch also needs a new store review. The server cannot change either.

| File                                       | Decides                                                                                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/v1FeatureFlags.ts`                    | Which v1 features exist in the app. A plan is checked by the server, not here                                                                 |
| `src/features/billing/storePurchases.json` | Whether the app sells anything. While `nativePurchases` is false it shows no purchase path and the Android build drops the billing permission |

`app.config.js` leaves background tasks and pairing links out of a
build while `dispatch` is off; pairing links need `companion` as well.

## Permissions a person is asked for

`app.config.js` holds every purpose text and the plugins that declare them. Each
one is asked when the feature is first used.

| Permission             | Used for                                                           |
| ---------------------- | ------------------------------------------------------------------ |
| Camera                 | Scanning documents, attaching photos                               |
| Microphone, speech     | Voice input and voice conversations                                |
| Photos                 | Attaching picked photos; saving images the person chooses to save  |
| Calendars, reminders   | Answering about the person's schedule; adding entries they confirm |
| Face ID or fingerprint | Unlocking the app, when App Lock is on                             |
| Notifications          | Replies and finished work                                          |

Location, contacts and health data are not requested. `blockedPermissions` in the
same file keeps permissions out that a dependency would otherwise add.

## Commands

| Task                | Command                                              |
| ------------------- | ---------------------------------------------------- |
| Metro dev server    | `pnpm --filter @agiworkforce/mobile dev`             |
| Run on iOS          | `pnpm --filter @agiworkforce/mobile ios`             |
| Run on Android      | `pnpm --filter @agiworkforce/mobile android`         |
| Run on a real phone | `pnpm --filter @agiworkforce/mobile ios:device:dev`  |
| Unit tests          | `pnpm --filter @agiworkforce/mobile test`            |
| Typecheck           | `pnpm --filter @agiworkforce/mobile typecheck`       |
| Lint                | `pnpm --filter @agiworkforce/mobile lint`            |
| Detox smoke         | `pnpm --filter @agiworkforce/mobile test:e2e:ios:ci` |

`test` runs the Node script tests first and then Jest, because a broken release
script otherwise only shows up at release time.

## Guards this surface has of its own

| Guard                       | What it refuses                                                |
| --------------------------- | -------------------------------------------------------------- |
| `check:expo-deps`           | a dependency version Expo's SDK does not support               |
| `check:tls-pins`            | a production build whose certificate pins are missing or stale |
| `pnpm check:no-hex-mobile`  | a literal colour where a token belongs                         |
| `pnpm check:mobile-hygiene` | the surface-level structure rules                              |

The last two run from the repository root and are part of the guard chain.

## Releasing

Every release script lives under `scripts/release`. The preflight
(`pnpm --filter @agiworkforce/mobile release:preflight`) is what decides whether
a build is worth starting; the verifiers beside it check store associations,
privacy declarations and store listings, and each has a Node test next to it so
the verifier itself is exercised in CI. The workflow is
`.github/workflows/release-mobile.yml`.

Store screenshots are generated, not captured by hand:
`pnpm --filter @agiworkforce/mobile screenshots:required` produces the sizes the
stores demand, and `screenshots:verify` checks one of them before submission.
