# Which framework each desktop app stands on

Status: Current
Owner: Founder + desktop lead
Last updated: 2026-12-30

On 2026-12-30 the founder asked for an audit of the Tauri app, "as we intend to release it publicly alongside
the other desktop versions", a comparison of Tauri, Electron and GPUI on this product, a look at the Rattle
language, and a decision from the evidence with no favourite. The measurements, sources and limits are in
`docs/research/desktop-frameworks-2026-12-30.md`.

- **D-2026-12-30-02 Electron stays the full AGI Desktop.** With the same web app in it, a person can type
  after 0.76 seconds in Electron and 0.78 in Tauri, and memory differs by about 30 MB. Electron draws twice as
  many frames in a second on a 120 Hz screen, behaves the same on every system because it brings its own
  browser engine, and has the host functions built and tested. Moving to Tauri would write those again and
  give up the frames. What it would gain is the size of the download.
- **D-2026-12-30-03 The Tauri app becomes the second public desktop app: small, and the one that works
  without our cloud.** Its Cloud side shows the hosted web app through the same host contract, as decided on
  2026-10-24. Its Local and own-key chats stay, because no other desktop app of ours has them, and move onto
  the shared chat components and design tokens. This changes one part of the 2026-10-24 decision, which
  retired its whole React interface: only the Cloud screens go. The stages and what each must prove are in
  `docs/specs/tauri-second-app/README.md`.
- **D-2026-12-30-04 GPUI is not adopted now.** It is by far the lightest, 71 MB of memory and no work while
  idle, but it reuses none of the web app, no row of its acceptance table is complete, and it lacks mirrored
  layouts and proven screen reader support. `apps/desktop/gpui` stays as an opt-in host, gets security updates
  and no new features. Look again when GPUI has a stable 1.0 release, right-to-left text and working screen
  readers on macOS and Windows.
- **D-2026-12-30-05 Rattle is not used.** Its authors call it an unmaintained research preview that has had no
  security audit and should not be deployed. It builds only for Linux on x86-64 and has no interface library.
  It may later suit a small verified library on a server.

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
