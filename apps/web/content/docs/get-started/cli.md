---
title: Get started with the CLI
description: Install the agi command, sign in or bring a key or a local model, and run your first task in a repository.
updated: 2026-12-26
---

The CLI is {{STATUS.cli}}. The [CLI page](/cli) shows the install command and the signed release it installs. When no signed release is published, the page and the installer say so, and nothing is installed.

## What it is

`agi` is a coding agent for the terminal. It reads and changes the repository you run it in, runs commands, reviews diffs, and keeps sessions you can resume. It also runs the local agent that Desktop and the VS Code extension use. `agiworkforce` is a second name for the same command.

It supports all three routes for a model, and so does the VS Code extension, which runs the CLI:

| Route        | How you set it up                                        | Plan needed                  |
| ------------ | -------------------------------------------------------- | ---------------------------- |
| Local        | Run Ollama or LM Studio and pick one of its models       | None                         |
| Your own key | `agi login <provider>` and paste the provider's key      | None                         |
| Cloud        | `agi login` and sign in with your account in the browser | {{PLANS.developer_surfaces}} |

## Install

The installer downloads the build for your system, checks it against a signed list of checksums, and installs `agi` to `~/.agi/bin`. It refuses anything it cannot verify. Builds cover macOS, Windows and Linux. On Windows, run the installer in Git Bash or WSL. [Install and set up the CLI](/help/install-the-cli) has the details, including which Linux systems are supported.

## First run

```bash
agi login                 # sign in to your account with a code in the browser
agi login anthropic       # or save your own provider key instead
agi auth-status           # every configured provider and how it signs in
agi exec "what does this repository do?"
agi                       # the full-screen terminal app
```

For a local model, start your runtime, then run `agi models scan` to see the models it reports, and start `agi --provider <runtime> --model <model>` with one of them.

## Everyday commands

| Command             | What it does                                          |
| ------------------- | ----------------------------------------------------- |
| `agi exec "<task>"` | Runs one task and exits. Use it in scripts and CI.    |
| `agi resume`        | Continues a previous session.                         |
| `agi fork <id>`     | Starts a new session from an earlier one.             |
| `agi review`        | Reviews your changes.                                 |
| `agi apply`         | Applies the latest diff as a git patch.               |
| `agi sandbox`       | Runs a command inside the operating system's sandbox. |
| `agi doctor`        | Checks your setup and says what is missing.           |
| `agi update`        | Compares your build with the newest release.          |

## Keeping routes apart

A session stays on the route it started on. The CLI refuses a request when the session's route and the model's provider do not match. Moving a Local session to your own key is a separate step that shows you exactly what will be sent and asks first. [Local, your own key and Cloud](/docs/data/where-work-runs) explains why.

## Sandboxing

On macOS, `agi sandbox` uses Seatbelt. On Linux it uses bubblewrap, which you install yourself; without it the command refuses to run. Windows has no sandbox, so there the agent refuses to run commands unless you start it with `--no-sandbox`, which gives them your full user rights. On Windows, use the CLI inside WSL. If you do use `--no-sandbox`, approve each command.

## If your organization manages the CLI

An administrator can install a managed settings file on your computer. It can fix the permission mode and the privacy mode, block commands and keep the sandbox on, and it wins over your own settings. [Managed settings for the CLI](/help/managed-settings) lists what it can set.
