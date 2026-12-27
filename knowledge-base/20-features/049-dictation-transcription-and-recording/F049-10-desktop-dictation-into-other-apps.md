---
id: "F049-10"
type: "feature"
title: "Desktop dictation into other apps"
aliases: ["Quick Write", "AGI Quick Write", "Write anywhere", "Hold to dictate", "Dictate into other apps", "System-wide dictation", "Global dictation", "dictateIntoFocusedApp", "S49.28", "DESKTOP-SYSTEM-DICTATION-UNWIRED-01"]
area: "49 Dictation, transcription, and recording"
available_on: ["desktop"]
implementation: {web: "n/a", desktop: "built", mobile: "missing", cli: "n/a", vscode: "n/a", chrome: "missing"}
verification: {web: "n/a", desktop: "not seen by a person", mobile: "n/a", cli: "n/a", vscode: "n/a", chrome: "n/a"}
requirement_items: ["S49.28"]
depends_on: ["SYS-voice-and-media", "SYS-execution-boundaries", "SYS-subscriptions-entitlements-and-usage", "SYS-security-and-privacy", "SYS-model-catalog-and-routing", "surface:desktop", "mode:cloud", "api:POST /api/voice/transcribe", "api:POST /api/quick-write", "F049-09", "file:apps/desktop/electron/quickWrite/session.ts"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# F049-10 Desktop dictation into other apps

Quick Write in AGI Desktop on the Mac: hold a key in any app, speak and let go, and the words are typed there, cleaned up when that is on. The same feature writes or edits text on request. It is off until the person turns it on, works on macOS only, and never types into password fields, password managers or terminals.

Area: [49. Dictation, transcription, and recording](README.md). Requirement items: [S49.28](../../10-requirements/capabilities/049-dictation-transcription-and-recording.md#s4928).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | does not apply | does not apply | n/a |
| Desktop | partly built (this page lists unfinished parts) | built | not seen by a person |
| Mobile | not stated on this page | not built | n/a |
| CLI | does not apply | does not apply | n/a |
| VS Code | does not apply | does not apply | n/a |
| Chrome | not stated on this page | not built | n/a |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.

## 1. Purpose and user value

**What it does.** Lets a person dictate into any app by holding a key, and ask AGI to write or change text there by speaking or typing.

**Why it exists.** S49.28 requires a global desktop shortcut that dictates into the focused application. The founder asked for it at the level of Claude's Quick write and Wispr Flow on 2026-12-26 (doc: docs/decisions/2026-12-26-quick-write.md).

**Who uses it.** Mac desktop users who write in other apps such as mail, notes or editors.

**Problems it solves**

- Having to dictate in the product window and copy text across
- Typing by hand in other apps
- Copying text into a chat and back to have it changed

**Use cases**

- Dictate an email into the mail app
- Say or type what to write and have it appear at the cursor
- Select a paragraph and ask for a shorter one

## 2. User experience

**Where to find it**

- Settings, Desktop app, group 'Quick Write', switch 'Write anywhere' (apps/web/features/desktop-host/components/QuickWriteSettings.tsx). The group shows only when the shell offers Quick Write, which it does on macOS only (apps/desktop/electron/main.ts, startQuickWrite).
- Keys, each can be changed within a fixed list or turned off: Dictate, hold Right Command; Speak, hold Right Command and Right Option; Type, hold Right Option (QUICK_WRITE_CHORD_CHOICES in packages/contracts/local-runtime/src/quick-write.ts).
- Alt+Shift+V starts and stops a dictation without holding a key (apps/desktop/electron/main.ts, dictateFromShortcut).
- Web, phone, CLI, VS Code and Chrome: not applicable.

**Before you start**

- AGI Desktop on macOS, signed in.
- The switch turned on and confirmed in the native question 'Write into other apps with a held key?' (apps/desktop/electron/main.ts, confirmQuickWrite).
- macOS Accessibility and Microphone allowed for the app.
- Speech on the Mac itself needs macOS 26 or later and an installed language; otherwise AGI Cloud recognises it (doc: docs/specs/desktop-global-voice/spec.md).

**Screens and controls**

- A small panel low on the display under the pointer; it does not take the keyboard while a person talks (apps/desktop/electron/quickWrite/panel.ts).
- A field for a typed request, and a card with Insert, Copy and Try again for an answer or a long draft (apps/web/features/desktop-host/components/QuickWritePanel.tsx).
- The question 'Read the text in this window?' with Not Now, Read Once, Always and Never, drawn by the native helper (apps/desktop/electron/quickWrite/session.ts, readWindow).
- Settings: keys, 'Clean up dictation', 'Show words as you speak', words to recognize, model, reading windows, where speech is recognized, 'Mute other audio while you speak', 'Keep a list of requests', apps never typed into.

**Journey**

1. Turn on the switch and confirm; allow Accessibility and Microphone when macOS asks.
2. Click into a text field in another app.
3. Hold the Dictate key and speak. Words appear while speaking when the Mac recognises them itself.
4. Let go. The words are cleaned up, if that is on, and put in at the cursor.
5. For writing, hold the Speak key and say what to write, or hold the Type key and type it. Selected text is changed in place.

**What the person sees and gets**

- Text in the other app; nothing else is shown when it lands.
- When it cannot go in it is copied and the panel says why, for example 'Copied. There was no text field to write in.' (apps/web/features/desktop-host/lib/quick-write-view.ts).
- 'Written as you said it. Clean-up did not work this time.' when clean-up fails (apps/web/features/desktop-host/hooks/use-quick-write.ts).

**Settings**

- dictateIntoFocusedApp, the saved name of the main switch, default off (apps/desktop/electron/garnishCore.ts).
- quickWrite preferences with their defaults: DEFAULT_QUICK_WRITE_PREFERENCES in packages/contracts/local-runtime/src/quick-write.ts.
- Language and microphone come from the Voice settings.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Hold to dictate, with a tap or an ordinary shortcut doing nothing (apps/desktop/electron/quickWrite/gestures.ts).
- A press records for five minutes at most and then finishes by itself, so its words are kept (QUICK_WRITE_RECORDING_LIMIT_MS; apps/desktop/electron/quickWrite/session.ts, finishRecording).
- Text goes in once per press, into the app that was in front at the press and still is; otherwise it is copied (apps/desktop/electron/quickWrite/session.ts, insert).
- A password manager or a macOS sign-in prompt in front records nothing. Terminals and apps the person excluded are never typed into: the words are copied (apps/desktop/electron/quickWrite/apps.ts).
- Several lines for a code editor stay in the panel to be copied, and text over a selection that changed is held back (apps/desktop/electron/quickWrite/session.ts).
- Clean-up of four words or more, with Escape keeping the words as spoken (apps/web/features/desktop-host/hooks/use-quick-write.ts).
- Writing at the cursor or over the selection. Up to 600 characters and six lines go straight in; an answer or a longer text is shown first (apps/web/features/desktop-host/lib/quick-write-view.ts).
- The window in front is read only when a request needs it and the person allows it; private browser windows and password fields are left out (apps/desktop/electron/quickWrite/session.ts, readWindow).
- The list of requests and cleaned dictations is encrypted on the Mac, one for each account, and can be copied, exported and deleted (apps/desktop/electron/quickWrite/history.ts).
- One live run was seen, on macOS on 2026-12-26: hold Right Control, speech recognised on the Mac, words typed into TextEdit in under a second, clipboard unchanged. Every other journey is implemented and tested, not seen running.

**Incomplete**

- macOS only; no organization switch; saved words do not steer speech recognised on the Mac (doc: audit/registers/capability-gaps.csv, CAP-111).
- Most journeys have not been seen in the running app (CAP-112 in the same register).
- Replacing a selection puts in plain text, so bold and links are lost (doc: docs/specs/desktop-global-voice/spec.md).

**Present but disconnected or switched off**

- Off by default (apps/desktop/electron/garnishCore.ts).
- The server part has its own switch, quick_write (apps/web/lib/feature-flags/kill-switches.ts).
- The retained Tauri dictation module is separate and still refuses system-wide dictation (doc: docs/specs/desktop-global-voice/spec.md).

**Not available**

- Windows and Linux.
- Phone and Chrome extension: the capability ledger lists them as not built.

## 4. Required behaviour

**Established requirements**

- A global desktop shortcut dictates into whatever application is focused, not only the product window. (source: S49.28)
- System-wide dictation is a separate native subsystem, not a composer-only microphone. (source: docs/product/experience-contract.md)
- Terminals are never typed into; password managers and macOS sign-in prompts record nothing. (source: D-2026-12-26-09)
- Only a click on the question the native helper draws can let Quick Write read a window. (source: D-2026-12-26-08)
- The list of requests stays on the computer and is never sent to the server. (source: D-2026-12-26-07)

**Acceptance criteria**

1. With the switch off, holding a key over another app does nothing.
2. Holding the Dictate key over a text field and speaking types the words there once, on release.
3. A tap, or the key used in an ordinary shortcut, starts nothing.
4. In a terminal or an excluded app the words are copied, not typed.
5. Over a password manager or a macOS sign-in prompt nothing is recorded.
6. If another app comes to the front before the text is ready, it is copied and the panel says so.
7. After five minutes the recording ends by itself and its words are kept.
8. Selected text is replaced by the result; when the selection changed, the result waits in the panel.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- The panel is a page of the hosted app, so it needs a signed-in person and a page that loaded; dictation with clean-up off and speech on the Mac calls no server after that [inferred from use-quick-write.ts].

**Proposed improvements** (suggestions, not requirements)

- none

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| service | startQuickWrite, confirmQuickWrite | `apps/desktop/electron/main.ts` | Starts Quick Write on macOS, asks the native question before it is turned on, and checks what the page may write. |
| service | createGestures | `apps/desktop/electron/quickWrite/gestures.ts` | Turns held keys into one press: 180 ms for speech, 300 ms for typing; another key ends the hold. |
| service | createQuickWriteSession | `apps/desktop/electron/quickWrite/session.ts` | One press, from the key going down to the text landing; decides whether text is typed, copied or held back. |
| service | app rules | `apps/desktop/electron/quickWrite/apps.ts` | Kinds of app, terminals and password managers that are never typed into, private windows. |
| service | createQuickWriteService | `apps/desktop/electron/quickWrite/service.ts` | Listener state, the list for each account, export. |
| service | createQuickWritePanel | `apps/desktop/electron/quickWrite/panel.ts` | The one floating window, loaded once from /quick-ask/write and kept hidden. |
| service | createQuickWriteHistory | `apps/desktop/electron/quickWrite/history.ts` | The encrypted list of up to 500 entries. |
| service | createQuickWriteHelper | `apps/desktop/electron/quickWrite/helper.ts` | Runs and restarts the native helper. |
| service | native helper | `apps/desktop/electron/native/macos/agi-quick-write.swift` | Watches the keys, reads the focused field, types or pastes, recognises speech, mutes other audio, draws the question about a window. |
| config | Quick Write contract | `packages/contracts/local-runtime/src/quick-write.ts` | Keys, limits, preferences and the bridge both sides import. |
| screen | Quick Write page | `apps/web/app/quick-ask/write/page.tsx` | Route /quick-ask/write. |
| component | QuickWritePanel | `apps/web/features/desktop-host/components/QuickWritePanel.tsx` | What the panel shows: listening, the typing field, working, the draft card, messages. |
| hook | useQuickWrite | `apps/web/features/desktop-host/hooks/use-quick-write.ts` | Records, asks the server and hands text back to the shell. |
| component | QuickWriteSettings | `apps/web/features/desktop-host/components/QuickWriteSettings.tsx` | Settings, Desktop app, Quick Write. |
| endpoint | POST /api/quick-write | `apps/web/app/api/quick-write/route.ts` | Clean-up and writing, with the checks a chat message passes. |
| service | quick-write-service | `apps/web/lib/services/quick-write-service.ts` | Chooses the model route, reserves and settles usage, calls the model. |
| service | toggleGlobalDictation | `apps/desktop/electron/voiceDictation.ts` | Dictates into this app when Quick Write is off or this app is in front. |
| store | voice-input-store | `apps/web/features/chat/stores/voice-input-store.ts` | Cloud speech: uploads the recording to /api/voice/transcribe. |
| endpoint | POST /api/voice/transcribe | `apps/web/app/api/voice/transcribe/route.ts` | Dictation switch, then the shared transcription handler. |
| service | Tauri dictation module (retained) | `apps/desktop/src-tauri/src/features/speech/dictation/mod.rs` | Internal build only; not the public path. |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| The helper reports which watched keys are held; the shell starts a press after the hold time. | device | apps/desktop/electron/quickWrite/gestures.ts; apps/desktop/electron/quickWrite/helper.ts |
| The shell reads the app in front and its focused field, and refuses or opens the panel. | device | apps/desktop/electron/quickWrite/session.ts, start |
| The page records. The Mac recognises the speech when it can; otherwise the recording goes to the transcription route. | device or our servers | apps/web/features/desktop-host/hooks/use-quick-write.ts, listen |
| Clean-up and writing go to POST /api/quick-write with the words, the selection, the kind of app and the saved words. | our servers | apps/web/app/api/quick-write/route.ts |
| The server calls the model of the voice_rewrite slot, the one the person chose, or the utility route. | outside service | apps/web/lib/services/quick-write-service.ts, resolveQuickWriteRoute |
| The shell checks the app and field again and types, pastes or copies the text. | device | apps/desktop/electron/quickWrite/session.ts, insert |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Switch, keys, saved words, excluded apps, answers about windows | settings.json in the app's user data folder, not encrypted | no | kept until changed |
| Requests and cleaned dictations | an encrypted file for each account in the user data folder | no | the newest 500; deleted one by one or all at once by the person |
| Recording | in memory; sent to the server only when AGI Cloud recognises it | no | not stored |
| Usage of a clean-up or writing request | the usage ledger; the words are not stored | server | as other usage |

**Models and providers.** Clean-up and writing use the voice_rewrite slot by default, or a model the person picks from the catalog, which is used or refused and never swapped (apps/web/lib/services/quick-write-service.ts). Cloud speech uses the transcription slot.

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | Signed in. Signing in as another person loads the panel again and opens that person's list only (apps/desktop/electron/quickWrite/service.ts, accountIs). |
| Permissions | macOS Accessibility and Microphone, and the native confirmation. |
| Subscription | Clean-up and writing count toward the plan limits. Speech recognised on the Mac counts toward none; cloud speech is metered like web dictation. |
| Limits and metering | Five minutes a press; 20,000 characters put in; 200 saved words, the newest 60 sent; 500 list entries; rate limit quick-write (apps/web/lib/rate-limit.ts). |
| Feature flags | Server switches quick_write and dictation (apps/web/lib/feature-flags/kill-switches.ts). Setting dictateIntoFocusedApp. |
| Model compatibility | Any model offered to the account for writing; the transcription slot for cloud speech. |
| Provider restrictions | The person's privacy settings and the workspace policy apply as for a chat message (apps/web/app/api/quick-write/route.ts). |
| Local mode | 'On this Mac only' never sends the recording away. Clean-up and writing always use AGI Cloud. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| Opened outside the desktop shell | The page says 'Quick Write opens from the desktop app, over the app you are writing in.' | apps/web/features/desktop-host/components/QuickWritePanel.tsx |
| Accessibility not granted | Nothing listens; Settings says so and links to System Settings. | apps/desktop/electron/quickWrite/service.ts; apps/web/features/desktop-host/components/QuickWriteSettings.tsx |
| Another app came to the front | Copied, and the panel says so. | apps/desktop/electron/quickWrite/session.ts, insert |
| Password field that appeared meanwhile | Copied, never typed. | apps/desktop/electron/quickWrite/session.ts, refusalFor |
| Escape | Cancels a recording or a request; during clean-up it puts the words in as spoken. | apps/desktop/electron/quickWrite/session.ts, escape; apps/web/features/desktop-host/hooks/use-quick-write.ts |
| Language not installed with On this Mac only | The panel says the Mac cannot recognise the language yet and sends nothing. | apps/web/features/desktop-host/hooks/use-quick-write.ts |
| The key came up before the app in front was known | Nothing starts. | apps/desktop/electron/__tests__/quickWriteSession.test.ts |
| The helper stopped | The press ends and Settings offers Try again. | apps/desktop/electron/quickWrite/service.ts |
| Clean-up failed or offline | The words go in as spoken, with a note. | apps/web/features/desktop-host/hooks/use-quick-write.ts, dictated |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/desktop/electron/__tests__/quickWriteGestures.test.ts`: Holds, taps, two keys, the typing key.
- `apps/desktop/electron/__tests__/quickWriteSession.test.ts`: Where text goes, selections, reading a window, the recording limit, Escape, the list.
- `apps/desktop/electron/__tests__/quickWriteService.test.ts`: A list for each account, when it listens, what the page may write.
- `apps/desktop/electron/__tests__/quickWriteText.test.ts`: Text that may go in, kinds of app, the encrypted list, defaults.
- `apps/web/features/desktop-host/__tests__/QuickWritePanel.test.tsx`: Dictation and writing in the panel.
- `apps/web/features/desktop-host/__tests__/QuickWriteSettings.test.tsx`: Every setting.
- `apps/web/features/desktop-host/__tests__/QuickWriteListDialog.test.tsx`: The saved list.
- `apps/web/app/api/quick-write/route.test.ts`: The server route.
- `apps/desktop/electron/__tests__/voiceDictation.test.ts`: Dictation into this app.

**Test scenarios**

- **Hold to dictate**
  1. Turn on Write anywhere, confirm and allow Accessibility
  2. Click into a note
  3. Hold the Dictate key, speak, let go
  - Expected: The words appear at the cursor once.
- **Terminal**
  1. Bring Terminal to the front
  2. Hold the Dictate key, speak, let go
  - Expected: Nothing is typed; the words are copied and the panel says so.
- **Password manager**
  1. Bring a password manager to the front
  2. Hold the Dictate key
  - Expected: Nothing is recorded; a notification says Quick Write is off here.
- **Change selected text**
  1. Select a paragraph
  2. Hold the Speak key and say make it shorter
  - Expected: The paragraph is replaced by a shorter one.
- **Reading a window**
  1. With nothing selected, ask for a reply to the message on the screen
  - Expected: A native question asks before the window is read; Not Now leaves it unread.
- **Switch off**
  1. Turn Write anywhere off
  2. Hold the Dictate key over another app
  - Expected: Nothing happens; Alt+Shift+V dictates into AGI Desktop.

**Where to look when it fails**

- Console warnings that begin with '[quick-write]'.
- Desktop telemetry events with domain voice_shortcut.
- Server log events quick_write_completed and quick_write_failed.

**Hands-on test plans**

- Desktop: [70-qa/test-plans/desktop/049-dictation-transcription-and-recording.md](../../70-qa/test-plans/desktop/049-dictation-transcription-and-recording.md)

## 10. Gaps and dependencies

- **macOS only, with no organization switch, and saved words do not steer speech recognised on the Mac** Affects: Windows and Linux desktop; workspaces; people with unusual names and terms. Evidence: audit/registers/capability-gaps.csv, CAP-111. Work needed: See CAP-111.
- **Most Quick Write journeys not seen in the running app** Affects: All. Evidence: audit/registers/capability-gaps.csv, CAP-112. Work needed: Run them on a Mac and record each result.
- Not built on: Mobile, Chrome (from the capability ledger).

**Depends on**

- SYS-voice-and-media
- SYS-execution-boundaries
- SYS-subscriptions-entitlements-and-usage
- SYS-security-and-privacy
- SYS-model-catalog-and-routing
- surface:desktop
- mode:cloud
- api:POST /api/voice/transcribe
- api:POST /api/quick-write
- F049-09
- file:apps/desktop/electron/quickWrite/session.ts

## Unknown

- How the journeys other than the one run seen behave in the running app.
- Whether the helper works in a packaged, notarised build; no run is recorded.
