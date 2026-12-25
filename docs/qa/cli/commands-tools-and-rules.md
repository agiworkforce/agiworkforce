# CLI: servers, hooks, triggers and approvals

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

`agi mcp`, `agi hooks`, `agi triggers`, `agi approvals` and `agi execpolicy`, all on this computer. Words were read from the built program 0.0.11 on Linux.

**Set up for this file.** **CLI-LOCAL** is **CLI-HOME** then **CLI-READY** from `cli/install-sign-in-and-chat.md`, then `/exit` and Return. Where `ID` is written, type the id that an earlier step printed.

## Covers

- `command:cli/mcp`, `command:cli/mcp-add`, `command:cli/mcp-list`, `command:cli/mcp-get`, `command:cli/mcp-enable`
- `command:cli/mcp-disable`, `command:cli/mcp-allow`, `command:cli/mcp-ask`, `command:cli/mcp-block`
- `command:cli/mcp-unset`, `command:cli/mcp-login`, `command:cli/mcp-logout`, `command:cli/mcp-remove`
- `command:cli/hooks`, `command:cli/hooks-list`, `command:cli/hooks-add`, `command:cli/hooks-remove`
- `command:cli/triggers`, `command:cli/triggers-list`, `command:cli/triggers-add`, `command:cli/triggers-remove`
- `command:cli/triggers-enable`, `command:cli/triggers-disable`, `command:cli/triggers-filter`
- `command:cli/approvals`, `command:cli/approvals-list`, `command:cli/approvals-allow`, `command:cli/approvals-deny`
- `command:cli/approvals-ask`, `command:cli/approvals-session`, `command:cli/approvals-remove`
- `command:cli/approvals-export`, `command:cli/approvals-import`, `command:cli/approvals-reset`
- `command:cli/approvals-history`, `command:cli/approvals-mode`, `command:cli/execpolicy`

## Flow CLI-CMD-MCP-01: Add, check, limit and remove a server

Covers: `command:cli/mcp`, `command:cli/mcp-add`, `command:cli/mcp-list`, `command:cli/mcp-get`, `command:cli/mcp-enable`, `command:cli/mcp-disable`, `command:cli/mcp-allow`, `command:cli/mcp-ask`, `command:cli/mcp-block`, `command:cli/mcp-unset`, `command:cli/mcp-login`, `command:cli/mcp-logout`, `command:cli/mcp-remove`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 12, 15 to 16, 18 to 19, 22 to 23, 25 to 27.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: No server added. Forms: `<name>`, `<server>`, `<tool>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi mcp` | "Manage the global MCP server registry" and "add", "list", "get", "enable", "disable", "allow", "ask", "block", "unset", "login", "logout", "remove" | 5 s |
| 2 | Run `agi mcp list` | "No MCP servers registered in" and the file `mcp.json` | 5 s |
| 3 | Run `agi mcp add demo --command cat --arg -v` | "Registered MCP server 'demo' in" and the file | 5 s |
| 4 | Run `agi mcp list` | A row "demo enabled stdio cat" | 5 s |
| 5 | Run `agi mcp get demo` | "name", "status", "transport", "target", "file" and a "connection" line that says whether it could connect | 20 s |
| 6 | Run `agi mcp disable demo` | "Turned off MCP server 'demo'. A running session keeps it until `/mcp restart`." | 5 s |
| 7 | Run `agi mcp enable demo` | "Turned on MCP server 'demo'." | 5 s |
| 8 | Run `agi mcp allow demo` | "every tool from 'demo' now runs without asking" and the file `policy.toml` | 5 s |
| 9 | Run `agi mcp ask demo tool1` | "'tool1' from 'demo' now asks before it runs" | 5 s |
| 10 | Run `agi mcp block demo tool2` | "'tool2' from 'demo' is now blocked" | 5 s |
| 11 | Run `agi mcp unset demo tool2` | "Your setting for 'tool2' from 'demo' is removed" | 5 s |
| 12 | Run `agi mcp add web --url http://127.0.0.1:9/mcp --transport http --header "X-A: b" --env A=1 --force` | "Registered MCP server 'web'" | 5 s |
| 13 | Run `agi mcp login web` | The sign-in of that server, or why it cannot start. With nothing on that address it fails and saves nothing | 30 s |
| 14 | Run `agi mcp logout web` | That there is no stored sign-in, or that the stored one is removed. Write which | 10 s |
| 15 | Run `agi mcp remove web` | "Removed MCP server 'web'. Re-add it with:" and the command | 5 s |
| 16 | Run `agi mcp remove demo` | "Removed MCP server 'demo'. Re-add it with: agi mcp add demo --command cat" | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Run `agi mcp get nope` | An answer within the wait, not a hang | 10 s |
| 18 | Repeated press | Run `agi mcp add demo --command cat` | "Registered MCP server 'demo'" | 5 s |
| 19 | Repeated press | Run `agi mcp add demo --command cat` | "MCP server 'demo' already exists." and how to replace it | 5 s |
| 20 | Session ends while idle | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 21 | Session ends mid-action | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 22 | Input limits | Run `agi mcp add bad` | "pass either --command <executable> for a stdio server or --url <url> for a remote one" | 5 s |
| 23 | Error | Run `agi mcp remove nope` | "no MCP server named 'nope' in the registry" | 5 s |
| 24 | Offline | Not applicable: these commands read and write this computer; a server that cannot be reached is tried in the steps above. | - | - |
| 25 | Refresh | Run `agi mcp list` | "demo" is still listed by a new run | 5 s |
| 26 | Refresh | Run `agi mcp remove demo` | "Removed MCP server 'demo'." | 5 s |
| 27 | Empty | Run `agi mcp list` | "No MCP servers registered in" and the file | 5 s |

