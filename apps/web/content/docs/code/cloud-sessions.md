---
title: Code in the cloud
description: Hand a coding task to an agent that works in its own isolated cloud environment, then review its changes and open a pull request.
updated: 2026-12-26
---

Code gives coding tasks to an agent that works in an isolated environment in the cloud. Nothing runs on your computer, and your local files and credentials are not touched. You describe the task, watch the agent work, and decide what to keep.

Code is on paid plans, from the {{PLAN.code_minimum}} plan up. Open it at [Code](/code).

## Start a session

1. Open [Code](/code) and connect GitHub if you want to work in your repositories. Connecting has two steps: sign in with GitHub, then install the GitHub app on the repositories the environment may clone and push to. A public repository URL works without connecting.
2. Choose the repository and branch, or none for an empty environment.
3. Choose the environment: its network access and what is installed. See [Environments](/docs/code/environments).
4. Describe the task and send it.

The session is prepared in a few seconds, shown as **Provisioning**, then the agent starts. Each session works on its own branch, so your default branch is never changed directly.

## While the agent works

The agent reads files, runs commands and edits code, step by step, in the conversation. Each turn runs up to a set number of steps and then stops so you can check in. You can:

- **Stop** the task at any time.
- **Queue your next message.** It waits until the current turn ends.
- **Answer approvals.** Commands that change the workspace can pause for you. See [Approvals](/docs/code/approvals).
- **Run a command yourself** in the session's terminal.

Choose **Plan** before sending to have the agent read the code and propose changes without making any. Type `/review` or `/security-review` to ask for a review of the work on the branch.

## Review and ship

The **Changes** panel shows every changed file and its diff against the branch the session started from.

- Choose which files to include, write a message, and choose **Commit and push**. Files you leave out stay in the workspace.
- Discard the changes to a file you do not want. This cannot be undone.
- Choose **Create pull request** to open one from the session's branch. The session then shows its checks and review state.

The agent itself never pushes. Pushing is always your action.

A session you leave keeps its files for 24 hours after you last used it. After that the environment and everything not pushed are deleted, and the transcript stays readable. Push what you want to keep, or download it from a session without a repository.

## Share, close and delete

- **Share** a session with your workspace or by link with anyone signed in. A shared session can contain private code, so check it first.
- **Close** destroys the environment and its files. Uncommitted work is lost and the session cannot be reopened, but the transcript stays readable.
- **Archive** keeps a session in the list without letting it do more work, until you unarchive it.
- **Delete** removes the transcript, every command and every approval for good. A session must be closed or archived first.

## From other apps

In VS Code, open **Chats**, choose **Cloud** and pick a session. A list opens with its transcript, any waiting approvals and **Continue here**, which puts the session's conversation in the message box for you to send, in place of what is typed there. Choose **New chat** first to keep it apart from the open chat.

For a session with a repository and a branch, **Continue in VS Code** in the web app puts a draft about the task in the message box instead. Both offer to bring the branch in, so commit and push first.

To work on code on your own machine instead, use the [CLI](/docs/get-started/cli) or [VS Code](/docs/get-started/vscode).
