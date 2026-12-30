# Desktop surface

Status: Current
Owner: Founder + desktop lead
Last updated: 2026-12-30

The public AGI Desktop product is the Electron application under
`apps/desktop/electron`. The Rust/Tauri implementation in
`apps/desktop/src-tauri` is retained for internal value and compatibility; it
does not define a second public Desktop product. A second public app built from it is planned and not built:
the hosted web app for Cloud, and its own Local and own-key chats
(`docs/decisions/2026-12-30-desktop-frameworks.md`, stages in `docs/specs/tauri-second-app/README.md`).

The founder authorized starting a GPUI migration on 2026-11-08; since 2026-12-30 it gets security updates
and no new features (D-2026-12-30-04). The opt-in
development host at `apps/desktop/gpui` uses the existing CLI developer-session
protocol through separate account-only and consented workspace connections. Its
Code path supports folder sessions, model discovery, composer submission,
streamed output, interruption and approvals. Its separate Consumer Cloud path
supports saved history and attachment-reference continuity, versioned conversation metadata/model selection,
workspace-bound project metadata/conversations and recoverable Work runs through the hosted contracts. Cloud model preferences stay
on their conversation record, with no native private copy. Saved user-file references
are displayed as filename/type/size metadata and passed by asset ID to the existing
authorized gateway hydrator; native history never opens metadata URLs. Invalid
references, workspace mismatches and oversized serialized context stop the send
before gateway dispatch. Reviewed native chat uploads use the shared account
upload engine, with explicit file selection/review and message-bound attachment
references. Completed unsent references have scoped private device recovery;
uncertain sends require review, and Temporary Chats suppress retention. In-flight
upload recovery and full native acceptance remain open. Inline file/image previews and downloads from these transcript labels
remain unimplemented. Cloud draft writes use
the shared independent draft revision; native pending text remains bound to its
captured account and workspace until saved or explicitly resolved. Native end-to-end
conversation acceptance is pending; it is not yet a replacement release. Cloud continuity and Host Developer remain separate
boundaries throughout migration. The remaining migration and release gates live
in `audit/plan/desktop-gpui-migration.md`.

Code file recovery is owned by the CLI host, under its private configuration
root. Its bounded recovery document is keyed by the granted folder identity and
relative file path. Retaining or reading edits does not change workspace files
or enter account Cloud storage. The recovery browser lists metadata for the
current recorded folder identity, including missing files. A reviewed copy can
create an unused relative path in an existing folder through the host's anchored
save authority; it never replaces an existing destination or consumes recovery.
Explicit discard remains separate and updates any open editor's recovery state.
Reopening an existing file can also show retained edits for review and restoration
into the editor. Saving the workspace file still uses
its checked file revision. Concurrent recovery writes use versioned receipts;
discard invalidates older writes so a late request cannot recreate discarded
text. Corrupt or unsupported recovery data is retained and reported, never
silently replaced with an empty store. This implementation advertises recovery
on Unix hosts. Windows private storage, recovery after complete folder removal,
directory-identifier lifetime/reuse, and full native interaction/accessibility
qualification remain open. Code message drafts are kept by the host too (`code_drafts` in the protocol).

The opt-in Code settings panel edits additional instruction files through the
CLI owner, with explicit profile/folder scope and a per-file revision. Native
saves change one file, retain conflicting editor text and require confirmation.
Empty native saves leave an empty instruction file; the older settings method
retains its explicit empty-string deletion contract through the same anchored
writer. The instruction panel reports configured defaults read-only and can request
the context engine's discovered source list. A separate new-session defaults
panel writes one field at a time through `settings/read` and `settings/write`:
the default model must be a single host-listed model with a known trust mode,
and a saved permission mode cannot be bypass. Automatic approval asks before it
is stored. Other instruction sources and the host's context budget continue to
apply. Coding sessions also search, rename, archive, restore and delete through
the existing thread methods. Delete keeps worktree archives until a second
confirmed discard. These are Host Developer settings;
account Cloud preferences remain a separate owner. The native Cloud surface
does not write account-wide new-chat defaults, because the developer-session
protocol has no method for that preference. It shows that they are unavailable
and stores nothing of its own.

