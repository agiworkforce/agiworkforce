<!--
  This file is the VS Code Marketplace "Details" page, it ships byte-identical
  inside the VSIX. Keep it user-facing; every claim here must be true of the
  packaged extension. Contributor and architecture notes live in
  docs/CONTRIBUTING-NOTES.md, which .vscodeignore excludes from the VSIX.
  Links must be absolute https URLs: vsce resolves relative links against the
  repository root, not this folder, so a relative link breaks on the listing.

  Status: Current
  Owner: Extension lead
  Purpose: Marketplace listing copy for AGI Code.
  Last updated: 2026-12-26
-->

# AGI Code for VS Code

AI pair programming that stays scoped to your repository. Chat, agent runs, code
edits, and session history are scoped to the workspace you have open and are
driven by the AGI CLI running on your own machine.

> **Public preview.** Features and defaults may change between releases.

## Requirements

- VS Code 1.100 or newer.
- **AGI CLI 0.0.1 or newer** available as `agi` on your `PATH`. Chat, agent
  runs, and session history all run through the local `agi app-server`
  process. Run **AGI Code: Install AGI CLI** to install it, or point
  `agiWorkforce.cliPath` at a binary you already have. Asking before a command
  reads outside the workspace or a secret file, approving project MCP servers,
  and restoring one turn's changes need the latest AGI CLI; an older CLI still
  runs chats and edits without them.
- A trusted workspace. In a restricted workspace, the local `agi app-server`
  process is not started, so chat, agent runs, and session history wait until
  you trust the folder; git and terminal commands and inline completions are
  disabled; and endpoint, CLI path, model, and startup settings cannot be
  overridden by workspace settings.
- An AGI Cloud account only when you choose Managed Cloud or cloud-backed
  editor extras such as inline completions, memory, and feedback. Local models
  and provider API keys stay available through the AGI CLI without an AGI
  subscription.

## Quick start

1. Install the extension and open a folder you trust.
2. Make sure `agi` runs from your terminal, or run **AGI Code: Install AGI CLI**.
3. Click the **AGI Code** icon in the Activity Bar, or press
   `Ctrl+Shift+A` (`Cmd+Shift+A` on macOS) or `Ctrl+Esc` (`Cmd+Esc` on macOS).
4. Ask a question, or type `@agi` in VS Code's own Chat view.

Run **AGI Code: Show Getting Started** at any time to reopen the
walkthrough.

## Features

**Chat where you are working.** A sidebar chat view, a full-width
**AGI Code: Open Chat in Editor** panel, and an `@agi` participant in VS Code's
native Chat with `/explain`, `/fix`, `/refactor`, `/tests`, `/docs`, and
`/model`.

**Repository context you choose.** Mention workspace files with `@` in the
composer or **AGI Code: Mention File in Chat**, and review what is attached with
**AGI Code: Show Context Files**. Attachments are validated against path
traversal, symlinks, folders, and sensitive filenames before anything is sent,
and the current editor selection can be included as context.

**Reviewable edits.** Proposed changes open in VS Code's native diff view.
Accept or reject one change, all in a file, or all of them. While the cursor is
inside a proposed change, or anywhere in its comparison, `Ctrl/Cmd+Shift+A` or
`Ctrl/Cmd+Shift+Enter` accepts it and `Ctrl/Cmd+Shift+R` or `Escape` rejects it.
Anywhere else these keys keep their usual meaning.
What a reply already wrote is coloured in the open file, with **Keep** and
**Undo** above each change. `Alt+F5` goes to the next change and
`Shift+Alt+F5` to the previous one.
`agiWorkforce.autoApplyFixes` is off by default.

