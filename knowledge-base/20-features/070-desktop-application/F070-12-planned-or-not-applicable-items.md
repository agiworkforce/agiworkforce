---
id: "F070-12"
type: "feature"
title: "Planned or not applicable items"
aliases: ["Local agent daemon", "Local MCP servers", "Developer settings", "Native application context", "Cross-application dictation", "Quick Write", "Local model management", "S70.16", "S70.17", "S70.18", "S70.20", "S70.23"]
area: "70 Desktop application"
available_on: ["desktop"]
implementation: {web: "n/a", desktop: "partial", mobile: "n/a", cli: "n/a", vscode: "n/a", chrome: "n/a"}
verification: {web: "n/a", desktop: "not seen by a person", mobile: "n/a", cli: "n/a", vscode: "n/a", chrome: "n/a"}
requirement_items: ["S70.16", "S70.17", "S70.18", "S70.20", "S70.23"]
depends_on: ["surface:desktop", "SYS-connectors-plugins-and-skills", "SYS-voice-and-media", "SYS-local-inference", "SYS-agents-tools-and-automation", "SYS-subscriptions-entitlements-and-usage", "F070-07", "F049-10"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-26"
---
# F070-12 Planned or not applicable items

Five items that the brief says are not applicable or missing on desktop. The code differs for four: local MCP servers run for coding sessions, Quick Write dictates and writes into other apps on macOS, and it reads the selection or, when allowed, the window in front for its own requests. Local model management exists in the web page but the desktop shell refuses it. No local agent daemon was found.

Area: [70. Desktop application](README.md). Requirement items: [S70.16](../../10-requirements/capabilities/070-desktop-application.md#s7016), [S70.17](../../10-requirements/capabilities/070-desktop-application.md#s7017), [S70.18](../../10-requirements/capabilities/070-desktop-application.md#s7018), [S70.20](../../10-requirements/capabilities/070-desktop-application.md#s7020), [S70.23](../../10-requirements/capabilities/070-desktop-application.md#s7023).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | does not apply | does not apply | n/a |
| Desktop | partly built | partly built | not seen by a person |
| Mobile | does not apply | does not apply | n/a |
| CLI | does not apply | does not apply | n/a |
| VS Code | does not apply | does not apply | n/a |
| Chrome | does not apply | does not apply | n/a |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.

## 1. Purpose and user value

**What it does.** Records the status of five desktop capabilities: a background agent service, MCP servers on the computer, reading the active app, dictating into other apps, and managing local models.

**Why it exists.** The brief lists them with statuses; testers and engineers need to know what really exists.

**Who uses it.** Engineers, testers and product owners checking the brief; developers (MCP) and macOS users (dictation) as end users.

**Problems it solves**

- Stale brief statuses
- Not knowing which controls are real

**Use cases**

- Add an MCP server for coding sessions
- Dictate or write into another app by holding a key
- Confirm that local models are not offered on desktop

## 2. User experience

**Where to find it**

- Local MCP servers: Settings > Developer > 'Local MCP servers' (apps/web/features/desktop-host/components/LocalMcpSettings.tsx:34-37; mounted at WebSettingsModal.tsx:253).
- Quick Write: Settings, Desktop app, Quick Write, 'Write anywhere' (macOS only; apps/web/features/desktop-host/components/QuickWriteSettings.tsx).
- Local models panel text 'Local models' with 'Allow local models' exists in Local access (LocalAccessSection.tsx:117-121) but renders only for a Tauri host (host.ts:45-48; host-bridge.ts:690).
- Local agent daemon: no screen.

**Before you start**

- MCP: an approved folder for coding sessions (LocalMcpSettings.tsx:39-40).
- Quick Write: macOS, the switch on after a confirmation, and Accessibility and Microphone permission (apps/desktop/electron/main.ts, confirmQuickWrite).

**Screens and controls**

- MCP: 'Add server', 'Edit config', per-server 'Test', 'Tools', 'Remove', an enable switch, status 'Ready', 'Signed in', 'Needs sign-in', 'Blocked by policy', 'Needs approval' (LocalMcpSettings.tsx:37-61).
- Quick Write: the switch, its keys and settings, and a small panel over the other app (F049-10).
- Native question 'Write into other apps with a held key?' (apps/desktop/electron/main.ts, confirmQuickWrite).

**Journey**

1. MCP: open Developer, press Add server, enter the command, test it, start a coding session; the AGI CLI starts the server for that session.
2. Quick Write: switch on and confirm; grant Accessibility and Microphone; hold the Dictate key over another app, speak and let go; the text goes in there.

**What the person sees and gets**

- MCP: test result text and tool list.
- Quick Write: text in the front app, or copied with the reason in the panel (apps/web/features/desktop-host/lib/quick-write-view.ts).

**Settings**

- dictateIntoFocusedApp (the Quick Write switch) and the quickWrite preferences (macOS only).
- Config file for MCP servers; path ~/.agiworkforce/mcp.json per doc: docs/decisions/wire-or-cut.md:1065.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- Local MCP servers (S70.17): list, add, remove, enable, test, tools, logs, open config and approval review are runtime commands (dispatcher.ts:2862-2925) and a settings pane (LocalMcpSettings.tsx). They run through the AGI CLI for coding sessions, not for the chat assistant: 'MCP servers on this computer, started by the AGI CLI for your coding sessions.' (LocalMcpSettings.tsx:35-36). doc: docs/decisions/wire-or-cut.md:1065 records the decision to wire it.
- Project MCP servers need a native approval review before running (dispatcher.ts:2913; docs/decisions/wire-or-cut.md:724).
- Cross-app dictation (S70.20): Quick Write, described in F049-10. One live run was seen, on macOS on 2026-12-26: hold Right Control, speech recognised on the Mac, words typed into TextEdit in under a second, clipboard unchanged. Every other journey is implemented and tested, not seen running.
- Active app (S70.18): Quick Write reads the app in front, its focused field and the selection for its own requests, and the window text when a request needs it and the person allows it (apps/desktop/electron/quickWrite/session.ts, readSelection and readWindow). Computer use reads the front window through its own helper (computerUseService.ts).

**Incomplete**

- The chat assistant is never given the app in front, its selection or its window text.

**Present but disconnected or switched off**

- Local model management (S70.23): the page client calls local_model_servers, local_model_list and settings commands (runtime-client.ts:582-592) but the Electron dispatcher refuses every one with 'answers every conversation in the cloud. Models running on this Mac are not one of its runtimes.' (dispatcher.ts:3242-3245, :3366-3368). The panel renders only when the host shell is Tauri (host-bridge.ts:690-692).
- Telemetry domain named 'local_daemon' labels the Chrome pairing bridge, not an agent daemon (main.ts:507; desktopTelemetry.ts:10).

**Not available**

- Local agent daemon (S70.16): no persistent agent service found in apps/desktop/electron; the AGI CLI runtime is started per folder and shown as 'CLI in <folder>' (backgroundActivity.ts:23-40).
- Local model management on Electron; local inference on Desktop altogether (dispatcher.ts:3242).
- Quick Write outside macOS (apps/desktop/electron/main.ts, startQuickWrite).

## 4. Required behaviour

**Established requirements**

- A local agent service runs on the machine and keeps accepting work in the background (brief: not applicable anywhere). (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S70.16)
- The desktop app can run MCP servers on the local machine and give their tools to the assistant. (source: S70.17)
- The assistant can read context from the app the user is working in. (source: S70.18)
- Dictation by global shortcut inserts text into the app in use. (source: S70.20)
- Where local models are offered, the desktop app lets the user list, choose and configure them (brief: not applicable). (source: S70.23 in the same brief)
- Local MCP servers on Electron are wired through a Developer settings page. (source: docs/decisions/wire-or-cut.md:1065)
- Custom MCP servers come with every cloud plan, Free included, with Free's own lower count. (source: docs/product/definition.md:474-481 (D-2026-12-07-04))

**Acceptance criteria**

1. Not-applicable items do not appear in the UI: no daemon control exists.
2. Developer shows 'No MCP servers yet...' when empty and 'Approve a folder for coding sessions first...' with no folder.
3. A project-defined MCP server shows 'Needs approval' until reviewed.
4. Turning on Quick Write asks 'Write into other apps with a held key?' and Cancel leaves it off.
5. Quick Write never types into password fields, password managers or terminals.
6. The Local models panel is not shown in the desktop app.
7. Reading the active app by the assistant, if built, must ask for permission first.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- none

**Proposed improvements** (suggestions, not requirements)

- [proposed] Update the brief row S70.23.
- [proposed] Remove the unreachable local-model panel text from the Electron build or document it as Tauri-only.

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| component | LocalMcpSettings | `apps/web/features/desktop-host/components/LocalMcpSettings.tsx` | Developer pane for MCP servers and terminal settings. |
| command | developer_mcp_* commands | `apps/desktop/electron/runtime/dispatcher.ts` | List, add, remove, enable, test, tools, logs, config, approval review (lines 2862-2925). |
| service | developerSessionService MCP calls | `apps/desktop/electron/runtime/developerSessionService.ts` | Calls the AGI CLI's MCP methods. |
| service | mcpApprovalReview | `apps/desktop/electron/runtime/mcpApprovalReview.ts` | Native approval for project MCP servers. |
| service | Quick Write | `apps/desktop/electron/quickWrite/session.ts` | Dictation and writing into the front app, with its rules; the whole map is in F049-10. |
| service | voiceDictation | `apps/desktop/electron/voiceDictation.ts` | Global dictation toggle inside the app. |
| service | main Quick Write wiring | `apps/desktop/electron/main.ts` | startQuickWrite, confirmQuickWrite, dictateFromShortcut, preference handling. |
| service | computerUseService front-app helper | `apps/desktop/electron/runtime/computerUseService.ts` | applicationTakingInput and readFrontWindow. |
| config | computer-use contract | `packages/contracts/local-runtime/src/computer-use.ts` | DeviceFrontWindow shape. |
| command | LOCAL_INFERENCE_COMMANDS refusal | `apps/desktop/electron/runtime/dispatcher.ts` | Refuses local model commands (lines 3242-3245, 3366). |
| component | LocalAccessSection local models panel | `apps/web/features/desktop-host/components/LocalAccessSection.tsx` | Local models panel gated to Tauri. |
| hook | useLocalModels | `apps/web/features/desktop-host/hooks/use-local-models.ts` | Reads local model state; unused on Electron. |
| config | inference contract | `packages/contracts/local-runtime/src/inference.ts` | Local model command names. |
| service | browser bridge | `apps/desktop/electron/browser/bridgeServer.ts` | The only 'local_daemon' telemetry source (main.ts:507). |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| MCP: the page calls developer_mcp_*; main forwards to the AGI CLI for the chosen folder, which starts or tests the server process. | device | dispatcher.ts:2862-2925; LocalMcpSettings.tsx:35 |
| An MCP server may itself contact outside services. | outside service | dispatcher.ts:MCP_SERVERS_REASON line 646-647 (reads files and reaches the network) |
| Quick Write: a held key starts a press, the speech becomes text, and the shell types or copies it. | device | apps/desktop/electron/quickWrite/session.ts |
| Speech is recognised on the Mac when macOS can, otherwise by the transcription route; clean-up and writing go to POST /api/quick-write. | device or our servers | apps/web/features/desktop-host/hooks/use-quick-write.ts |
| Local model commands are answered with a refusal. | device | dispatcher.ts:3366-3368 |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| MCP server definitions | ~/.agiworkforce/mcp.json (per doc: docs/decisions/wire-or-cut.md:1065) | No sync found | Until removed in the pane |
| Quick Write text | Put into the other app or on the clipboard; requests and cleaned dictations also in an encrypted list on the Mac | No | Until the person deletes them; the newest 500 |
| dictateIntoFocusedApp preference | settings.json | No | Until changed |

**Models and providers.** MCP tools are offered to the AGI CLI's coding agent, which uses the session's model. Quick Write models: F049-10. Local model management: no desktop path; public Desktop chat is Cloud only (dispatcher.ts:3242).

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | The panes live in the signed-in hosted app. MCP servers run under the user's own account on the machine. |
| Permissions | MCP: approved folder plus per-project server approval. Quick Write: macOS Accessibility and Microphone; native confirmation to enable. |
| Subscription | doc: docs/product/definition.md:474-481 says connectors, custom MCP servers included, come with every cloud plan, Free included, with Free's own lower counts; no plan check was found in LocalMcpSettings.tsx or the dispatcher MCP cases read, so enforcement for local MCP is unknown. |
| Limits and metering | Quick Write: five minutes a press; clean-up and writing count toward the plan limits. Others: none found in the code. |
| Feature flags | quick_write on the server; none found for the others. |
| Model compatibility | Not model dependent. |
| Provider restrictions | none found in the code |
| Local mode | MCP servers run on the device, and so does Quick Write speech when macOS can recognise the language. The desktop app has no local inference, so 'local models' is not available in Desktop; local-model panel is Tauri-only (host-bridge.ts:690). |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| No folder | MCP page asks to approve a folder first | LocalMcpSettings.tsx:39-40 |
| Empty | 'No MCP servers yet. Add one, or edit the config file.' | LocalMcpSettings.tsx:38 |
| Error | 'MCP servers could not be read.' and 'That could not be done.' | LocalMcpSettings.tsx:41-42 |
| Project server | 'From a project. Review it in the Code rail before it can run.' | LocalMcpSettings.tsx:46 |
| Password manager or macOS sign-in prompt | Quick Write records nothing | apps/desktop/electron/quickWrite/session.ts |
| Front app unreadable | A notification says Quick Write could not start | apps/desktop/electron/quickWrite/session.ts, start |
| Dictation too long | The recording ends by itself after five minutes and its words are kept | apps/desktop/electron/quickWrite/session.ts, finishRecording |
| Non-macOS | Quick Write is not offered | apps/desktop/electron/main.ts, startQuickWrite |
| Local model request | Refused as unsupported-platform | dispatcher.ts:3366-3368 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/web/features/desktop-host/__tests__/LocalMcpSettings.test.tsx`: MCP pane
- `apps/desktop/electron/__tests__/mcpApprovalReview.test.ts`: Project MCP approval dialog
- `apps/desktop/electron/__tests__/approvalReview.test.ts`: Approval review dialogs
- `apps/desktop/electron/__tests__/quickWriteSession.test.ts`: Quick Write: where text goes
- `apps/desktop/electron/__tests__/voiceDictation.test.ts`: Global dictation toggle
- `apps/web/features/desktop-host/__tests__/QuickWritePanel.test.tsx`: Quick Write panel
- `apps/web/features/desktop-host/__tests__/LocalModelsPanel.test.tsx`: Local models panel (Tauri path)
- `apps/desktop/electron/__tests__/computerUseSession.test.ts`: Computer-use session which uses the front app reader

**Test scenarios**

- **Add MCP server**
  1. Approve a folder
  2. Settings > Developer > Add server
  3. Press Test
  - Expected: Test result shown; server listed with status
- **Project server approval**
  1. Open a folder with a project MCP file
  2. Open the Code rail
  - Expected: 'Needs approval' and a native review before running
- **Enable Quick Write**
  1. Switch on 'Write anywhere'
  2. Cancel the question
  - Expected: The switch stays off
- **Dictate**
  1. Enable and grant Accessibility
  2. Focus a text editor
  3. Hold the Dictate key, speak, let go
  - Expected: The words appear in the editor
- **Password manager**
  1. Bring a password manager to the front
  2. Hold the Dictate key
  - Expected: Nothing is recorded or typed
- **Local models**
  1. Open Local access in Desktop
  - Expected: No Local models panel

**Where to look when it fails**

- DesktopRuntimeError code unsupported-platform for local model commands
- Console warnings that begin with '[quick-write]'
- MCP test output in the Developer pane
- Telemetry domain 'local_daemon' means the Chrome bridge

**Hands-on test plans**

- Desktop: [70-qa/test-plans/desktop/070-desktop-application.md](../../70-qa/test-plans/desktop/070-desktop-application.md)

## 10. Gaps and dependencies

- **The brief of 2026-11-24 still lists S70.17, S70.18, S70.20 and S70.23 as they were then** Affects: Documentation and test planning. Evidence: dispatcher.ts, main.ts. Work needed: Read the capability ledger for the status
- **MCP tools reach only the coding agent, not the chat assistant** Affects: surface:desktop chat users. Evidence: LocalMcpSettings.tsx:35-36. Work needed: Decide whether chat should get local MCP tools
- **The chat assistant gets no context from the app in front; only Quick Write does** Affects: surface:desktop. Evidence: apps/desktop/electron/quickWrite/session.ts, readWindow. Work needed: Design a permissioned context reader for chat
- **Local model panel code ships in the web app but is unreachable on Electron** Affects: Maintainers. Evidence: host.ts:45-48; host-bridge.ts:690. Work needed: Keep as Tauri-only or remove from the shared page
- **Per-plan custom MCP counts (Free 1) have no check for local MCP, and the docs do not say whether they apply to it** Affects: Subscription consistency. Evidence: docs/product/definition.md:449-481; no check in LocalMcpSettings.tsx. Work needed: Confirm where it is enforced or add it

**Depends on**

- surface:desktop
- SYS-connectors-plugins-and-skills
- SYS-voice-and-media
- SYS-local-inference
- SYS-agents-tools-and-automation
- SYS-subscriptions-entitlements-and-usage
- F070-07
- F049-10

## Unknown

- Whether local MCP is plan-gated anywhere
- Why the brief lists S70.23 as not applicable anywhere