### Pass

Each server added was listed by a new run and removed again, and every wrong value was refused in words.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Nothing is left when the last steps passed. Otherwise run `agi mcp remove demo`, then close the window.

## Flow CLI-CMD-RULES-01: Hooks, triggers and what may run without asking

Covers: `command:cli/hooks`, `command:cli/hooks-list`, `command:cli/hooks-add`, `command:cli/hooks-remove`, `command:cli/triggers`, `command:cli/triggers-list`, `command:cli/triggers-add`, `command:cli/triggers-remove`, `command:cli/triggers-enable`, `command:cli/triggers-disable`, `command:cli/triggers-filter`, `command:cli/approvals`, `command:cli/approvals-list`, `command:cli/approvals-allow`, `command:cli/approvals-deny`, `command:cli/approvals-ask`, `command:cli/approvals-session`, `command:cli/approvals-remove`, `command:cli/approvals-export`, `command:cli/approvals-import`, `command:cli/approvals-reset`, `command:cli/approvals-history`, `command:cli/approvals-mode`, `command:cli/execpolicy`

First run: to confirm. First run: seen in part on 2026-12-25 (Linux, test model; a script typed the steps and found the quoted words on screen): steps 1 to 21, 23 to 28, 30 to 33, 36 to 39, 41.

### Preconditions and visual anchors

