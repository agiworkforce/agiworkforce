---
title: Environments
description: What a cloud Code environment contains, the three levels of network access, and how to use your own key for a coding agent.
updated: 2026-12-26
---

Every [cloud session](/docs/code/cloud-sessions) runs in its own isolated environment. You choose two things when you start one: what is installed in it, and how much of the internet it can reach.

## What is installed

The default environment has no extra agent and comes with Python 3, Node.js, git, curl, build tools and the GitHub CLI.

You can choose others with **Edit environment**, under the word **Cloud** below the message box:

- **Other agents** come with a coding agent's own command-line tool already installed.
- **AGI, with other tools** lists plain images that you and the agent drive with commands.

Each choice shows its processors and memory. A coding agent whose provider has no key set up for your account shows "needs your own API key". Paste your key for that session in **Your API key for this agent**. It is kept in that session's environment and not saved to your account.

## Network access

| Level           | What commands can reach                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------- |
| No internet     | Nothing on the internet except {{NAME.company}}, which the environment may call.                    |
| Code sites only | Code hosts and package registries only, such as GitHub, npm and PyPI. Needed to clone a repository. |
| Full internet   | Any host. You must confirm that you understand this before the session starts.                      |

Choosing a repository raises the level to at least Code sites only, because cloning needs it.

**More websites AGI may open** adds up to 10 more websites on top of the level you chose, such as `api.example.com`. Write each address in full: a wildcard is refused.

With Full internet, commands can also reach {{NAME.company}}'s public website, and the environment receives no {{NAME.company}} credentials.

## What the agent may not do

Whatever the network level, some actions are refused inside an agent turn and cannot be approved: raising privileges, ad-hoc downloads with tools such as `curl` and `wget`, `git push`, destructive resets, and opening a credential file by name. [Approvals](/docs/code/approvals) lists the rules.

## Lifetime

An environment lasts until you close the session. Closing it destroys the environment and every file in it, so commit and push or open a pull request first. How many sessions you can keep open at once depends on your plan.
