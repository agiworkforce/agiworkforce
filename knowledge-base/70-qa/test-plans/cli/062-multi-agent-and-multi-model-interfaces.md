---
id: "PLAN-cli-062"
type: "test-plan"
title: "CLI · 62. Multi-agent and multi-model interfaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "62"
---
# CLI · 62. Multi-agent and multi-model interfaces

13 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S62.01 Parent task.

- **Expected:** A parent task visibly owns child agents it spawned, and the user can see that relationship.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** agi, then type /tasks (labels found in the code)
- **Needs:** a session where subagents can start (a model run that can call the task tool)

## S62.02 Child-agent list.

- **Expected:** The user sees a list of the child agents working under a task.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** agi, then type /tasks (labels found in the code)
- **Needs:** a session with at least one subagent

## S62.03 Role labels.

- **Expected:** Each child agent is labelled with its role.
- **Code:** done. Evidence present: apps/cli/src/subagent.rs:885
- **Where to find it:** agi, then type /tasks (labels found in the code)
- **Needs:** a session with at least one subagent

## S62.04 Model labels.

- **Expected:** Each participating agent or model is labelled with the model it runs on.
- **Code:** done. Evidence present: apps/cli/src/subagent.rs:136
- **Where to find it:** agi, then type /tasks show <id> (labels found in the code)
- **Needs:** a finished subagent

## S62.05 Per-agent status.

- **Expected:** The view shows the live status of each participating agent or model.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** agi, then type /tasks (labels found in the code)
- **Needs:** a session where two or more subagents run at the same time

## S62.07 Per-agent result.

- **Expected:** Each participating agent's result is shown separately.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7456; apps/cli/src/repl/registry.rs:484
- **Where to find it:** agi, then type /tasks show <id> (labels found in the code)
- **Needs:** two or more finished subagents

## S62.08 Per-agent usage.

- **Expected:** The user sees usage or cost per participating agent or model.
- **Code:** done. Evidence present: apps/cli/src/subagent.rs:136
- **Where to find it:** agi, then type /tasks show <id> (labels found in the code)
- **Needs:** two or more finished subagents

## S62.09 Concurrent task view.

- **Expected:** The user can watch several running tasks or agents at once in one view.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** not found in the code. Searched apps/cli/src for a live multi-task panel. Found only the /tasks text list (a snapshot) and the working-line count "working at once" in tui_app.rs. No single live overview of several running tasks was found.
- **Needs:** two or more subagents running at the same time

## S62.11 Inline unblock response.

- **Expected:** The user can unblock a waiting task or agent inline without leaving the overview.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/approval_overlay.rs:548; apps/cli/src/tui/tui_app.rs:8270
- **Where to find it:** Any request that needs approval > "Tool Approval" box (labels found in the code)
- **Needs:** a subagent that asks for a permission

## S62.12 Full-transcript drill-down.

- **Expected:** From an overview the user can drill into the full transcript of a task.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6002; apps/cli/src/tui/tui_app.rs:4304
- **Where to find it:** agi, then type /tasks transcript <id> (labels found in the code)
- **Needs:** a finished subagent that kept a transcript

## S62.16 Background fork.

- **Expected:** The user can fork a side task that runs in the background without disturbing the main one.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7304
- **Where to find it:** agi, then type /btw <question> (labels found in the code)
- **Needs:** a request that takes a while to answer

## S62.17 Interactive branch.

- **Expected:** The user can branch the conversation from a point and continue interactively in the branch.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6014; apps/cli/src/repl/registry.rs:1353
- **Where to find it:** agi, then type /fork (also /branch) (labels found in the code)
- **Needs:** a conversation with messages and session saving on (not --no-session-persistence)

## S62.18 Advisor consultation.

- **Expected:** The user or agent can consult an advisor model on a side question and see its answer.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6671; apps/cli/src/tui/tui_app.rs:7831
- **Where to find it:** agi, then type /advisor <question> (labels found in the code)
- **Needs:** an advisor model available in the catalog
