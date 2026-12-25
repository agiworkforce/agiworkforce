# CLI: models, plugins, other tools and servers

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

`agi models`, `agi plugin`, the parts of `agi marketplace` that work on this computer, and what connects `agi` to other programs. Words were read from the built program 0.0.11 on Linux.

**Set up for this file.** **CLI-LOCAL** is **CLI-HOME** then **CLI-READY** from `cli/install-sign-in-and-chat.md`, then `/exit` and Return. Where `ID` is written, type the id that an earlier step printed. **MODEL-CLOUD**: run `agi models list`, take the first id under Anthropic and write it down; where a step says `MODEL-CLOUD`, type that id.

## Covers

- `command:cli/models`, `command:cli/models-list`, `command:cli/models-status`, `command:cli/models-scan`
- `command:cli/models-set`, `command:cli/plugin`, `command:cli/plugin-list`, `command:cli/plugin-install`
- `command:cli/plugin-info`, `command:cli/plugin-login`, `command:cli/plugin-configure`, `command:cli/plugin-remove`
- `command:cli/plugin-enable`, `command:cli/plugin-disable`, `command:cli/plugin-update`, `command:cli/plugin-digest`
- `command:cli/plugin-sign`, `command:cli/marketplace-list`, `command:cli/marketplace-install`
- `command:cli/marketplace-uninstall`, `command:cli/marketplace-update`, `command:cli/ecosystem`
- `command:cli/ecosystem-scan`, `command:cli/ecosystem-import`, `command:cli/ecosystem-show`, `command:cli/migrate`
- `command:cli/sync`, `command:cli/sync-status`, `command:cli/sync-export`, `command:cli/sync-import`
- `command:cli/mcp-server`, `command:cli/app-server`, `command:cli/acp`, `command:cli/remote-control`

## Flow CLI-CMD-PLUGINS-01: Models and plugins

Covers: `command:cli/models`, `command:cli/models-list`, `command:cli/models-status`, `command:cli/models-scan`, `command:cli/models-set`, `command:cli/plugin`, `command:cli/plugin-list`, `command:cli/plugin-install`, `command:cli/plugin-info`, `command:cli/plugin-login`, `command:cli/plugin-configure`, `command:cli/plugin-remove`, `command:cli/plugin-enable`, `command:cli/plugin-disable`, `command:cli/plugin-update`, `command:cli/plugin-digest`, `command:cli/plugin-sign`, `command:cli/marketplace-list`, `command:cli/marketplace-install`, `command:cli/marketplace-uninstall`, `command:cli/marketplace-update`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 2 to 3, 5, 7 to 22, 27 to 28, 30.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: No plugin installed. Forms named here: `<model>`, `<source>`, `<name>`, `<values>`, `<path>`, `<repository-url>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi models list` | Models under provider headings with sizes and credit prices | 30 s |
| 2 | Run `agi models list --json` | A JSON list with "id", "provider" and "context_window" | 30 s |
| 3 | Run `agi models status` | "Local model servers", "ollama not running" and "lmstudio running" with `agi-test-model` | 15 s |
| 4 | Run `agi models scan --json` | The same servers as JSON | 15 s |
| 5 | Run `agi models set agi-test-model --provider lmstudio` | "Default model set to agi-test-model (lmstudio)" | 5 s |
| 6 | Run `mkdir -p ../plug/.claude-plugin && echo '{"name":"qa-plugin","version":"1.0.0"}' > ../plug/.claude-plugin/plugin.json` | The shell prompt | 5 s |
| 7 | Run `agi plugin digest ../plug` | "sha256:" and 64 characters | 5 s |
| 8 | Run `agi plugin install ../plug --unsafe-no-integrity --unsafe-allow-unsigned` | "WARNING: plugin is unsigned" and "Installed to" a folder ending `plug`, "unsigned" | 5 s |
| 9 | Run `agi plugin list` | A row "plug [claude] [enabled] [unsigned]" | 5 s |
| 10 | Run `agi plugin info qa-plugin` | "Name", "Version", "Publisher not stated", "Signature unsigned", "Installed" and "State enabled" | 5 s |
| 11 | Run `agi plugin configure qa-plugin` | "Plugin 'qa-plugin' has no settings." | 5 s |
| 12 | Run `agi plugin configure qa-plugin A=1 --unset B` | "Plugin 'qa-plugin' has no settings." | 5 s |
| 13 | Run `agi plugin login qa-plugin` | "Plugin 'qa-plugin' bundles no remote connections, so there is nothing to sign in to." | 5 s |
| 14 | Run `agi plugin disable qa-plugin` | "Disabled plugin 'qa-plugin'. Restart agi for its skills, commands, MCP servers and hooks to stop loading." | 5 s |
| 15 | Run `agi plugin enable qa-plugin` | "Enabled plugin 'qa-plugin'." and the same sentence ending "to load." | 5 s |
| 16 | Run `agi plugin update qa-plugin` | "'plug' was installed from a folder, so there is nothing to update it from; install it again from its source" | 10 s |
| 17 | Run `agi plugin sign ../plug --publisher qa --key-file nope` | "failed to read signing key nope" | 5 s |
| 18 | Run `agi marketplace list` | "plug v1.0.0 [user]" and "1 plugin(s) installed." | 5 s |
| 19 | Run `agi marketplace install ../plug --scope user --integrity sha256:00 --unsafe-allow-unsigned` | "Plugin 'plug' is already installed at" its folder | 10 s |
| 20 | Run `agi marketplace update --unsafe-allow-unsigned` | "0 updated, 0 not kept, 1 skipped (local installs)." | 10 s |
| 21 | Run `agi marketplace uninstall plug` | That `plug` is uninstalled | 5 s |
| 22 | Run `agi plugin remove qa-plugin` | "no plugin named 'qa-plugin' is installed." and `agi plugin list`: the step before removed it | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Run `agi models list` | The list prints even with no account service | 30 s |
| 24 | Repeated press | Run `agi models set agi-test-model --provider lmstudio` | The same line again and one default saved | 5 s |
| 25 | Session ends while idle | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 26 | Session ends mid-action | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 27 | Input limits | Run `agi models set nope` | "could not infer provider for model 'nope'." | 5 s |
| 28 | Input limits | Run `agi models set MODEL-CLOUD --provider nothing` | "'nothing' is not a provider. Use one of:" and the names, `lmstudio` and `ollama` among them; the default is unchanged | 5 s |
| 29 | Empty | Run `agi marketplace list` | With nothing installed, a line that says so | 5 s |
| 30 | Error | Run `agi plugin install ../plug` | "no integrity claim: an unsigned plugin needs --integrity sha256:<hex> (or --unsafe-no-integrity)" | 5 s |
| 31 | Offline | Run `agi plugin install https://127.0.0.1:9/none.git --name x --ref main` | An error that it cannot fetch; nothing is installed | 60 s |
| 32 | Refresh | Run `agi models set agi-test-model --provider lmstudio` | The default is the test model again | 5 s |

