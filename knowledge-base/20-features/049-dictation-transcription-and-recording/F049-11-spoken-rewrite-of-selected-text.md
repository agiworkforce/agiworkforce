---
id: "F049-11"
type: "feature"
title: "Spoken rewrite of selected text"
aliases: ["Spoken rewrite", "Voice rewrite of selected text", "Speak an instruction to rewrite selected text", "S49.29", "Quick Write"]
area: "49 Dictation, transcription, and recording"
available_on: ["desktop"]
implementation: {web: "missing", desktop: "built", mobile: "missing", cli: "missing", vscode: "missing", chrome: "missing"}
verification: {web: "n/a", desktop: "not seen by a person", mobile: "n/a", cli: "n/a", vscode: "n/a", chrome: "n/a"}
requirement_items: ["S49.29"]
depends_on: ["F049-10", "surface:desktop", "SYS-voice-and-media", "SYS-chat-turn-pipeline", "SYS-model-catalog-and-routing", "SYS-subscriptions-entitlements-and-usage", "SYS-local-inference", "F049-09", "api:POST /api/voice/transcribe", "surface:web"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# F049-11 Spoken rewrite of selected text

Select text and speak an instruction such as 'make this shorter' to have it rewritten. AGI Desktop on the Mac has it in Quick Write, in any app. No other app has it. Nearby pieces are different: clean-up of dictated text, voice-command detection, and a typed rewrite of selected page text in the Chrome extension.

Area: [49. Dictation, transcription, and recording](README.md). Requirement items: [S49.29](../../10-requirements/capabilities/049-dictation-transcription-and-recording.md#s4929).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | not built | not built | n/a |
| Desktop | built | built | not seen by a person |
| Mobile | not built | not built | n/a |
| CLI | not built | not built | n/a |
| VS Code | not built | not built | n/a |
| Chrome | not built | not built | n/a |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.

## 1. Purpose and user value

**What it does.** Takes selected text plus a spoken instruction and replaces the selection with a rewritten version.

**Why it exists.** S49.29 lists it as required so voice can edit text, not only create it.

**Who uses it.** Mac desktop users who prefer speaking to typing.

**Problems it solves**

- Editing a draft without typing the instruction

**Use cases**

- Select an email draft in any Mac app, hold the Speak key and say 'shorten it'
- Select a paragraph in the web composer and say 'make this friendlier' [proposed]

## 2. User experience

**Where to find it**

- Desktop on macOS: Quick Write, the Speak key, held over selected text in any app except AGI Desktop itself (F049-10). Not available in the other apps.
- Not to be confused with: the Chrome extension's typed rewrite of selected page text (apps/extension/src/features/side-panel/editableRewrite.ts), which has no voice code in the lines searched.

**Before you start**

- Quick Write turned on, with macOS Accessibility and Microphone allowed (F049-10).

**Screens and controls**

- The Quick Write panel, with 'Say what to write' while listening and a card for a long result (apps/web/features/desktop-host/components/QuickWritePanel.tsx).

**Journey**

1. Select text in any app.
2. Hold the Speak key (Right Command and Right Option by default) and say the change.
3. Let go. The result replaces the selection, or is shown first when it is long.

**What the person sees and gets**

- The changed text in place, as plain text.
- When the selection changed meanwhile the result stays in the panel: 'The selected text has changed. Insert puts this at the cursor.'

**Settings**

- The Speak key and the model, in Settings, Desktop app, Quick Write.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Desktop on macOS: the shell reads the selection, the server rewrites it, and the shell puts the result over it if it is still the same (apps/desktop/electron/quickWrite/session.ts, readSelection and insert; apps/web/features/desktop-host/hooks/use-quick-write.ts, write). Implemented and tested, not seen running.
- Adjacent: desktop dictation cleanup removes fillers and fixes punctuation after speech, using a model slot named voice_rewrite, with a basic non-model mode and a skip in Local mode when no local model exists (apps/desktop/src/stores/settings/voice.ts:224-256, 470-500). This rewrites the spoken text, not selected text.
- Adjacent: detectVoiceCommand marks a transcript as a command (apps/desktop/src/stores/settings/voice.ts:25, 480); it is not an edit-selection command.

**Incomplete**

- Bold, links and other formatting of the replaced words are lost (doc: docs/specs/desktop-global-voice/spec.md).
- Only the first part of a long selection is read, and the card says so.

**Present but disconnected or switched off**

- Cleanup lives in the retained Tauri desktop store; the public desktop shows the hosted web app, so whether this path runs in the public app is unknown. (doc: AGENTS.md section 5)

**Not available**

- Spoken rewrite of selected text on web, phone, CLI, VS Code and Chrome, and on Desktop outside macOS.

## 4. Required behaviour

**Established requirements**

- The user can select text and speak an instruction to rewrite it. (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S49.29)

**Acceptance criteria**

1. A person can select text in the composer, use a voice control and speak an instruction.
2. The selection is replaced by a rewritten version and the person can undo it.
3. The original text is recoverable after the rewrite.
4. The spoken instruction is transcribed with the same notice and consent rules as dictation.
5. A failed transcription or rewrite leaves the selection unchanged and shows an error.
6. The feature follows quota and mode rules (Local, own key, Cloud).

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- Needs two steps: transcribe the instruction, then run a rewrite turn with the selected text. [inferred]
- Undo must follow the normal edit undo; S49.30 (undo inserted text) is marked unverified in the brief. [inferred]

**Proposed improvements** (suggestions, not requirements)

- Reuse the Chrome extension's apply and undo selection flow for a web version. [proposed]
- Add a voice control to the composer selection toolbar. [proposed]

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| service | createGestures | `apps/desktop/electron/quickWrite/gestures.ts` | Turns held keys into one press: 180 ms for speech, 300 ms for typing; another key ends the hold. |
| service | createQuickWriteSession | `apps/desktop/electron/quickWrite/session.ts` | One press, from the key going down to the text landing; decides whether text is typed, copied or held back. |
| service | native helper | `apps/desktop/electron/native/macos/agi-quick-write.swift` | Watches the keys, reads the focused field, types or pastes, recognises speech, mutes other audio, draws the question about a window. |
| hook | useQuickWrite | `apps/web/features/desktop-host/hooks/use-quick-write.ts` | Records, asks the server and hands text back to the shell. |
| endpoint | POST /api/quick-write | `apps/web/app/api/quick-write/route.ts` | Clean-up and writing, with the checks a chat message passes. |
| hook | useDictation | `apps/web/features/chat/hooks/use-dictation.ts` | Would build on: records and transcribes speech on web. Does not implement rewrite. |
| store | voice-input-store | `apps/web/features/chat/stores/voice-input-store.ts` | Would build on: upload to /api/voice/transcribe. Does not implement rewrite. |
| endpoint | POST /api/voice/transcribe | `apps/web/app/api/voice/transcribe/route.ts` | Would build on: gives the spoken instruction as text. |
| service | desktop voice store cleanup | `apps/desktop/src/stores/settings/voice.ts` | Adjacent: model-based cleanup of dictation text and command detection; not selection rewrite. |
| service | voice helpers | `packages/platform/utils/src/voice.ts` | Adjacent: detectVoiceCommand and cleanupVoiceDictation helpers (lines 45, 50). |
| component | editableRewrite | `apps/extension/src/features/side-panel/editableRewrite.ts` | Adjacent: Chrome typed rewrite of a selected editable field with apply and undo; no voice. |
| component | ChatComposerNew | `apps/web/features/chat/components/Composer/ChatComposerNew.tsx` | Would host a voice rewrite control for the selection in the composer. |
| service | mobile voiceInput | `apps/mobile/src/features/voice/services/voiceInput.ts` | Would build on: on-device capture on phone. |
| config | voice_rewrite routing slot | `packages/contracts/types/src/model-catalog.ts` | Adjacent: a catalog slot named voice_rewrite is referenced by dictation cleanup (apps/desktop/src/stores/settings/voice.ts:240). |
| other | area brief | `knowledge-base/data/area-briefs/049-dictation-transcription-and-recording.md` | Source of S49.29. |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| The shell reads the selection of the app in front; the spoken instruction becomes text on the Mac or on the server. | device or our servers | apps/desktop/electron/quickWrite/session.ts, readSelection |
| The instruction and the selection go to POST /api/quick-write, where a model rewrites the text. | our servers and an outside service | apps/web/app/api/quick-write/route.ts |
| The shell puts the result over the selection. | device | apps/desktop/electron/quickWrite/session.ts, insert |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Instruction, selected text and result | the encrypted Quick Write list on the Mac, when it is on | no | see F049-10 |

**Models and providers.** The voice_rewrite slot or the model the person chose for Quick Write (apps/web/lib/services/quick-write-service.ts). The retained Tauri clean-up uses the same slot and refuses hosted models in Local mode (apps/desktop/src/stores/__tests__/dictationCleanupRoute.test.ts:36-46).

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | Signed in. |
| Permissions | macOS Accessibility and Microphone. |
| Subscription | Counts toward the plan limits, as F049-10. |
| Limits and metering | As F049-10. |
| Feature flags | Server switch quick_write. |
| Model compatibility | As F049-10. |
| Provider restrictions | None found in the code for this feature. |
| Local mode | Not available: rewriting uses AGI Cloud. For the retained Tauri clean-up, Local mode skips hosted models (apps/desktop/src/stores/settings/voice.ts:224-225). |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| The selection changed before the result was ready | The result stays in the panel with Insert and Copy. | apps/desktop/electron/quickWrite/session.ts, insert |
| An app that says nothing about its focus | It is asked to copy its selection. | apps/desktop/electron/quickWrite/session.ts, readSelection |
| Any app other than AGI Desktop on macOS | Not present. | S49.29 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/desktop/electron/__tests__/quickWriteSession.test.ts`: Replacing a selection, and a selection that changed.
- `apps/web/features/desktop-host/__tests__/QuickWritePanel.test.tsx`: The selection goes with the request.
- `apps/desktop/src/stores/__tests__/dictationCleanupRoute.test.ts`: Adjacent: dictation cleanup stays inside the trust boundary in Local mode.
- `apps/extension/__tests__/voice-input.test.ts`: Adjacent: Chrome dictation input.

**Test scenarios**

- **Rewrite in another app**
  1. Turn on Quick Write
  2. Select a paragraph in a text editor
  3. Hold the Speak key and say 'make this shorter'
  - Expected: The paragraph is replaced by a shorter one.
- **Absence on web**
  1. Type text in the composer
  2. Select it
  3. Look for a microphone or rewrite option in the selection toolbar
  - Expected: No spoken rewrite option exists.
- **Dictate an instruction**
  1. Select text
  2. Dictate 'make this shorter' with the normal microphone
  - Expected: The words are inserted as text; the selection is not rewritten.
- **Chrome typed rewrite**
  1. Select text in an editable page field
  2. Use the side panel rewrite
  - Expected: A typed rewrite flow works; no voice step exists.
- **Code search**
  1. Search for 'rewrite' near voice code in apps
  - Expected: Only the cleanup slot and the typed Chrome rewrite are found.

**Where to look when it fails**

- Server log events quick_write_completed and quick_write_failed.

**Hands-on test plans**

- Desktop: [70-qa/test-plans/desktop/049-dictation-transcription-and-recording.md](../../70-qa/test-plans/desktop/049-dictation-transcription-and-recording.md)

## 10. Gaps and dependencies

- **Spoken rewrite of selected text only in AGI Desktop on macOS** Affects: Web, phone, CLI, VS Code, Chrome. Evidence: S49.29. Work needed: Design selection capture, voice instruction, replace and undo for each app that should have it.
- **Brief has no code reference for adjacent typed rewrite in Chrome** Affects: Planning. Evidence: apps/extension/src/features/side-panel/editableRewrite.ts exists. Work needed: Decide whether to reuse it.
- Not built on: Web, Mobile, CLI, VS Code, Chrome (from the capability ledger).

**Depends on**

- F049-10
- surface:desktop
- SYS-voice-and-media
- SYS-chat-turn-pipeline
- SYS-model-catalog-and-routing
- SYS-subscriptions-entitlements-and-usage
- SYS-local-inference
- F049-09
- api:POST /api/voice/transcribe
- surface:web

## Unknown

- Whether the retained Tauri dictation cleanup runs in the public desktop.
- Whether the Chrome typed rewrite has any voice entry I missed; only the first lines of the file were read.
