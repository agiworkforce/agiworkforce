# Desktop global voice and Quick Write

Status: In progress: Quick Write in the Electron app on macOS; the Tauri shell still refuses system-wide dictation (gates below)
Checked: 2026-12-26, the Electron path; the rest 2026-12-12
Owner: Desktop dictation
Last updated: 2026-12-26

Writing into any app from the desktop: hold a key and talk, or ask AGI to draft or edit text where
the cursor is. Decisions and their reasons are in `docs/decisions/2026-12-26-quick-write.md`; what is
open is CAP-111 and CAP-112 in `audit/registers/capability-gaps.csv`. The last section keeps the gates
of the retained Tauri shell, whose own work is `DESKTOP-SYSTEM-DICTATION-UNWIRED-01`.

## What a person can do

| Action         | Default key                                    | What happens                                                                                                                        |
| -------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Dictate        | Hold Right Command                             | Words appear as they are spoken; on release they are cleaned up, if that is on, and put in                                          |
| Speak          | Hold Right Command and Option                  | The spoken request is written: text goes in, an answer or a long draft is shown first                                               |
| Type           | Hold Right Option                              | A field opens for a typed request; the key can stay down or come up                                                                 |
| Keep listening | Tap Right Command twice                        | Dictation goes on without holding the key, until the next tap. A setting turns this off                                             |
| Start or stop  | `Alt+Shift+V`                                  | The same dictation without holding a key                                                                                            |
| Paste last     | Menu bar, or a shortcut that is off by default | The last text goes in again, also after a restart                                                                                   |
| Cancel         | Escape                                         | Ends it. While a dictation is being cleaned up, Escape puts the words in as they were spoken; a second Escape always ends the press |

A tap, or the key used for an ordinary shortcut, does nothing: the hold starts after 180 ms (300 ms
for Type). Another key or a click in the first second means a shortcut and drops the press; later it
finishes the dictation and keeps the words. A press records for five minutes at most, says so one
minute before, and then finishes by itself.

Nothing that was said is lost on the way:

- The panel says "Starting" until sound arrives, and names the microphone when it gives none for six
  seconds. A microphone that is taken away finishes the dictation with what was heard.
- A dictation that is being cleaned up goes on behind the next one, and lands before it. At most three do,
  for thirty seconds each. One that cannot go in is copied, and a notification says so.
- A recording that offers Try again, a draft and an answer stay until the person closes them.
- Clean-up that takes longer than eight seconds puts the words in as they were spoken.
- When the Mac's recogniser fails, what it had heard is used; with nothing heard, Try again gives it the
  same sound. That sound is never sent to the cloud.
- Every dictation and request is in the list, unless the person turned the list off.
- A spoken request over an open draft is about that draft. Over AGI Desktop's own windows, Dictate drives the message box and the writing
  actions do nothing.

## Where text goes

The shell decides, once per press (`apps/desktop/electron/quickWrite/session.ts`).

| The app or field in front                                                                  | Result                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A text field                                                                               | Typed, with a space where the text beside the cursor needs one; pasted when longer than 1,000 characters, of several lines, or under an input method, with the clipboard put back once the app has taken the text |
| An app that says nothing about its focus                                                   | One line is typed. Several lines stay in the panel with Copy, because it can be a shell on another computer                                                                                                       |
| Another app or another site came to the front, or nothing there takes text                 | Copied, and the panel says so                                                                                                                                                                                     |
| A terminal, a terminal pane, the screen of another computer, or an app the person excluded | Copied, never typed                                                                                                                                                                                               |
| An app that did not answer in time                                                         | Copied                                                                                                                                                                                                            |
| A password field that appeared meanwhile                                                   | Copied, never typed                                                                                                                                                                                               |
| A password manager or a macOS sign-in prompt                                               | Nothing is recorded                                                                                                                                                                                               |
| A code editor, with several lines                                                          | Stays in the panel with Copy                                                                                                                                                                                      |
| A selection that changed since the request                                                 | Stays in the panel; Insert puts it at the cursor                                                                                                                                                                  |
| A selection longer than 20,000 characters                                                  | Only its start was read, so the result stays in the panel with Copy and replaces nothing                                                                                                                          |

Replacing a selection puts in plain text: bold, links and other formatting of the replaced words are
lost, as in every app that takes typed text.

## How it is built

- `apps/desktop/electron/native/macos/agi-quick-write.swift`: the only part that sees the keyboard. It
  reports which watched keys are held, that something else was pressed, and Escape while asked; no
  other key leaves it. It reads the focused field and selection through Accessibility, types or
  pastes, mutes other audio, recognises speech, and draws the question about reading a window. It is
  signed and shipped beside `agi-input`.
