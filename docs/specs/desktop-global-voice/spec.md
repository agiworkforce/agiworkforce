# Desktop global voice

Status: In progress: the global shortcut ships; system-wide dictation stays refused (gates below)
Checked: 2026-12-12 against origin/main `241fadb64b`
Owner: Desktop dictation
Last updated: 2026-12-12

An OS-global dictation shortcut for the desktop product, and the ledger that
says why system-wide dictation is still refused in the native shell. Replaces
the plan document deleted in commit 9e800bba6d, whose phase list survives only in
git; the gates it defined are reproduced below with their measured
state so no one has to recover a deleted file to know where the feature stands.
Flaw: `DESKTOP-SYSTEM-DICTATION-UNWIRED-01`.

## Status on 2026-12-12

- The shortcut table, `HOST_SHORTCUT_CHOICES`, `defaultHostShortcut`, `DEFAULT_SHORTCUTS` in
  `apps/desktop/electron/garnishCore.ts` and the language rule were re-read on origin/main and match
  this document.
- `system_dictation_available()` is still a compile-time `false`
  (`apps/desktop/src-tauri/src/features/speech/dictation/coordinator.rs:36`). The dictation code
  has not changed since `97f0b01d49` (2026-09-05), and the gate table below is therefore still the
  state measured on 2026-09-05; no gate was re-measured on 2026-12-12.
- The open work is `DESKTOP-SYSTEM-DICTATION-UNWIRED-01` in `audit/registers/known-flaws.md`.
  Nothing else tracks it.

## Two shells, two different jobs

The Electron shell is the shipped desktop product. It owns the global
accelerator, the surfacing rules, and the settings entry. The Tauri shell is
the Rust capability layer; its OS-level input hook is real but its coordinator
still refuses every global-source session, so the hook only ever emits honest
`refused` events.

## Settings

Shell settings live in `settings.json` under Electron's `userData` directory
and are edited from the tray's Shortcuts submenu.

| Key                  | Default                    | Label (`SHORTCUT_LABELS`) |
| -------------------- | -------------------------- | ------------------------- |
| `quickAskShortcut`   | `Alt+Shift+Space`          | Quick Ask                 |
| `newChatShortcut`    | `Alt+Shift+N`              | New Chat Window           |
| `screenshotShortcut` | `CommandOrControl+Shift+2` | Screenshot to Chat        |
| `windowShotShortcut` | `CommandOrControl+Shift+1` | Window to Chat            |
| `voiceShortcut`      | `Alt+Shift+V`              | Dictation                 |
| `stopShortcut`       | `CommandOrControl+Alt+.`   | Stop Agents               |

`voiceShortcut` starts or stops dictation with the app unfocused. Labels are in
`apps/desktop/electron/garnishCore.ts`; Stop Agents cannot be set to none.

The defaults and their preset lists are owned by `HOST_SHORTCUT_CHOICES` and `defaultHostShortcut` in
`packages/contracts/local-runtime/src/host-bridge.ts`, and
`apps/desktop/src/lib/globalVoiceShortcut.ts` reads the dictation one from it.
Both shells read that contract, so the chord does not drift between them.

The tray submenu reports a chord that could not be claimed, distinguishing a
duplicate of another AGI Cloud shortcut from one another application already
holds. Two chords that differ only in modifier spelling or order are one chord;
registration order decides which entry keeps it.

## What a press does

| Shell state                     | Behaviour                                                                   |
| ------------------------------- | --------------------------------------------------------------------------- |
| Main window focused or visible  | Focuses it, focuses the composer, toggles capture                           |
| Main window hidden or minimised | Raises the surface Quick Ask raises, focuses the composer, toggles capture  |
| Quick Ask panel already open    | Targets the panel without closing it, focuses its composer, toggles capture |
| No window at all                | Notifies that AGI Cloud must be opened from the tray first                  |

A press toggles: the first starts capture, the second stops it. There is no
key-up from a registered accelerator, so hold-to-talk is not available on this
path.

The press drives the composer's own cloud capture, the same one its microphone
button runs, so stopping goes through the existing transcription, cleanup and
classification pipeline unchanged: a dictation transcript lands in the composer
draft and an action transcript still passes the computer-use consent gate. It
deliberately does not drive the in-app dictation store, whose transcription
goes through a native command this shell cannot reach, and which therefore
answers with placeholder text here.

Only the renderer AGI Cloud ships receives the press. The shell loads the
cloud app top-level with no preload and therefore no IPC receiver, so the press is logged and reported once
as unavailable rather than silently dropped.

## Language

The transcription request carries the user's language setting reduced to its
primary subtag, because the transcription slot rejects a region-qualified tag.
An unset or unrecognised value omits the field entirely, which leaves detection
to the provider. `apps/desktop/src/lib/voiceLanguage.ts` owns that rule and
draws its language list from `@agiworkforce/i18n`, the canonical owner.

## Release gates for system-wide dictation

`system_dictation_available()` is a compile-time `false` on every OS. These are
the gates that decide when it may change, and their state as measured from the
code on 2026-09-05.

| Gate                                                                                                    | State                                                             |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Listener start, stop and restart leak no threads or duplicate events                                    | Met, single-spawn hook with lifecycle tests                       |
| Holding and releasing the chord produces exactly one session                                            | Met, edge detector with key-repeat suppression and tests          |
| A focus change cannot inject into the wrong application or field                                        | **Not met**, no injection path exists                             |
| Secure fields receive no context read, transcript, clipboard or input                                   | **Not met**, no secure-field refusal exists                       |
| Local mode passes an offline network-denial test                                                        | Unverified                                                        |
| BYOK and managed modes show the target and never cross boundaries                                       | Partially met, no target is shown on the global path              |
| Device loss, sleep, crash, network loss, timeout and relaunch recover the transcript                    | **Not met**, no global capture pipeline exists; a release cancels |
| Unicode, emoji, RTL, CJK, code, Markdown and long text insert with undo                                 | **Not met**, no injection path exists                             |
| Dictionary and snippet precedence is deterministic                                                      | **Not met**, neither exists                                       |
| Overlay works on multiple monitors, full screen and reduced motion                                      | Unverified                                                        |
| No raw audio, transcript or surrounding text reaches logs                                               | Unverified                                                        |
| Notarised macOS, signed Windows, packaged Linux, updater and rollback pass on the feature-enabled build | **Not met**, needs a signed build                                 |

macOS is the intended first OS and still fails six gates, four of them because
the safe-target and injection work is not written and one because it needs a
signed, notarised build. Windows and Linux stay disabled behind the same
gates, plus Linux's UI Automation service, which is a permanent stub that
errors on every call.

Nothing here may flip the capability flag from settings or UI code.