Coding files can be created, renamed, and deleted through the host file
authority. Delete and a rename that replaces an existing file ask first and
name the path. Unsent Code composer text is kept in a private folder-scoped
store, separate from Cloud drafts and from editor recovery. Admitted MCP
servers can be enabled or disabled through the host without invoking a tool.

Native Code worktree controls use the CLI's managed-worktree owner for creation,
listing, pinning and archival. Opening a checkout, or returning to its original
repository, requires a fresh folder grant. A runtime inside a checkout lists only
that checkout; sibling management stays in the original repository's scope.
Archives retain a Git ref/commit receipt. The owner refuses removal when ignored
files or nested repositories/submodules would be omitted, and retains the host
record if Git cannot remove the checkout.

Native apply-to-original uses separate host-owned review and commit methods on
Unix. A plan captures the original folder's identity, source Git snapshot,
admitted source bytes and destination versions. Read-only text/binary previews
are bounded by global CLI policy. A confirmed commit checks the source and all
applicable destinations before writing through the existing file authority;
conflicts and protected paths remain unchanged. Per-file outcomes distinguish
known refusal from unconfirmed writes and retain available original copies when
publication fails. The worker holds lifecycle admission until I/O finishes even
if its caller is cancelled. Receipts are read in bounded pages, and the same
commit returns the recorded result without rewriting later edits. Plans and the
last receipt are runtime-bound; no apply is replayed after restart. Whole-folder
transactions, durable receipt/recovery discovery and incremental apply baselines
remain open, alongside setup-script review/run and other migration gates.

## Public contract

Desktop participates in two continuity domains without merging them:

- **Consumer Cloud.** Conversation inference is Managed Cloud. The public
  Electron dispatcher refuses every command in `LOCAL_INFERENCE_COMMANDS` with
  `unsupported-platform`. Desktop chat does not accept provider API keys or
  expose Local/BYOK chat; its device-registry profile reports
  `localModels: false`, and `localMcp: true` when the bundled CLI serves MCP
  servers (managed on the Developer settings page). Cloud conversations, projects,
  memory, settings, connected apps, files/artifacts, and account state share
  the hosted contract with Web and later Mobile/eligible Chrome clients.
- **Host Developer.** Desktop Code uses the host-owned developer runtime also
  consumed by CLI and VS Code: a local coding session runs the bundled CLI, which
  can use a local model or a provider key set up in the CLI. Session IDs/transcripts, workspace tools and
  extensions, permission decisions, approved repositories/files, and local
  credential references are host state. Provider or tool secrets stay in the
  operating-system credential store and are not inherited by Consumer Cloud.

Approved local folders and device tools do not become account Cloud objects by
being visible in the same shell. A Cloud action may invoke a host capability
only through the typed permission path. Moving selected context between a Cloud
conversation and a developer session requires a previewed, secret-scanned,
provenance-preserving handoff and creates a destination record appropriate to
the new trust boundary.

When a running agent needs the person, the CLI sends a question or an approval
and the turn waits. A question (`userInput/requested`) carries its text and,
beside it, up to four questions with a header, options and whether several may be
chosen; the page answers by question id, or in plain text when the CLI sent only
text. An approval (`approval/requested`) may also say which check stopped it, the
permission mode of the turn, and whether an answer for the session is remembered;
the page states a reason only when the CLI gave one. The limits are in
`packages/contracts/local-runtime/src/developer-session-limits.json`, which the
CLI reads too. The shell drops oversized or malformed questions to their text, and
the CLI refuses an answer that does not fit what it asked. Every added field is
optional, so an older CLI, shell or page still completes the turn.

