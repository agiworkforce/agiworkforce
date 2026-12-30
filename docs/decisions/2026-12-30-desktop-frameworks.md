# Which framework each desktop app stands on

Status: Current
Owner: Founder + desktop lead
Last updated: 2026-12-30

On 2026-12-30 the founder asked for an audit of the Tauri app, "as we intend to release it publicly alongside
the other desktop versions", a comparison of Tauri, Electron and GPUI on this product, a look at the Rattle
language, and a decision from the evidence with no favourite. The measurements, sources and limits are in
`docs/research/desktop-frameworks-2026-12-30.md`.

The numbers are medians of five or six starts on one Mac. Electron ran a development build of our main
process, and the Tauri window beside it had no host functions, which favours Tauri a little. Windows, Linux and
older versions of macOS were not measured.

- **D-2026-12-30-02 Electron stays the full AGI Desktop.** With the same web app in it, a person can type
  after 0.76 seconds in Electron and 0.78 in Tauri. Tauri is ahead in three points: its empty window shows
  after 0.31 seconds, it needs about 30 MB less memory at rest and 160 to 210 MB less in a very long chat, and
  it is far smaller on disk. Electron draws twice as many frames in a second on a 120 Hz screen, behaves the
  same on every system because it brings its own browser engine, and has every host function built and tested.
  AGI Desktop is close to its first release; a move would hold that up, and it would scroll less smoothly
  after it. That weighs more here than memory and size.
- **D-2026-12-30-03 The Tauri app becomes the second public desktop app: small, and the one that works
  without our cloud.** Its Cloud side shows the hosted web app through the same host contract, as decided on
  2026-10-24. Its ordinary Local and own-key chats stay and move onto the shared chat components and design
  tokens. In AGI Desktop only Code can use a local model or a person's own key, not a chat. This changes one
  part of the 2026-10-24 decision, which retired its whole React interface: only the Cloud screens go. The
  stages and what each must prove are in `docs/specs/tauri-second-app/README.md`.

  Two apps cost more than one: a second host for the same contract, a second release with its own keys, and
  each check of a host function done twice. The founder asked for the second app. To keep the cost small, its
  host functions go through the bundled `agi`, as AGI Desktop's developer functions already do, and it gets no
  Cloud screens of its own. If stage 1 shows that this does not hold, stop there and ask again.

- **D-2026-12-30-04 GPUI is not adopted now.** It is by far the lightest, 71 MB of memory and no work while
  idle, but it reuses none of the web app, no row of its acceptance table is complete, and it lacks mirrored
  layouts and proven screen reader support. `apps/desktop/gpui` stays as an opt-in host, gets security updates
  and no new features. Look again when GPUI has a stable 1.0 release, right-to-left text and working screen
  readers on macOS and Windows. This pauses the migration that the founder authorized on 2026-11-08
  (`audit/plan/desktop-gpui-migration.md`).
- **D-2026-12-30-05 Rattle is not used.** Its authors call it an unmaintained research preview that has had no
  security audit and should not be deployed. It builds only for Linux on x86-64 and has no interface library.
  It may later suit a small verified library on a server.

## What this changes in earlier decisions

- D-2026-09-15-04 keeps Tauri for internal value only. That ends when the Tauri app has passed its release
  stage. Until then Electron is the only public Desktop, and every document that says so stays true.
- D-2026-09-05-15 says the Tauri pipeline ships signed builds that Apple has checked. The workflows have the
  steps, but the audit of 2026-12-30 found no record of such a build having been installed and checked.

## What stays with the founder

- The public name of the Tauri app. Until there is one, both apps call themselves AGI Desktop and register the
  same helper for the Chrome extension, so they must not be installed side by side.
- A new signing key for the Tauri app's updates. The old one counts as exposed
  (`docs/security/security.md`, section 4).

## When to decide again

- Tauri 3 is stable with its own bundled engine, or WebKit draws at the speed of the screen in embedded views:
  measure again, and consider one app in place of two.
- The Tauri app has passed its release stage and most people choose it over AGI Desktop.
- Electron no longer gets security fixes within its published support window.
