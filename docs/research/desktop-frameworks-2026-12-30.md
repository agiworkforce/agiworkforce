# Tauri, Electron and GPUI for our desktop app, December 2026

Status: Historical
Owner: Desktop lead
Last updated: 2026-12-30

Input for `docs/decisions/2026-12-30-desktop-frameworks.md`. Everything under "Measured" was run on
2026-12-30 on one Mac Studio with 64 GB of memory, macOS 27.2 and a 120 Hz screen. Release builds of the Tauri
and GPUI apps; Electron 44.12.2 with our main process as a development build. The web app was a production
build on the same Mac, signed in with a test account.

## Measured

Four windows: **Electron** and a **thin Tauri** window of a few lines both show the hosted web app, so they
compare the frameworks alone. The **full Tauri** app shows its own screens and **GPUI** its native ones, so
their numbers also hold a different amount of product.

| Median                                   | Electron          | Thin Tauri        | Full Tauri | GPUI   |
| ---------------------------------------- | ----------------- | ----------------- | ---------- | ------ |
| Window on screen (5 starts)              | 757 ms            | 314 ms            | 1,013 ms   | 267 ms |
| Message box ready in the page (6 starts) | 655 ms            | 783 ms            |            |        |
| So a person can type after               | 757 ms            | 783 ms            |            |        |
| Memory, settled                          | 537 to 549 MB     | 513 MB            | 503 MB     | 71 MB  |
| Memory in a very long chat               | 1,190 to 1,220 MB | 1,010 to 1,030 MB |            |        |
| Work while idle, of one core             | about 3%          | about 3%          | about 3%   | 0.1%   |
| Frame while typing, median / worst       | 8.3 / 35 ms       | 17 / 49 ms        |            |        |
| Frame while scrolling, median / worst    | 8.3 / 16 ms       | 17 / 19 ms        |            |        |
| Size on disk                             | 287 MB            | 3 MB              | 35 MB      | 32 MB  |

- Electron's 287 MB leave out AGI Code, which adds 409 MB of its own.
- A frame of 17 ms is WebKit's own limit: embedded views on macOS draw at most 60 times a second
  ([WebKit bug 294338](https://bugs.webkit.org/show_bug.cgi?id=294338), open).
- Electron shows its window only when the page is ready, so its window and its message box come together.
- In the first ten seconds Electron still works at about 12% of a core and holds less memory than later. The
  table has the settled values, taken after 25 seconds.
- Release builds on this Mac: GPUI under 2 minutes, the Tauri app about 15 minutes.

Not measured: a reply while it streams, the first start after a reboot, Windows, Linux and older versions of
macOS, where Tauri uses the engine that the system has.

## What each one is today

- **Tauri** [2.13.1](https://crates.io/crates/tauri/versions) is stable. It uses the system's web view, so on
  macOS the engine is updated [only with the system](https://v2.tauri.app/reference/webview-versions/). A
  hosted page can get [chosen native functions](https://v2.tauri.app/security/capabilities/). Its updater
  reads a [static file and needs its own signing key](https://v2.tauri.app/plugin/updater/). The preview of
  version 3 can
  [bundle Chromium](https://github.com/tauri-apps/tauri-docs/blob/v3/src/content/docs/develop/cef.mdx).
  [GitButler](https://github.com/gitbutlerapp/gitbutler) and [Jan](https://github.com/janhq/jan) ship it.
- **Electron** [45.8.3](https://github.com/electron/electron/releases/tag/v45.8.3) brings the same Chromium to
  every system, with a new major version every eight weeks and
  [three supported at a time](https://www.electronjs.org/docs/latest/tutorial/electron-timelines). Ours, 44,
  ends on [2027-03-02](https://releases.electronjs.org/schedule).
  [ChatGPT and Claude](https://www.electronjs.org/docs/latest/why-electron) are built on it.
- **GPUI** [0.3](https://crates.io/crates/gpui/versions) is an official release, still
  [before 1.0](https://github.com/zed-industries/gpui#pre-10-status) with about sixty
  [breaking changes waiting](https://github.com/zed-industries/gpui/tree/main/release_notes/breaking).
  Right-to-left text ([262](https://github.com/zed-industries/gpui/issues/262)) and screen readers
  ([679](https://github.com/zed-industries/gpui/issues/679)) are open, and no updater was found.
- **Rattle**, [published by Anthropic](https://github.com/anthropics/rattle) on 2026-12-17, is a language like
  Rust whose compiler checks proofs about a program. Its page calls it a research preview that is "not
  maintained and not accepting contributions". It has had no security audit, runs only on x86-64 Linux and has
  no packages, no interface library and no macOS, Windows or ARM support.

## Development cost for us

|                                                     | Electron                           | Tauri                                                               | GPUI                        |
| --------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------- | --------------------------- |
| Shares the web app's screens                        | all of them                        | all of them once the hosted page is in it; today none               | none                        |
| Host functions                                      | 22,000 lines of TypeScript, tested | 437 Rust commands under other names; none answers the host contract | the parts of `agi` it needs |
| Screens to keep up with every change of the web app | none                               | 122,000 lines today                                                 | 28,800 lines, all by hand   |
| Same behaviour on each system                       | yes                                | no, one engine per system                                           | yes                         |