The executable owners are:

- `apps/desktop/electron/config.ts` for the hosted web origin, allowed origins,
  and the Managed Cloud boundary.
- `apps/desktop/electron/main.ts` for the hardened browser window, preload,
  deep links, tray, shortcuts, and IPC registration.
- `apps/desktop/electron/runtime/dispatcher.ts` for command classification,
  permission ordering, Local-inference refusal, and device capability
  declaration.
- `packages/contracts/local-runtime` for typed IPC commands and device-step
  contracts shared with consumers.

## Renderer and IPC boundary

The window always loads the hosted web app, `https://agiworkforce.com`;
in an unpackaged build `AGI_CLOUD_APP_ORIGIN` can point it at localhost or
another first-party host, and a packaged build ignores that variable but honors
`--agi-cloud-app-origin=` within the same allowlist. The main window
uses context isolation, Chromium sandboxing, no renderer Node integration, and
the Electron preload. The preload exposes the host bridge only to the allowed
AGI origin; OAuth pages do not inherit it.

Privileged operations follow one path:

```text
hosted web renderer
  -> sandboxed preload
  -> Electron IPC channel
  -> runtime dispatcher
  -> command classification
  -> workspace/global permission
  -> approved-root and path checks where applicable
  -> device service
```

Unknown commands fail closed. Local-inference commands are refused before
permission handling so a hidden UI cannot leave the capability reachable.
Filesystem operations resolve and contain paths under a user-approved root.
High-risk operations use explicit approval and the platform's available
sandbox; an unavailable sandbox must not silently become an unrestricted run.

The hosted window checks spelling, which is Electron's default. macOS uses its own checker. On
Windows and Linux Chromium fetches the word list for the system language from Google
(`redirector.gvt1.com`), once per language; the words a person types stay on the computer. It is
kept, because without it the message box there would underline nothing. Serving the lists from our
own address (`setSpellCheckerDictionaryDownloadURL`) would end the request to Google. The AGI Code
view and the browser pane check spelling only on macOS, so neither fetches a list.

A right-click opens a native menu (`electron/contextMenu.ts`) in the main window, Quick Ask, the
windows they open, the browser pane and AGI Code. It lists only what applies to what was pressed. A
page that draws its own menu keeps it. In the pane and in AGI Code a link is offered only as a web
address without credentials, and it opens in the system browser: nothing there reaches the app. A
picture saved from the pane goes through the same save question as a download a page starts
(`electron/paneDownloads.ts`).

Screenshot to Chat runs the area picker of macOS (`electron/areaPicker.ts`): drag an area, Space for a
window, Escape to cancel, and Return, which the shell holds only while the picker is open, for the
whole display. Other systems take the display under the pointer. The picture goes to Quick Ask when
the capture began there, otherwise to the window the person used last, as a paste event the composer
handles (`electron/composerPicture.ts`), so the clipboard keeps what the person copied. With Control
held, macOS puts the picture on the clipboard and saves no file. Nothing the picker leaves behind tells
that from Escape and a copy another program made meanwhile, so the shell attaches nothing, leaves the
clipboard alone and says that a new picture is there. A picture that could not be attached goes to the
clipboard, and a notification says so. A computer use run pauses for the capture and gives the clipboard
back before the picker opens, and no step starts a run while it is open (`lendScreen` in
`electron/runtime/computerUseSession.ts`).

While a question about stopping, quitting, updating or clearing the cache is open, computer use takes no
step (`holdScreenWhileAsking` in the same file): Escape and the mouse belong to the question then, so they
can neither stop nor pause the run. A step already under way is cut off before the question is drawn, and
the window that asks comes to the front. Cancel lets the run go on from a fresh screenshot. A yes takes
the screen back, or refuses a step that waited to start a run, and after a yes that closes the app no step
runs until the app is gone or has stayed open for a minute.

