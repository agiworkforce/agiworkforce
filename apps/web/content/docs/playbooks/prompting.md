---
title: Prompting guide
description: Practical ways to get better answers from any model, and the features that save you from repeating yourself.
updated: 2026-12-01
---

Good prompts work the same way across models. This guide covers what helps with every model, then the features that let you set context once instead of in every message.

## Say what you want, and why

A model cannot see your situation. Tell it the goal, who the answer is for, and what a good result looks like.

| Less helpful    | More helpful                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Summarise this. | Summarise this contract for a manager who has two minutes. List the three obligations with dates, then anything unusual.     |
| Fix the bug.    | The test in `orders.test.ts` times out since yesterday's change to the retry logic. Find the cause before changing anything. |

Explaining why you want something helps the model make good choices you did not spell out.

## Give it the material

Attach the document, paste the error, or add the file to a project. Answers grounded in your material are more accurate than answers from what the model happens to know. When the source is long, say which part matters.

When accuracy matters, ask the model to quote the passage it used. With web search on, answers come with sources you can check.

## Show the shape of the answer

If you need a format, show it: a table with named columns, a numbered list, a JSON object with these fields, a reply under 100 words. One short example of the output you want works better than a long description of it.

## Break big jobs into steps

For work with several parts, ask for a plan first, check it, then ask for each part. In [Code](/docs/code/cloud-sessions), **Plan** mode does this for code changes: the agent proposes, you check, then it edits.

## Let it think when the task is hard

Reasoning models do better on maths, logic, planning and tricky code when they can think first. Where the model offers it, turn the effort control under the composer up for hard questions and down for quick ones. Thinking costs time and usage, so match it to the task.

## Iterate instead of starting over

If an answer is close, say what to change: "shorter", "more formal", "you missed the second requirement". Editing your last message and sending it again is often faster than adding a correction.

## Set context once

You do not need to repeat yourself in every chat:

- **Custom instructions** in Settings apply to every chat: your role, how you like answers, words to avoid.
- **Project instructions** apply to every chat in a project. Use them for a client, a codebase or a writing style.
- **Memory** keeps short facts across chats, and you control what it may keep.
- **Project files** give every chat in a project the same reference material.

[Projects, memory and files](/docs/workspace/projects-memory-files) explains how these combine.

## Choose the model on purpose

Auto picks a capable model for each message, which is the right choice most of the time. Pick a model by name when you need the same behaviour across many requests, such as a fixed format in an automation, or a specific ability like vision. [Models and Auto](/docs/models/auto-routing) explains both.

## What not to put in a prompt

Do not paste passwords, API keys or other secrets. Memory is designed to refuse them, but on Cloud a prompt is still sent to the model provider. For private work that must stay on your machine, use a Local model. See [Local, your own key and Cloud](/docs/data/where-work-runs).
