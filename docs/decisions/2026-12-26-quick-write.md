# Quick Write in the desktop app

Status: Current
Owner: Founder for the request; Desktop for the engineering decisions
Last updated: 2026-12-26

On 2026-12-26 the founder asked for system-wide dictation and writing in AGI Desktop at the level of
Claude Desktop's Quick write and Wispr Flow, with live words, clean-up, Write for me, custom words and
an exclusion list. This record keeps what was decided on the way. The feature's own document is
`docs/specs/desktop-global-voice/spec.md`.

## Decisions

- **D-2026-12-26-04.** Words appear while a person dictates with Quick Write. D-2026-09-27-02 declined
  interim dictation text because neither ChatGPT nor Claude showed it; Claude now does, and the
  founder asked for it. It is shown only when this Mac recognises the speech itself, so no audio goes
  to a processor the person was not told about. The composer's own dictation keeps showing its text
  after the recording ends, on every surface.
- **D-2026-12-26-05.** Speech is recognised on the computer when macOS can do it (macOS 26 or later
  with the language installed), and by AGI Cloud otherwise. "On this Mac only" never falls back to
  the cloud and says when it cannot do a language. The reason is cost and privacy together: it is
  free, works offline and counts toward no limit, and Free includes only a few minutes of cloud
  dictation a month.
- **D-2026-12-26-06.** Custom words, declined earlier as GAP-093 because the transcription paths had no
  shared way to use them, are now one list used in two places every path passes through: the clean-up
  and writing request, and, where the provider documents a field for it, the cloud transcription
  request. macOS's recogniser ignores such a list (measured 2026-12-26), so on the Mac alone the list
  only restores the spelling of a word that was recognised.
- **D-2026-12-26-07.** The list of dictations and requests stays on the computer, encrypted, one for each
  account, and is never sent to the server. Claude keeps its list in the account. Every dictation is in
  it, also one that was not cleaned up or could not be put in, because the list is where lost words are
  found again. Ours needs no table, no retention job and no export
  path, and the person can delete all of it at once.
- **D-2026-12-26-08.** The question "may AGI read this window" is drawn by the shell's native helper, not
  by the hosted page, and only a click there can answer it. The page can forget an answer or turn it
  into Never; it cannot turn one into Always.
- **D-2026-12-26-09.** Terminals are never typed into, whatever their name: known ones by identifier,
  others by the shell they started on a terminal of their own, and terminal panes inside editors by
  the xterm.js class of their input. Apps that show another computer's screen are treated the same way,
  because what is typed there can land in a shell. Password managers and macOS sign-in prompts record
  nothing.
- **D-2026-12-26-10.** macOS only. The public desktop app is packaged for macOS alone, so Windows and
  Linux wait for a package. The shell answers without Quick Write there and the page shows nothing.
- **D-2026-12-26-24.** What a person said is not thrown away because of something they did not mean. Another
  key or a click drops a press only in its first second, a new press does not wait for the last one to be
  cleaned up, clean-up has a limit of eight seconds, and the last text can be pasted again. Wispr Flow's
  help pages (docs.wisprflow.ai, read 2026-12-26) and the issue trackers of Handy, OpenWhispr, VoiceInk,
  FluidVoice, FreeFlow and Hex (read the same day) show that this is where such a tool wins or loses trust.
- **D-2026-12-26-25.** Quick Write has a switch of its own. "Dictate into the app you are using" promised
  less, so having had it on turns nothing on.
- **D-2026-12-26-26.** Terminals stay refused for now. Claude's Quick write refuses them and Wispr Flow
  pastes into them, and many people dictate to coding agents there. A setting that pastes one line and
  never presses Return would be the careful middle; the founder decides.

## Evidence

- On-device recognition, measured 2026-12-26 on macOS 27.2 with synthesised speech: first words about
  0.35 s after sound began, final text 64 ms after it ended, no speech permission asked.
- Native reading, typing, pasting, replacing and refusal in TextEdit, 2026-12-26, with the helper
  alone. What has been seen in the whole app is in the spec's status.
