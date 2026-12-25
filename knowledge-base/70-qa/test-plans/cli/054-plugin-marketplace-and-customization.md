---
id: "PLAN-cli-054"
type: "test-plan"
title: "CLI · 54. Plugin marketplace and customization"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "54"
---
# CLI · 54. Plugin marketplace and customization

19 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S54.02 Plugins tab.

- **Expected:** A Plugins section lists available and installed plugins.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/lib.rs:2017; apps/cli/src/lib.rs:6769
- **Where to find it:** Type /plugins in the chat (opens the Plugins overlay). CLI: agi plugin list (labels found in the code)

## S54.03 Skills tab.

- **Expected:** A Skills section sits beside plugins in the customization area.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6199; apps/cli/src/skills.rs:144
- **Where to find it:** Type /skills in the chat (text list). Type /skills-toggle to open the Skills overlay (labels found in the code)

## S54.04 Connectors tab.

- **Expected:** A Connectors section sits in the customization area.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2126; apps/cli/src/lib.rs:2213
- **Where to find it:** Type /connectors in the chat. CLI: agi connectors (labels found in the code)
- **Needs:** a signed-in account in a Managed Cloud session; connectors are on every cloud plan, Free included (D-2026-12-07-04). agi connectors refuses only when the account's cached capability check denies Connectors (apps/cli/src/lib.rs:7450-7454; apps/cli/src/tier_cache.rs:410-426), and a Local or own-key session says the account's connectors are not offered to it (apps/cli/src/claude_parity.rs:2788-2790)

## S54.05 Public marketplace.

- **Expected:** A user can browse a public plugin marketplace and install from it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Owner decision is open on this item.**
- **Where to find it:** CLI: agi marketplace browse (labels found in the code)
- **Needs:** a signed-in account and a marketplace that the account has added; external service

## S54.07 Repository-backed marketplace.

- **Expected:** A user can add a git repository as a plugin marketplace and install plugins listed in it.
- **Code:** done. Evidence present: apps/cli/src/cloud/marketplaces.rs:131; apps/cli/src/cloud/marketplaces.rs:136; apps/cli/src/lib.rs:7369
- **Where to find it:** CLI: agi marketplace add <github url>, then agi marketplace sources, agi marketplace browse, agi marketplace get <plugin>@<marketplace>. Hint text is on the Marketplaces tab of /plugins (labels found in the code)
- **Needs:** a public GitHub repository with a marketplace manifest, and a signed-in account

## S54.08 Search and filters.

- **Expected:** A user can search the plugin catalogue and filter the results.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** CLI: agi marketplace search <query>. Narrow by one marketplace with agi marketplace browse <marketplace> (labels found in the code)
- **Needs:** a signed-in account with marketplaces added; external service

## S54.12 Publisher detail.

- **Expected:** A user can see details about a plugin's publisher.
- **Code:** done. Evidence present: apps/cli/src/features/plugins/plugins.rs:380; apps/cli/src/lib.rs:6783
- **Where to find it:** CLI: agi plugin list, then agi plugin info <name> (labels found in the code)
- **Needs:** an installed plugin

## S54.14 Included Skills.

- **Expected:** A plugin shows the skills it includes, and they become usable when installed.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6199; apps/cli/src/skills.rs:249
- **Where to find it:** CLI: agi plugin info <name> (row Skills). Then type /skills in the chat (labels found in the code)
- **Needs:** a plugin that includes skills; a plugin folder or git URL to install

## S54.15 Included connectors.

- **Expected:** A plugin shows the connectors it includes, and they work when installed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/lib.rs:4920 (quoted code not found in the file now)
- **Where to find it:** CLI: agi plugin info <name> (rows MCP and Connects) (labels found in the code)
- **Needs:** a plugin that bundles a remote or local connection; an outside account for remote sign-in

## S54.16 Included agents.

- **Expected:** A plugin shows the agents it includes, and they are usable when installed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/agents.rs:296
- **Where to find it:** CLI: agi plugin info <name> (row Agents). Then type /agents in the chat (labels found in the code)
- **Needs:** a plugin that includes agents

## S54.17 Included commands.

- **Expected:** A plugin shows the commands it includes, and they are usable when installed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/command_registry.rs:113
- **Where to find it:** CLI: agi plugin info <name> (row Commands). Then use a command from the plugin in the chat (labels found in the code)
- **Needs:** a plugin that includes commands

## S54.18 Included hooks.

- **Expected:** A plugin shows the hooks it includes, and they run when installed.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/features/hooks/hooks.rs:1045
- **Where to find it:** CLI: agi plugin info <name> (row Hooks). Then type /hooks in the chat (labels found in the code)
- **Needs:** a plugin that declares hooks, installed from a path or git URL (not inside a project folder)

## S54.21 Install.

- **Expected:** A user can install a plugin.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:2017; apps/cli/src/lib.rs:3655 (quoted code not found in the file now); apps/cli/src/lib.rs:7642
- **Where to find it:** CLI: agi plugin install <path or git url>. Marketplace plugins: agi marketplace get <plugin>@<marketplace> (labels found in the code)
- **Needs:** a plugin folder or a git URL

## S54.23 Authenticate bundled connections.

- **Expected:** A user can authenticate the connections a plugin bundles.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:6362; apps/cli/src/mcp/mod.rs:1183
- **Where to find it:** CLI: agi plugin login <name> (labels found in the code)
- **Needs:** an installed, enabled plugin with a remote connection; an outside account to sign in to

## S54.24 Enable/disable.

- **Expected:** A user can turn an installed plugin off and on without uninstalling it.
- **Code:** done. Evidence moved: apps/cli/src/installs.rs:464; apps/cli/src/installs.rs:570; apps/cli/src/lib.rs:7029; apps/cli/src/tui/tui_app.rs:4401 (quoted code not found in the file now)
- **Where to find it:** CLI: agi plugin disable <name> and agi plugin enable <name>. Chat: /plugins disable <name> and /plugins enable <name> (labels found in the code)
- **Needs:** an installed plugin

## S54.25 Update.

- **Expected:** A user can update an installed plugin to a newer version.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2340; apps/cli/src/lib.rs:7654
- **Where to find it:** CLI: agi plugin update <name> (plugins installed from git). All marketplace plugins: agi marketplace update (labels found in the code)
- **Needs:** a plugin installed from a git URL and a newer commit in that repository

## S54.26 Pin version.

- **Expected:** A user can pin a plugin to a specific version.
- **Code:** done. Evidence present: apps/cli/src/installs.rs:90; apps/cli/src/marketplace.rs:672
- **Where to find it:** CLI: agi plugin install <git url> --ref <TAG_OR_BRANCH>, then agi plugin update <name> (path not confirmed in the code; trust the screen)
- **Needs:** a git plugin repository with a tag and a newer commit

## S54.29 Uninstall.

- **Expected:** A user can uninstall a plugin.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2340; apps/cli/src/lib.rs:7646
- **Where to find it:** CLI: agi plugin remove <name>. Marketplace plugins: agi marketplace uninstall <name>. Chat: /plugins remove <name> (labels found in the code)
- **Needs:** an installed plugin you can afford to remove

## S54.33 Compatibility warning.

- **Expected:** The product warns when a plugin is not compatible with this surface or version.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3762 (quoted code not found in the file now); apps/cli/src/features/plugins/plugins.rs:827
- **Where to find it:** Chat: /plugins, then the Errors tab (or type /plugins Errors) (labels found in the code)
- **Needs:** a plugin with a version range this CLI does not meet