The chats and tasks of the hosted page run on our servers, so only the page can stop them. Each page
tells the shell which it has working, and which of those use this computer (`setRunningTurns`), when
it opens and on every change. Stop Agents sends the host command `stop-running-turns` to every window
and Quick Ask without bringing one to the front; the page presses its own Stop for each and holds its
queued messages. The shell waits up to four seconds for the reports to clear, then says what ended,
what was not confirmed, and whether a page never reported (`electron/hostedTurns.ts`,
`electron/stopReport.ts`). A page that is being replaced cannot act on the command, and its turns go on
without it, so for half a minute the shell tells a page that takes over a stopped turn again, and it
claims no end for a turn whose page went before it said so. A page from before the command ignores it, and an older shell has no
`setRunningTurns` for the page to call.

A chat run or a coding turn goes on when the page that showed it is replaced (New Chat, a reload) or
closed, so what the servers work on is kept per account in `localStorage`
(`apps/web/shared/lib/server-turns.ts`). One page looks after each turn nothing shows any more: it holds
the turn's Web Lock, which passes to another window when that page goes, asks the servers whether the
turn still runs, reports it to the shell and cancels it on `stop-running-turns`
(`apps/web/features/desktop-host/hooks/use-server-turns.ts`). A new page reports only once it knows these
turns, so the shell never takes an unread list for nothing at work, and it does not report a turn the
last page saw end. A run the server has not named is looked up by the id of the send that asked for it,
never by its chat, so Stop cannot cancel a run that another window or a phone started there. A window that
shows a turn another one looks after hears of its end from the stored list. In a browser without the shell
nothing is stored, asked or cleared. Images are not covered: a picture cannot be recalled once its page is
gone. What the questions cost is in `docs/runbooks/capacity-and-load-testing.md`.

## AGI Code view

The Code tab of AGI Desktop can open AGI Code, our own app built from the T3 Code source (its
project holds `FORK.md`). Four programs carry the AGI Code name; [agi-code.md](agi-code.md) says which is
which and where each keeps its sessions. The window is off by default. The switch is `agiCode` in the shell's settings,
shown under Settings, General desktop settings, in the group Code, and a native dialog confirms
turning it on. An app
that does not carry the server program leaves the preference out, and then nothing about Code
changes. `apps/desktop/electron/agiCode` owns the shell's side;
`packages/contracts/local-runtime/src/agi-code.ts` owns the contract, and the hosted page reads it
through `apps/web/features/desktop-host/lib/agi-code.ts`.

### Trust boundary

- **Parties.** The hosted page may show, hide or act on AGI Code and open its settings or a thread by
  its id (`agi_code_*` commands). It hears whether the view shows, a status and a reason. It never receives
  the port, a token, a thread title or a path. "Copy details" goes from the shell to the clipboard,
  with the port, the data folder and the home folder taken out.
- **Server.** AGI Code's single-file server, started on first use on a `127.0.0.1` port of its own, never
  4773, which belongs to the AGI Code app. The port stays the same from one start to the next
  (`agiCode/serverPort.ts`), because the page keeps unsent messages, themes and its layout in browser
  storage, which belongs to one address. While another program holds that port the server takes a second
  one, and what was kept under the first is out of sight until it is free again. Secrets reach it over an inherited pipe, not in arguments
  or the environment. The shell sends nothing until the server proves it holds this launch's secret,
  because another program could take the port first.
- **Session.** The shell mints an exchange token that works once and expires in seconds, and spends
  it in its own request, so no page ever holds it. The session cookie lives in the
  `persist:agi-code` partition, which shares nothing with `persist:agi-cloud`.
- **View.** A `WebContentsView`. The server keeps `frame-ancestors 'none'`, because
  one press can approve an agent, so it is never a frame. It and its workers reach their own server and nothing else;
  other links open in the browser. Camera, microphone, notifications, location, screen capture,
  devices and downloads are refused; writing the clipboard is allowed for Copy. Presses in the first
  half second after the page shows or moves the view are ignored, so a page cannot put an Approve
  button under a press meant for itself.
