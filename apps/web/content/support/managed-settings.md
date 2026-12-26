---
id: managed-settings
title: Managed settings for the CLI
path: /cli
category: administration
tags: managed settings, managed-settings.json, administrator, it admin, mdm, device management, policy, block commands, permission mode, privacy mode, enforce sandbox, hooks, signed plugins
platforms: cli, vscode, macos, windows, linux
updated: 2026-12-26
description: How an administrator installs one settings file that the CLI obeys on every managed computer.
scope: public
---

## What it is for

The CLI is {{STATUS.cli}}, and this page applies to an installed CLI.

If you manage the computers in an organization, you can install one settings
file on each of them. The CLI reads it whenever it runs, and it wins over a
person's own settings and a repository's settings. Use it to block commands, hold
the permission mode, keep the sandbox on or require signed plugins.

You install the file with the tool you already use to manage computers. It works
without an AGI account. Workspace settings in the web app are separate; see
[Workspace policy](https://agiworkforce.com/help/workspace-policy).

## Where the file goes

The file is JSON and is always named `managed-settings.json`.

| System  | Path                                                              |
| ------- | ----------------------------------------------------------------- |
| macOS   | `/Library/Application Support/AGIWorkforce/managed-settings.json` |
| Windows | `%ProgramData%\AGIWorkforce\managed-settings.json`                |
| Linux   | `/etc/agiworkforce/managed-settings.json`                         |

Let only administrators write to that folder, because the CLI trusts the file it
finds there.

## An example

This file blocks `curl`, holds the permission mode at `default`, ignores
settings that a repository brings, keeps the sandbox on and requires signed
plugins.

```json
{
  "policy": {
    "rules": [
      {
        "tool": "run_command",
        "pattern": "\\bcurl\\b",
        "decision": "deny",
        "priority": 900,
        "reason": "Use the internal download tool.",
        "locked": true
      }
    ]
  },
  "config": {
    "permissionMode": "default",
    "allowProjectConfig": false
  },
  "sandbox": { "forced": true },
  "plugins": { "requireSigned": true, "allowUnsignedOverride": false }
}
```

Every section is optional.

## Rules for tools

`policy.rules` decides what a tool call may do.

| Key        | What it holds                                                                        |
| ---------- | ------------------------------------------------------------------------------------ |
| `tool`     | The tool, such as `run_command`, `write_file` or `edit_file`, or `*` for every tool. |
| `pattern`  | Optional regular expression, matched against the command or the file path.           |
| `decision` | `allow`, `ask` or `deny`.                                                            |
| `priority` | 0 to 999. Between rules with the same decision, the higher one supplies the reason.  |
| `reason`   | Optional text shown to the person when a call is refused.                            |
| `locked`   | `true` makes the rule final.                                                         |

On Windows the CLI can also run commands with the `powershell` tool, so write
the same rule for both `run_command` and `powershell`. For a tool from an MCP
server, write `mcp__server__tool`, or `mcp__server` for all of its tools.

When several of your rules match one call, `deny` wins over `ask`, and `ask`
wins over `allow`. A person's own rules and a repository's rules can make your
decision stricter and never looser. A locked rule cannot be changed in either
direction.

An `allow` pattern must match the whole command. A `deny` or `ask` pattern
matches anywhere in it, so `rm` also matches `format`; write `\brm\b` for the
command alone.

A command can be written in many ways, so a `deny` pattern is a guard rail and
not a wall. Keep the sandbox on as well.

## Modes and trust

- `config.permissionMode` is `default`, `plan`, `auto` or `dontAsk`. It is a
  ceiling: a person can pick a stricter mode and not a looser one. While it is
  set, the flags that skip every approval have no effect.
- `config.privacyMode` is `local`, `byok` or `managed`: a local model, your own
  key or Cloud. New sessions start in it, and the CLI refuses a message on a
  route that does not match. It does not remove the commands that continue a
  Local session with your key or in Cloud after a review, so do not rely on it
  alone to keep work on the computer.
- `config.allowProjectConfig` set to `false` makes the CLI ignore the
  `.agiworkforce/config.toml` that comes with a repository.
- `trust.allowGrant` set to `false` stops anyone from trusting a new folder on
  this computer.

## Sandbox and plugins

- `sandbox.forced` set to `true` means nobody can turn the command sandbox off.
  Windows has no sandbox to keep on.
- `sandbox.scrubEnvironment` keeps the computer's environment variables away
  from the commands the agent runs, except for a short list of basic ones such
  as `PATH`.
- `sandbox.sandboxUserHooks` and `sandbox.sandboxMcpServers` make people's own
  hooks and local MCP servers run in the sandbox too.
- `plugins.requireSigned` refuses a plugin without a valid signature. Add
  `"allowUnsignedOverride": false`, or a person can still pass a flag to
  install it anyway.

## Hooks

`hooks.hooks` holds hooks that run on every managed computer, by event name, in
the same form as `hooks.json`. Three more keys limit other hooks:

- `managedHooksOnly` set to `true` runs your hooks and no others.
- `allowPluginHooks` set to `false` turns off hooks that plugins bring.
- `allowedCommands` is a list of patterns, where `*` stands for any text. A
  person's own hook runs only when its command matches one. The same goes for a
  hook from a plugin. A hook with arguments must list them in `args`, or it is
  refused.

## If the file has a mistake

A broken file never turns your rules off. If it is not valid JSON, or has a
section the CLI does not know, the CLI stops with "Managed policy is invalid"
and the reason. A rule with a wrong `decision`, `priority` or `pattern` makes
tool calls fail until you fix it. If the mistake is inside `hooks`, `sandbox` or
`plugins`, the CLI takes the strict side until you fix it, often for all three
at once: no hooks run, every sandbox control is on and plugins must be signed.

Try the file on one computer before you send it to the rest.

## Check it on a computer

- `agi approvals mode` prints the permission mode your policy holds.
- `agi --config` prints the settings in effect, including the privacy mode.
- `/sandbox unrestricted` in a session answers that your organization requires
  the sandbox.
- Run a command that a rule denies. The refusal names your organization's
  managed policy.

## If you cannot write to that folder

The CLI looks in two more places when the file above is missing or has no
`policy`, `config` or `trust` section: the file named by the
`AGIWORKFORCE_MANAGED_POLICY` environment variable, then `managed-policy.toml`
in the CLI's settings folder. They cover those three sections and nothing else.
A file whose name ends in `.json` is read as JSON, and any other as TOML with
the same keys. A person can change both, so use them for testing and not for
enforcement.

## What it does not cover

The file applies to the CLI and to the work the VS Code extension hands to it. It
has no effect on the web app, the Chrome extension or the phone apps.