- Start: Terminal, set up CLI-LOCAL.
- State: No hook, trigger or rule added. Forms: `<event>`, `<command>`, `<index>`, `<id>`, `<scope>`, `<rule>`, `<mode>`, `<file>`.
- Anchors: the shell prompt in `proj`.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `agi hooks list` | "No hooks configured." and an example | 5 s |
| 2 | Run `agi hooks add SessionStart "echo hi"` | "Added hook 1 under SessionStart in" and `hooks.json` | 5 s |
| 3 | Run `agi hooks list` | "SessionStart:", "- echo hi" and "1 events configured." | 5 s |
| 4 | Run `agi hooks remove SessionStart 1` | "Removed hook 1 (echo hi) from SessionStart" | 5 s |
| 5 | Run `agi triggers` | "No triggers yet. Add one with `agi triggers add`" and the file | 5 s |
| 6 | Run `agi triggers add daily --prompt "QA short" --cron "0 9 * * *"` | "Added trigger daily to" the file and "Start or restart `agi --daemon` to run it." | 5 s |
| 7 | Run `agi triggers add hook1 --prompt "QA short" --webhook github --event issues` | "It runs when a request reaches" a local address and "Webhook secret (shown once, stored in triggers.json):" | 5 s |
| 8 | Run `agi triggers add w1 --prompt "QA short" --watch . --glob "*.md" --model agi-test-model` | "Added trigger w1" | 5 s |
| 9 | Run `agi triggers list` | "Triggers (3):" with "daily", "hook1", "w1", each "on" | 5 s |
| 10 | Run `agi triggers disable daily` | "Turned trigger daily off" | 5 s |
| 11 | Run `agi triggers enable daily` | "Turned trigger daily on" | 5 s |
| 12 | Run `agi triggers filter hook1 --quiet-for 60 --when /sender/login=me` | "Updated trigger hook1" | 5 s |
| 13 | Run `agi triggers filter hook1 --clear` | "Updated trigger hook1 in" the file | 5 s |
| 14 | Run `agi triggers remove daily` | "Removed trigger daily from" the file | 5 s |
| 15 | Run `agi triggers remove hook1` | "Removed trigger hook1 from" | 5 s |
| 16 | Run `agi triggers remove w1` | "Removed trigger w1 from" | 5 s |
| 17 | Run `agi approvals allow "git status"` | "Always allow: git status" | 5 s |
| 18 | Run `agi approvals deny "domain:*.example.com"` | "Always deny: domain:*.example.com" | 5 s |
| 19 | Run `agi approvals ask "git push"` | "Always ask: git push" | 5 s |
| 20 | Run `agi approvals session "ls"` | "Allow for this process: ls" | 5 s |
| 21 | Run `agi approvals list` | "Permissions:" with "Allow", "Ask", "Deny", "Session" and the rules above; the session rule is gone | 5 s |
| 22 | Run `agi approvals export > rules.json` | The shell prompt; the file holds "always_allow", "always_deny" and "ask_list" | 5 s |
| 23 | Run `agi approvals history --limit 5` | "No approval decisions recorded yet." in a new home | 5 s |
| 24 | Run `agi approvals mode` | "New sessions start in default." | 5 s |
| 25 | Run `agi approvals mode plan` | "New sessions start in plan." | 5 s |
| 26 | Run `agi approvals mode default` | "New sessions start in default." | 5 s |
| 27 | Run `agi approvals remove allow "git status"` | "Removed allow rule: git status" | 5 s |
| 28 | Run `agi approvals reset` | "Approval rules reset." | 5 s |
| 29 | Run `agi approvals import rules.json --replace` | A line that says the rules were imported | 5 s |
| 30 | Run `agi execpolicy` | "allowed command prefix(es):" with `cat`, `git status`, `ls` and others | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 31 | Loading | Run `agi approvals list` | The rules appear within the wait | 5 s |
| 32 | Repeated press | Run `agi approvals allow "git status"` | "Always allow: git status" | 5 s |
| 33 | Repeated press | Run `agi approvals allow "git status"` | The same line; `agi approvals list` shows the rule once | 5 s |
| 34 | Session ends while idle | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 35 | Session ends mid-action | Not applicable: these commands read and write this computer only, with no account. | - | - |
| 36 | Input limits | Run `agi triggers add bad --prompt x --cron nope` | "invalid cron expression 'nope'" and the five fields a schedule has | 5 s |
| 37 | Input limits | Run `agi hooks remove SessionStart 9` | "no hooks configured for SessionStart" | 5 s |
| 38 | Empty | Run `agi approvals remove allow nothing` | "No allow rule matched: nothing" | 5 s |
| 39 | Error | Run `agi triggers enable nope` | "No trigger named nope. `agi triggers list` shows them." | 5 s |
| 40 | Offline | Not applicable: hooks, triggers and rules are files on this computer. | - | - |
| 41 | Refresh | Run `agi approvals list` | "git status" is still allowed in a new run | 5 s |

### Pass

Each thing added was listed by a new run and removed again, and no rule was wider than what was typed.

### Fail

Take a screenshot of the whole window, and write the step number, the command, the words printed and `echo $?`. Cover any key or secret before sharing the picture.

### Reset

Run `agi approvals reset` and `rm -f rules.json`, then close the window.