- **Channel.** The view has one preload of its own, `agiCode/viewPreload.ts`, which puts
  `window.agiDesktopFrame` on its page. `packages/contracts/local-runtime/src/agi-code-frame.ts` is
  the whole of it. In: the platform, full screen, the room the window buttons take, light or dark, and
  the zoom. Out: `home` and `settings`. The view had no preload until 2026-12-26. It got this one
  because AGI Code now fills the window, so it has to keep clear of the window buttons, follow the
  app's appearance and zoom, and lead back to Home, and none of that can be read from inside a page.
  The other way, a made-up address that the navigation gate catches, was rejected: it carries nothing
  inwards, and it would make every link on the page a possible command. The handlers live on that one
  `webContents` and answer only its main frame on its own server's address, a request counts only
  while the view is on screen, and any other word is dropped. The preload of the hosted page never
  runs there.
- **Port.** The hosted page, the browser pane and the preview window cannot reach the server's port.
- **Program.** `runAsNode` stays off, so the server ships as its own signed program and never runs
  through the Electron binary.
- **Folders.** The folders allowed in AGI Desktop do not count in AGI Code. The agent asks for each
  one again, and the dialog that turns AGI Code on says so.

### Behaviour

- **Window.** AGI Code fills the window; the hosted page keeps no list and no row beside it. Home and
  Code sit at the same place on both sides, at the top right of the list. While the view is not there
  the page draws the switch itself.
- **Full screen.** The shell tells the hosted page (`HostBridge.fullScreen`) and the view. The room
  for the window buttons and the drag strip go, and come back when it ends.
- **Appearance and zoom.** Both are set once, in the app. The view follows the app's appearance through
  the system colour scheme and the channel, and every window's view gets the zoom of the app.
- **Shortcuts.** While AGI Code is in front, every chord of the window menu has one owner, in
  `AGI_CODE_SHORTCUT_OWNERS`:

  | Chords                                                                                | Who has them                                                  |
  | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
  | New chat, new tab, back, forward, previous and next chat, previous and next tab, find | AGI Code. The menu item does the same there                   |
  | Command O                                                                             | AGI Code, for the project's editor. Open Folder is greyed out |
  | Command W                                                                             | AGI Code while it has a tab to close, else the window closes  |
  | New window, Settings, zoom                                                            | The app. AGI Code never sees them                             |
  | F6                                                                                    | AGI Code when it fills the window, else the app around it     |

- **Account.** The bundled `agi` signs in through the existing device-code sync, over an account-only
  connection when no folder is open. AGI Code never sees the credential. Local models and the
  person's own keys work signed out; the agent and our servers decide what a plan may use, and the
  page shows only what it is told.
- **Data.** `~/.agi-code`, shared with the AGI Code app. One server owns it at a time. When the app
  has it open, the tab says so and offers to open that app.
- **Page.** While the view is not there, the page draws the progress, the reason and the buttons.
  The view steps aside for the page's dialogs and for menus that open over it. F6 moves the keyboard
  between the view and the page where the view does not fill the window.
- **Earlier sessions.** The hosted Code screens stay readable from Settings, in the group Code. They
  are not imported.
- **Stop.** Quit, update and Stop All count the running turns; a server that does not answer counts
  as working, so the question is asked. The shell asks for the number every five seconds while the
  server runs (`agiCodeWork.ts`), and shows it in the menu bar icon's list; a turn also keeps that
  icon there and the computer awake. Stop All ends the server itself, which the question says; the
  threads and the changes already made are kept. Before the shell ends the server it asks it to stop
  the running work (`POST /api/orchestration/stop`), so that it has to be asked again, as the question
  says. A chat that waits for a helper after its turn counts as working too. The server stops when the shell's pipe closes, which also covers a crash. A turn
  that a crash cut short is taken up again at the next start, and asks before each step as before.