**Approval modes you choose.** **Ask first** asks before file edits and before
commands that need approval; read-only actions and commands classified as safe,
such as listing files, searching, or `git status`, can run without a prompt.
Running your tests asks the first time; you can allow that command from then on.
**Edit automatically** applies ordinary edits and asks before every shell command. **Edit and run** (the
default) applies ordinary edits and runs commands known to be safe. A second model
checks other ordinary commands and either lets them run, stops them with a reason, or asks
you. It can be wrong, so use Ask first for changes you want to see first. Pushes,
reads outside the workspace, files that may hold secrets, git hooks and MCP
settings always need you, and with a local model there is no second model, so
other commands ask. **Plan** proposes a plan before editing, and
**Bypass permissions** skips approval prompts only after you confirm the risk.
Turn on `agiWorkforce.agent.requireShellApproval` to be asked before every
command. A chat keeps its own mode; a new chat starts with the mode in your
settings. Use the composer control or **AGI Code: Choose Agent Mode**; normal Tab
and Shift+Tab focus traversal is never repurposed to change authority.

**Model selection that reflects what you can actually use.**
**AGI Code: Select Model** lists the models available to the resolved plan and
providers; the default `auto` routes each turn by task. The status bar shows
the active model and non-default agent mode.

**Session history per workspace.** **AGI Code: Show Sessions History** lists the
developer sessions the local runtime owns for this folder, so you can reopen
or delete earlier conversations.

**Editor utilities.** Explain selection, fix, refactor, generate tests,
generate docs, code review with diagnostics, explain error, terminal command
suggestion and output explanation, hover actions, CodeLens actions, and a token
counter. Hover, CodeLens, and inline completions are each opt-in.

**Memory.** When you are signed in to AGI Cloud, **AGI Code: Memory** manages short
facts saved to your AGI account, shared with the AGI web app, CLI and mobile
app. While `agiWorkforce.memory.enabled` is on, those facts are added to your
turns as bounded, untrusted context; turn it off and nothing saved is sent.

**Council.** **AGI Code: Ask a Council** puts one question to several models in AGI
Cloud. They answer without seeing each other, review the answers and decide on
one. You see who takes part, what it is estimated to use and the whole request,
and it starts only after you confirm. A council is very high cost. The answer
opens as a document with a short report and is saved in your AGI chats.

Set **Open chat in** to **Sidebar** or **Editor tab** to choose where the Open
Chat command and its keyboard shortcut take you.

Use **More → Output style** to select a preset or edit custom response instructions.
The selection applies to future turns in the current panel. Custom text is saved
in your VS Code profile for reuse.

In an open Managed Cloud chat in a trusted local workspace, select the microphone
button to open the recording page in your browser. After you stop recording,
AGI Cloud returns the transcript to the composer. You can edit it before sending.

## Commands

Every command is available from the Command Palette under **AGI Code**.
The most used ones:

| Command                         | Default keybinding                                        |
| ------------------------------- | --------------------------------------------------------- |
| AGI Code: Open Chat             | `Ctrl+Shift+A` / `Cmd+Shift+A`, or `Ctrl+Esc` / `Cmd+Esc` |
| AGI Code: Open Chat in Editor   | None                                                      |
| AGI Code: New Conversation      | `Ctrl+Shift+Alt+N` / `Cmd+Shift+Alt+N`                    |
| AGI Code: Explain Selection     | `Ctrl+Shift+Alt+E` / `Cmd+Shift+Alt+E`                    |
| AGI Code: Ask About Code        | `Ctrl+Shift+Alt+A` / `Cmd+Shift+Alt+A`                    |
| AGI Code: Explain Error         | `Ctrl+Shift+Alt+X` / `Cmd+Shift+Alt+X`                    |
| AGI Code: Choose Agent Mode     | `Ctrl+Shift+Alt+G` / `Cmd+Shift+Alt+G`                    |
| AGI Code: Run Terminal Command  | `Ctrl+Shift+Alt+T` / `Cmd+Shift+Alt+T`                    |
| AGI Code: Select Model          | None                                                      |
| AGI Code: Restart Local Runtime | None                                                      |
| AGI Code: Account & Usage       | None                                                      |
| AGI Code: Send Feedback         | None                                                      |

Once you have used VS Code's own Agents window, `Ctrl/Cmd+Shift+A` opens that window
instead, so use `Ctrl/Cmd+Esc` for AGI Code. On Windows the system may take `Ctrl+Esc` for
the Start menu.