- `apps/desktop/electron/quickWrite/`: `gestures.ts` (holds to actions), `session.ts` (one press),
  `apps.ts` (kinds of app, exclusions, private windows), `helper.ts` (the process and its restart),
  `panel.ts` (one window, loaded once and kept hidden), `history.ts` (the encrypted list),
  `service.ts` and `ipc.ts` (settings, bridge).
- `packages/contracts/local-runtime/src/quick-write.ts`: the contract both sides import.
- `apps/web/app/quick-ask/write` with `apps/web/features/desktop-host`: the panel page. It records, asks
  the server and shows the result; it never says where text goes.
- `apps/web/app/api/quick-write`: clean-up and writing. `/api/voice/transcribe`: cloud speech.

## Permissions and data

- Off until the person turns it on and confirms in a native dialog. The switch of the older "Dictate into
  the app you are using" does not count. macOS asks for Accessibility and Microphone. From macOS 27.3 a
  new installation needs System & App Protection Override as well, which Apple split off Accessibility
  (developer.apple.com/news/?id=oqng0zjk, 2026-11-16). The helper checks every two seconds that it may
  listen and stops when it may not. Settings says what is missing, and shows "Try it now" until a held key
  has arrived, because an allowed listener can still be deaf.
- Taking an app off the exclusion list, or letting saved Always answers count again, is asked natively.
- The page is a website, so it cannot turn the feature on by itself, answer the question about a
  window, or add an Always answer.
- Selected text and window text are untrusted: they are sent fenced as data and cannot change the
  request. Nothing is ever sent, submitted or clicked in another app.
- What leaves the computer, what is stored and what can be deleted is stated on `/privacy` and in
  `docs/security/security.md`.

## Limits that are known

- macOS only, because the public app is packaged only for macOS.
- Speech on the computer needs macOS 26 or later and an installed language; live words need it too.
- An app that draws its own text without Accessibility (some games) is typed into without knowing whether
  a field has the focus.
- A private window is recognised by the browser's own window title, in the words of Chrome, Edge and
  Firefox for each language; Safari's only in English. A browser that hides its title, or that is not in
  the list, is treated as private.
- The permission change of macOS 27.3 has not been tried on a clean installation of it.
- Not built: snippets, words learned from corrections, a tone for each kind of app, several languages in
  one dictation, a choice of microphones in order, and typing into terminals (D-2026-12-26-13).
- Apple's own dictation can be set to start with two taps of Control or Command. When that is the Dictate
  key too, both start; Settings says so beside "Tap twice to keep listening".
- Muting other audio is skipped while something else is using the microphone, so a call is never cut.

## Shortcuts

Shell settings live in `settings.json` under Electron's `userData` directory. The accelerator
shortcuts and their presets are owned by `HOST_SHORTCUT_CHOICES` and `defaultHostShortcut` in
`packages/contracts/local-runtime/src/host-bridge.ts`; the held keys by `QUICK_WRITE_CHORD_CHOICES` in
`quick-write.ts`. An accelerator reports no key release, which is why holding needs the helper.

With Quick Write off, `Alt+Shift+V` dictates into this app: into the main window or Quick Ask when one
is up, and by raising Quick Ask when none is (`apps/desktop/electron/voiceDictation.ts`).

## Language

The transcription request carries the user's language setting reduced to its
primary subtag, because the transcription slot rejects a region-qualified tag.
An unset or unrecognised value omits the field entirely, which leaves detection
to the provider. `apps/web/features/chat/stores/voice-input-store.ts` owns that rule for the hosted page and
`apps/desktop/src/lib/voiceLanguage.ts` for the retained renderer; both draw their language list from
`@agiworkforce/i18n`, the canonical owner. macOS's recogniser takes the full tag.

## Release gates for system-wide dictation in the Tauri shell

`system_dictation_available()` is a compile-time `false` on every OS. These are
the gates that decide when it may change, and the Tauri shell's state as measured
from its code on 2026-09-05. The Electron path has its own typing path and
password refusal and has not been measured against these gates.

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

macOS is the Tauri shell's intended first OS and still fails six gates, four of them because
the safe-target and injection work is not written and one because it needs a
signed, notarised build. Windows and Linux stay disabled behind the same
gates, plus Linux's UI Automation service, which is a permanent stub that
errors on every call.

Nothing here may flip the capability flag from settings or UI code.