- **Update.** The server changes only with AGI Desktop, and its own updater is off. Its database
  moves forward only.

### Size

Without source maps: Linux x64 on 2026-12-25, macOS arm64 on 2026-12-29.

| Part                                                             | Linux x64     | macOS arm64 |
| ---------------------------------------------------------------- | ------------- | ----------- |
| Server, one file with Node inside                                | 167 MB        | 152 MB      |
| Screens; Office viewers and Asian fonts are most of it           | 161 MB        | 163 MB      |
| Native parts for one system: terminal, dictation, images, search | 100 to 190 MB | 93 MB       |
| All of it in one compressed archive                              | not measured  | 156 MB      |

On the Mac Studio the server answers 1.1 seconds after its start, and its page shows about 2 seconds
after the Code tab is pressed. After some turns the server holds about 350 MB of memory and `agi` 45 MB.

The installer grows from 129 MB to 285 MB with it (macOS arm64, 2026-12-29), and the app on disk from
about 290 MB to 740 MB. The founder accepted about 130 MB more in the installer (2026-12-24), after two
savings that are not made yet: compress the Office viewers and Asian fonts, and leave out the dictation
parts, because Desktop has its own dictation. Leaving out the dictation parts saves about 15 MB of the
installer. The fonts are compressed already, so the viewers are what is left to look at.

### In a build of the app

`apps/desktop/electron/agiCodeBundle.mjs` puts the server into a build that is given its archive:

- `AGI_CODE_ARCHIVE_DIR` names a folder with one archive for each architecture that is built
  (`t3-<version>-darwin-<arch>.tar.gz`, from `MAC-BUILD.md` in the AGI Code project). A missing one ends
  the build. Without the variable the app carries no AGI Code.
- AGI Code's own build signs its programs, because its Node needs rights that this app does not have,
  and `signIgnore` in `electron-builder.yml` keeps the packer from signing them again.
- Its notices, that of T3 Code and the LGPL terms included, go into the one notices file the app opens.
- `apps/desktop/electron/agiCodeSource.json` names the commit of AGI Code this app is tested with, and
  a build takes no other. It also says whether the released apps carry AGI Code, today no, and the
  release check holds both apps to that.
- After packing, every file is compared with the archive, every program's signature is checked and the
  server is started once. `scripts/release/verify-desktop-mac-release.sh` asks for the company's
  signature, the hardened runtime and a timestamp on each of its programs.

### Not done

- A signed and notarized app that carries the server. An unsigned one was built and used on macOS arm64
  on 2026-12-29. No released app carries AGI Code yet, and without it the setting does not appear.
- macOS: whether a drag area inside the view moves the window. The page under it drags nothing while
  the view is there, because buttons at the top of the view could otherwise not be pressed.
- Windows: size, start time and memory. macOS and Windows: the acceptance run in the signed app.
- A copy of the database before a newer version first opens it, and a plain refusal of a database
  from a newer version.
- Voice input inside the view, which may not use the microphone. AGI Code leaves its microphone
  button out there and says in Settings, Voice that dictation works in a browser.
- The browser version, on a server in the person's cloud sandbox, waits for a cost decision. It needs
  its own origin, because the sandbox runs code we did not write, and our web server in front of it.

`apps/desktop/electron/agiCode/__tests__/agi-code-acceptance.mjs` proves the boundary in the built
app, against a stand-in server or a real one.

## Local state and credentials

Electron keeps only device-owned shell state such as window preferences,
approved roots, permission decisions, pairing state, and device identity.
The account sign-in is the hosted web session, kept in the persistent
`persist:agi-cloud` Electron session partition.
Provider API keys are not part of Consumer Desktop Cloud. Future Desktop Code
provider credentials belong to the shared host credential broker used by CLI
and VS Code; they must never be copied into renderer storage or Cloud sync.