## Settings

| Setting                                      | Default                               | What it does                                                                                                                                        |
| -------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `agiWorkforce.cliPath`                       | `agi`                                 | Executable used to start the local `app-server`. Changing it restarts running runtimes.                                                             |
| `agiWorkforce.model`                         | `auto`                                | Default model. `auto` routes each turn by task across the models your plan can reach.                                                               |
| `agiWorkforce.agent.mode`                    | `auto`                                | `ask` (Ask first), `auto` (Edit and run), `plan` or `bypass` for new conversations.                                                                 |
| `agiWorkforce.agent.effort`                  | `medium`                              | Reasoning effort, from `none` to `max`, for providers with an explicit effort axis.                                                                 |
| `agiWorkforce.agent.thinking`                | `false`                               | Extended thinking for cloud-backed editor utilities only.                                                                                           |
| `agiWorkforce.composer.followUpBehavior`     | `queue`                               | Whether a message sent mid-turn queues or steers. `Ctrl/Cmd+Enter` uses the other behavior once.                                                    |
| `agiWorkforce.composer.escapeStops`          | `false`                               | Allow Escape in the composer to stop the active response. While AGI waits for an answer and the composer is empty, Escape denies that step instead. |
| `agiWorkforce.chat.focusView`                | `false`                               | Keep running tool activity collapsed. Toggle it from More actions or the Command Palette.                                                           |
| `agiWorkforce.continueAfterReload`           | `true`                                | Go on with a response a window reload cut off.                                                                                                      |
| `agiWorkforce.contextLines`                  | `50`                                  | Surrounding lines included as context.                                                                                                              |
| `agiWorkforce.context.warningPercent`        | `90`                                  | Warn at this percentage of the context window. Use `0` to turn off the warning.                                                                     |
| `agiWorkforce.editorContext.attachOpenFile`  | `true`                                | Include the open file when automatic editor context is enabled.                                                                                     |
| `agiWorkforce.editorContext.attachSelection` | `true`                                | Include selected text as a separate attachment when automatic editor context is enabled.                                                            |
| `agiWorkforce.hoverEnabled`                  | `false`                               | Quick actions when hovering an identifier.                                                                                                          |
| `agiWorkforce.codeLensEnabled`               | `false`                               | Action lenses above functions and classes.                                                                                                          |
| `agiWorkforce.markAgentEdits`                | `true`                                | Colour what a reply changed in open files, with Keep and Undo above each change.                                                                    |
| `agiWorkforce.autoApplyFixes`                | `false`                               | Apply suggested fixes without showing a diff first.                                                                                                 |
| `agiWorkforce.inlineCompletions.enabled`     | `false`                               | Ghost-text completions. Sends surrounding code to AGI Cloud; sensitive files are excluded.                                                          |
| `agiWorkforce.inlineCompletions.debounceMs`  | `300`                                 | Delay before requesting a completion.                                                                                                               |
| `agiWorkforce.inlineCompletions.maxLength`   | `500`                                 | Maximum completion length in characters.                                                                                                            |
| `agiWorkforce.memory.enabled`                | `true`                                | Add the memory facts saved to your AGI account to your turns.                                                                                       |
| `agiWorkforce.activateOnStartup`             | `false`                               | Start account and device background work when the window opens instead of on first use.                                                             |
| `agiWorkforce.apiEndpoint`                   | `https://agiworkforce.com/api/llm/v1` | The AGI service the editor and the agent use. Changing it restarts the local runtime.                                                               |
| `agiWorkforce.telemetryEnabled`              | `false`                               | Product usage events, also subject to VS Code's own telemetry setting.                                                                              |

Memory, inline completions and auto-apply can only be turned on in your own
user settings. A repository, folder, dev container or remote settings file can
keep one of them off with `agiWorkforce.optOut.memory`,
`agiWorkforce.optOut.inlineCompletions` or `agiWorkforce.optOut.autoApplyFixes`.

Run **AGI Code: Open Settings** for the full list with inline
explanations.