### Pass

Models were found and saved, and the throwaway plugin was installed, turned off and on by the name it gives itself, and removed.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `rm -rf ../plug`, then close the window.

## Flow CLI-CMD-MACHINE-01: Other tools, copies of the settings and servers

Covers: `command:cli/ecosystem`, `command:cli/ecosystem-scan`, `command:cli/ecosystem-import`, `command:cli/ecosystem-show`, `command:cli/migrate`, `command:cli/sync`, `command:cli/sync-status`, `command:cli/sync-export`, `command:cli/sync-import`, `command:cli/mcp-server`, `command:cli/app-server`, `command:cli/acp`, `command:cli/remote-control`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1, 3 to 7, 10 to 14, 17, 19, 21.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: Nothing imported. Form: `<file>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi ecosystem scan` | The tools found, or "No AI tools or IDEs detected on this machine." | 5 s |
| 2 | Run `agi ecosystem show` | The same with any servers found | 5 s |
| 3 | Run `agi ecosystem import` | What was imported, or "No MCP server configs found to import." | 5 s |
| 4 | Run `agi migrate --dry-run` | "Claude Code migration dry run", "Source:", rows for MCP, Memory, Prompts, Skills, Agents, Hooks and Settings, and "No new files were imported." | 5 s |
| 5 | Run `agi sync status` | A table "File" and "Status" with `config.toml` | 5 s |
| 6 | Run `agi sync export > bundle.json` | "WARNING: this export is UNENCRYPTED and includes config.toml, mcp.json" | 5 s |
| 7 | Run `agi sync import bundle.json` | "Skipped (unchanged):" and the files | 5 s |
| 8 | Run `echo \| agi mcp-server` | The shell prompt again with no error | 15 s |
| 9 | Run `echo \| agi acp` | The shell prompt again with no error | 15 s |
| 10 | Run `agi app-server --listen 127.0.0.1:47911 --allowed-origin http://localhost:3000` | "WebSocket app-server requires AGI_APP_SERVER_TOKEN; auth tokens are never printed" | 10 s |
| 11 | Run `agi app-server --help` | The options "--account-only", "--workspace-consent", "--workspace-consent-at-ms", "--listen", "--allow-public-listen", "--allowed-origin", "--allow-query-token" and "--no-memory" | 5 s |
| 12 | Run `agi remote-control` | "Remote Control is coming soon." | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Run `agi ecosystem scan` | The answer within the wait, not a hang | 5 s |
| 14 | Repeated press | Run `agi sync import bundle.json` | "Skipped (unchanged):" again; nothing is written twice | 5 s |
| 15 | Session ends while idle | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 16 | Session ends mid-action | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 17 | Input limits | Run `agi migrate codex` | "invalid value 'codex' for '[SOURCE]'" and "claude, claude-code" | 5 s |
| 18 | Empty | Run `agi migrate --dry-run` | With no other tool on this computer every row says there is nothing, and "No new files were imported." | 5 s |
| 19 | Error | Run `agi sync import nope.json` | "Failed to read nope.json" | 5 s |
| 20 | Offline | Not applicable: these commands read this computer, and the servers listen on it. | - | - |
| 21 | Refresh | Run `agi sync status` | The same table from a new run | 5 s |

### Pass

Nothing was imported without being listed, and no server stayed running.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `rm -f bundle.json`, then close the window.
