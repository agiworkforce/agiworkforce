---
title: Projects, memory and files
description: How projects, memory and files feed context into a reply, how they relate to each other, and where each one is stored.
updated: 2026-12-26
---

A model only knows what is in the request it receives. Projects, memory and files are the three ways {{NAME.company}} adds the right context to that request for you, so you do not have to paste it every time.

|         | What it holds                                                  | Scope                          | Who adds it           |
| ------- | -------------------------------------------------------------- | ------------------------------ | --------------------- |
| Project | Instructions and knowledge files for one body of work          | The chats inside the project   | You                   |
| Memory  | Short facts about you and your preferences                     | Your account, or one project   | The assistant, or you |
| Files   | Documents, images and data you attach or the assistant creates | One message, then your Library | You, or the assistant |

## How a reply is put together

When you send a message, the request can include, in addition to the conversation:

1. Your custom instructions and response style, unless you turned them off for a project.
2. The project's instructions, if the chat is in a project.
3. The passages from project files that best match your message.
4. Remembered facts that are allowed in this chat.
5. Excerpts from your past chats, if **Search past chats** is on.
6. The files attached to the message.

Context windows have limits, so not everything is included every time. The most relevant passages are chosen, and some material can be left out.

## Projects

A project groups chats around shared context. Its settings hold a description, **Instructions** that apply to every chat in it, and **Files** whose passages can be used in replies. Project files show whether they are indexed for search, matched by keyword only, or not indexed.

A project also sets a memory scope. With "Use memories from outside this project" off, only the project's own remembered facts, chats and files are used, which keeps work for different clients or topics apart. A project's files are never searched from another project. A file attached in its chats is not either, unless you also attach it in a chat outside any project. [Projects](/help/projects) covers creating, sharing, duplicating and deleting them.

## Memory

Memory keeps short facts across chats, such as your role or how you like answers formatted. In Settings, Personalization, you can turn it off, turn off **Search past chats** separately, and decide whether sensitive topics may be remembered. It is off for sensitive topics by default.

Memory is designed not to keep secrets and identifiers, such as passwords, keys, card numbers and government ID numbers, even when asked. You can clear what is remembered from Settings, Personalization. [Memory](/help/memory) has every switch.

Through the API, a request made with an API key reads no memory unless it sets `memory_enabled: true`, and it never saves new memories.

## Files

Attach files with the **+** button, by dragging them in or by pasting. Chats can read images, PDFs, text and Markdown, CSV, JSON, notebooks, web files, source code, and Word, Excel and PowerPoint documents.

If a file cannot go with a message, the composer says why instead of sending the message without it. Files you attach in an ordinary chat, and files the assistant creates, are kept in your **Library**, where you can find, reuse or delete them. Files in a temporary chat are kept out of the Library. [Files and attachments](/help/files-and-attachments) lists every limit.

## Where it is stored

Projects, memory and files on Cloud are stored in your account and follow you between apps. The database is on a server {{NAME.company}} runs itself in the United States, and files are stored with Cloudflare. In the CLI, a Local session keeps its context on your machine. [Local, your own key and Cloud](/docs/data/where-work-runs) explains the difference.