## Privacy

- The developer-session host runs through the AGI CLI on your machine. Local
  models stay on-device, provider API keys send directly to the named
  provider, and Managed Cloud sends to AGI infrastructure. The chat header
  names the boundary in use, Local, Your key, or Managed Cloud, before a request
  is sent, and switching a live session across a provider boundary starts a
  new thread instead of forwarding the earlier transcript.
- VS Code sessions stay scoped to the workspace folder. A session on a local
  model or your own provider key stays on this machine. When a chat runs on
  Managed Cloud, its messages are also saved to your AGI account's chat history,
  where AGI on the web and your other signed-in AGI apps can show them.
- Account, plan and device checks wait until you open the AGI view, run an
  AGI command, or reopen an AGI session, unless you turn on
  `agiWorkforce.activateOnStartup`.
- Inline completions are **off** by default; enabling them sends surrounding
  code to AGI Cloud when you pause typing in a workspace file, at most 100
  lines and about 6,000 characters before the cursor. Nothing is sent until you
  close the first-use notice. Files matching the sensitive-file denylist
  (`.env`, `.pem`, `.ssh/`, credentials, `secrets.json`, and similar), files
  withheld by git ignore rules or `files.exclude` and `search.exclude`, unsaved
  new files, settings and other non-file editors are excluded. A restricted
  workspace cannot turn them on from its own settings.
- A Local default model is never swapped for an AGI Cloud model. With one
  selected, Fix, Refactor, Generate Tests and Generate Docs run in the chat on
  that model, and Code Review, Suggest Terminal Command and inline completions,
  which run only on AGI Cloud, send nothing and say so.
- Memory facts are stored in your AGI account, not in this workspace. See
  **Memory** above for when they are sent. Notes an earlier version saved in a
  workspace are copied to your account only while memory is on and after you
  choose to copy them.
- **AGI Code: Ask a Council** sends your question to AGI Cloud whatever your
  default model is. Selected text goes with it only when you choose to send it,
  and the request is shown to you before it starts. Restricted workspaces and
  sensitive files are never offered.
- **AGI Code: Send Feedback** sends what you type, with your VS Code, operating
  system and extension versions, to AGI from your signed-in account.
- Credentials from browser sign-in are stored in VS Code `SecretStorage`.
  **AGI Code: Sign Out of AGI Cloud** removes them and also signs out the AGI CLI
  on this machine.
- Privacy policy: <https://agiworkforce.com/privacy>.

## Usage events

Usage events are **off** by default. When `agiWorkforce.telemetryEnabled` is
on, VS Code's telemetry setting allows it, and your account's privacy choices
allow product analytics, the extension sends a few named events from Managed
Cloud work (for example, stopping a response or accepting a suggested edit) to
your account at `/api/analytics/events`. Events carry no prompt, code, or file
names, and nothing is sent for sessions on a local model or your own key.

## Uninstalling

Removing the extension from the Extensions view removes only the extension. The
AGI CLI belongs to your machine, not to VS Code, so these stay until you remove
them:

- The AGI CLI program in `~/.agi/bin`, and the `# AGI CLI` line the installer
  added to your shell profile so `agi` is on your `PATH`.
- The CLI's home folder, `~/.agiworkforce`: your sessions, approval history,
  saved memory and sign-in.

To remove everything, run **AGI Code: Sign Out of AGI Cloud** first (it also
signs the CLI out), uninstall the extension, delete `~/.agi/bin`, delete the
`# AGI CLI` line and the line under it from your shell profile, and delete
`~/.agiworkforce` if you also want your sessions gone. Installing the extension
again without deleting `~/.agiworkforce` brings your sessions back.

## Support

- Documentation: <https://agiworkforce.com/docs>
- Bug reports and feature requests: run **AGI Code: Send Feedback** while signed
  in to AGI Cloud.
- Questions: use the Marketplace Q&A tab for this extension.

## License

Proprietary. © 2026 AGI Workforce. The license terms ship with the extension
in its `LICENSE` file.
