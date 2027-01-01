---
title: Approvals
description: The three approval settings that web, desktop and mobile share, how they apply to Code sessions, and the actions that always ask or are always refused.
updated: 2026-12-26
---

An agent that can run commands, edit files or use your connected accounts needs limits. Approvals are those limits: you choose how much an agent may do on its own, and it asks you before anything else.

## The three settings

Web, desktop and mobile share these settings. The Chrome extension has two of its own, **Auto** and **Ask first**: see [Approvals in the browser](/docs/get-started/chrome#approvals-in-the-browser). The CLI has its own permission modes.

| Setting                              | What runs without asking                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ask before every action              | Nothing. Every action waits for you, reads included.                                                                                                  |
| Run read-only actions without asking | Reads, searches, page fetches and sandbox code. Writes, sends, purchases, credential changes, actions on your machine and unknown tools still ask.    |
| Run actions without asking           | Reads, searches, sandbox code and changes inside AGI. Sends, changes in connected apps, unknown tools, purchases and unrecoverable deletes still ask. |

Your workspace's blocks and your own **Ask** or **Deny** choices for a tool always win over the setting. A workspace administrator can also forbid the third setting for everyone; members who chose it then fall back to asking before every action.

## In a Code session

The same three settings decide what the agent may do in a [cloud session](/docs/code/cloud-sessions):

- **Ask before every action:** every command, file read and file edit waits for you.
- **Run read-only actions without asking:** reads and read-only commands such as `ls`, `cat`, `grep`, `git status` and `git diff` run; file edits and commands that change the workspace wait.
- **Run actions without asking:** file edits and most commands run; commands that delete or move files or change git state, such as `rm`, `mv`, `git commit` and `git checkout`, still wait.

Installing dependencies with a package manager always asks unless you chose the third setting, because it downloads and runs third-party code. A command the agent cannot recognize as read-only is treated as one that changes things.

**Plan** mode is stricter than all three: reads and read-only commands run, any other command waits, and the agent has no tools to edit files.

## Always refused

Some actions are refused in an agent turn whatever you choose, because approving them in a chat cannot be informed consent:

- raising privileges, such as `sudo`;
- ad-hoc network tools, such as `curl`, `wget` and `nc`;
- `git push`, `git reset --hard` and forced `git clean`;
- deleting from the filesystem root, formatting disks, or stopping processes;
- commands and file tools that name a credential file, such as `.env`, `.ssh` and `.aws`. An example file such as `.env.example` is allowed.

A search across the whole repository, or a program the agent runs, can still print what such a file holds, so keep real secrets out of the repository you open.

These rules bind the agent. Commands you type yourself in the session's terminal are not checked against them, but they still run inside the environment and its network level.

## Answering an approval

A paused turn shows **Approval required** with the exact command and the reason it needs you. **Approve and continue** runs it; **Deny** tells the agent it was refused, and the agent carries on without it. An approval that is not answered expires.

## Through the API

Agent runs started through the API pause the same way. See [Build agents with the API](/docs/playbooks/building-agents#approvals) for the event to watch for and the endpoint that answers it.