## Voice and computer-control target

The future Desktop release includes voice control of approved applications and
operating-system actions. Speech recognition, intent/target classification,
deterministic policy, user confirmation, native execution, result verification,
and undo/recovery are separate stages. A classifier such as Jev may advise on
intent, ambiguity, or risk; it cannot grant a permission or authorize a
consequential action. Prefer typed app/connector tools, then controlled browser
automation, then screen-level interaction. This is a target contract, not a
claim that current Desktop voice control is complete.

### Local database: backup, recovery and corruption

The Electron application holds no database of conversations, messages or
artifacts. They live in the managed cloud and are recovered with it
(`docs/runbooks/business-continuity.md`); what Electron stores is the shell
state above, which a reinstall and a fresh sign-in rebuild.

The retained Tauri build does keep a local store, a SQLCipher database, and its
recovery properties are these:

- **Key.** A new installation uses a random 256-bit key held by the operating
  system's credential service (`apps/desktop/src-tauri/src/data/db/key_management.rs`).
  A legacy machine-derived key is proven read-only and then retired by
  rekeying, because it is recomputable by any local process.
- **Corruption.** A file that neither the key nor a plaintext read can open
  fails closed with its bytes untouched, and is never reported as a migration
  (`corrupt_file_is_not_reported_as_a_completed_legacy_migration_and_preserves_bytes`
  in `apps/desktop/src-tauri/src/data/db/encryption.rs`). Corruption and a wrong
  key cannot be told apart, so neither is repaired automatically.
- **Rekey and migration.** The database file and its `-wal` and `-shm`
  sidecars are copied before a rekey, restored together if it fails, and
  deleted once it succeeds; these copies are transient and are not a backup.
- **Cloud-mode data.** Conversations, messages and artifacts created in
  managed-cloud mode are stored by the account through the web API
  (`apps/desktop/src/runtime/CloudRuntime.ts`) and are not kept in this
  database, so losing the file does not lose them. They are not readable
  offline.
- **Local-mode rows.** Nothing copies them anywhere. A lost file, or a lost
  credential-service key, loses them; the product has no scheduled local
  backup, and says so rather than implying one.

## Release state

`scripts/release/publish-desktop-mac-local.sh` builds the Electron macOS application from a
`v-cloud-desktop-*` tag on the owner's Mac, signs each architecture, notarizes the result, validates
the staple and publishes it to the downloads store (D-2026-12-30-01).
`scripts/release/build-desktop-mac-local.sh` does the same without publishing. Both run
`scripts/release/verify-desktop-mac-release.sh`. A working release script is not proof
that an installer is published. The release API and public download page remain
the authority for availability, and no public Electron installer is currently
published. The release API and the updater read GitHub Releases while `baseUrl` in
`apps/web/lib/releases/downloads.json` points there, and our own download store once it does not
(`releasesComeFromIndex` in `apps/web/lib/releases/release-index.ts`).

The retained Tauri workflows use a separate tag and asset namespace. They do
not authorize public Tauri, Linux, Local-inference, or BYOK claims. That stays
true until the Tauri app has passed the release stage of
`docs/specs/tauri-second-app/README.md` (D-2026-12-30-03).

## Retained Tauri source conventions

These conventions describe the retained internal Tauri renderer, not the
public Electron product. **Retired chat folder:** the former
UnifiedAgenticChat component tree must not be recreated; retained Tauri-owned
chat code lives in `apps/desktop/src/features/chat/`.

## Verification

```bash
pnpm --filter @agiworkforce/desktop typecheck:electron
pnpm --filter @agiworkforce/desktop test
pnpm --filter @agiworkforce/desktop check:no-devtools
pnpm --filter @agiworkforce/desktop exec vitest run electron/__tests__/dispatcher.test.ts
```

Website claim tests additionally inspect the executable Electron contract so a
copy-only test cannot certify a shared false premise.
