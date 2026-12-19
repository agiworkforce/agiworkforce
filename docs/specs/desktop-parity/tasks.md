# Tasks

Checked 2026-12-12 against origin/main. C7, C8 and L1, L2 are done in code (evidence on each line); L3 and the unverified list are open.

Status: `todo`, `doing`, `done` (with the commit that landed it).

## Shell defects

- [x] D1 Tray shortcut changes share the settings page's rollback (`4886b52206`).
- [x] D2 Launch at login mirrors the OS login item instead of re-adding it (`4886b52206`).
- [x] D3 New Chat and Settings act on the window in front (`4886b52206`).

## Common controls

- [x] C1 Window menu carries the macOS window role (`ab677d80f1`).
- [x] C2 Edit > Find… opens the conversation's find.
- [x] C3 Go menu: Previous Chat, Next Chat, Search….
- [x] C4 File > New Temporary Chat. Web must deploy before the shell release that sends these commands.
- [x] C5 File > Open Folder… grants a folder and opens the Code page that lists it.
- [x] C6 Help: help centre and a Troubleshooting submenu (logs, diagnostics,
      clear cache and restart) (`ab677d80f1`).
- [x] C7 Settings > Storage: space used on this computer, clear cache (`apps/web/features/desktop-host/components/StorageSettings.tsx`, shown by `DesktopSettingsSection.tsx`; test `StorageSettings.test.tsx`; landed with `8a3db24e19`). Not checked by hand in a packaged build.
- [x] C8 Close Window moves from the Window menu to File (`apps/desktop/electron/appMenu.ts:180` `role: 'close'` and Close All in File; comment at `:439` says Close lives on File; `bee6a77291`).

## Larger slices

Each needs its own design review before code.

- [x] L1 Side chat (`SideChatPane.tsx` and `toggle-side-chat` host command in `appMenu.ts:305` and `use-host-commands.ts`; `bee6a77291`, `6312e7d663`). Design review record not found.
- [x] L2 Built-in browser pane (`apps/desktop/electron/browserPane.ts`, `ddf0a5fcf0`, gated loads in `3ed45b2b18`). Whether the review the plan requires happened is not recorded.
- [ ] L3 Interactive terminal (PTY). Partly: the workspace terminal protocol is wired in source and the installed-build cutover is open as `DESKTOP-ELECTRON-WORKSPACE-TERMINAL-WIRE-01` in `audit/registers/known-flaws.md`.
- [x] L4 Split view or tabs: dropped. Only Claude shows two conversations in one window;
      ChatGPT's tabs are its browser and terminal beside the chat (see `spec.md`).

## Reported, not yet verified

From the 2026-10-27 inventory of the Electron shell. Each needs reading in code
before it becomes a task or a `known-flaws.md` row.

- Only the primary window's frame and route are restored after a relaunch.
- No crash reporter; Open Logs shows only the telemetry counters file.
- Local commands run through `child_process.spawn`, not a PTY (see L3).
- The Dock badge counts local approvals only.
- No `open-file` handler or file associations, so dropping a file on the
  Dock icon does nothing.
- The updater does not re-check the version it downloaded.
- No menu-bar-only mode (hide the Dock icon).
- Screenshot capture always targets the main window, never Quick Ask, and
  cannot select an area.
