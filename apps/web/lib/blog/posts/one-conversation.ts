import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import type { BlogArticle } from '../articles';

export const ONE_CONVERSATION: BlogArticle = {
  slug: 'one-conversation-six-apps',
  category: 'engineering',
  status: 'draft',
  published: null,
  updated: '2027-01-01',
  title: 'One conversation, six apps',
  description: `How ${COMPANY_SITE_NAME} keeps a conversation the same on the web, desktop, phone, Chrome, VS Code and the command line: shared chat code and one sync protocol.`,
  summary:
    'Six apps read the same answers the same way and see the same history. Shared chat code decides what an answer means. One versioned sync protocol moves it between devices.',
  body: `${COMPANY_SITE_NAME} runs in six places: a web app, a desktop app, a phone app, a Chrome extension, a VS Code extension and a command line tool. Start a chat on your laptop and you expect to find it on your phone, with the same answer, rendered the same way.

Two pieces of engineering make that work. Shared chat code decides what an answer means, so every app reads it the same way. A single sync protocol moves conversations between devices without losing edits or bringing deleted chats back. This post covers both, and the places where we chose to keep things apart.

## Shared meaning, native rendering

The shared chat package holds the chat interface, stores and hooks, plus a set of pure modules with no interface at all. Its rule is simple. Nothing in it may assume one app's routing, billing or account model. If a component needs to know which app it is in, it takes that as an input.

How much of the package each app uses depends on what the app is built with.

- The web app builds its own page from the package's stores, hooks and components.
- The desktop app shows the hosted web app in its window, so its chat runs the same code as the web.
- The phone app draws native screens. It imports the pure modules: how an answer's special blocks are parsed, how citation markers are found, how tables and message sources are read.
- The Chrome and VS Code extensions import the text pieces they need, such as math, task lists, code highlighting and input handling for languages that compose characters.

The goal is that the meaning of an answer is decided once. How it looks can follow each platform.

Citation markers show why this matters. A model writes \`[3]\` to cite its third source. But \`[3]: https://...\` at the start of a line is a footnote definition, and \`built-ins [3]:\` in the middle of a sentence is a citation followed by a colon. The rule that tells these apart is a few lines of code. If each app wrote its own, they would disagree on edge cases, and the same answer would show a source link on the web and raw brackets on the phone. With one module, a fix lands everywhere at once.

The same goes for structured blocks in answers: checklists, forms, charts, timelines and the like. The parser lives in the shared package. The web renders those blocks with web components and the phone with native ones, but both start from the same parsed result.

## One sync protocol

Conversations live in one hosted store. The web app writes to it directly. The phone app and the command line tool push and pull through a single sync endpoint. The Chrome extension reads changes from the same endpoint.

### Every change gets a number

Each conversation, message and artifact row carries a server version. One database sequence hands out these numbers, and a trigger sets a new number whenever a row changes. The numbers only go up.

A client keeps a cursor: the highest version it has safely seen. To pull, it sends the cursor and gets back every row with a higher version, in order, plus a flag that says whether more pages remain.

The cursor is a 64-bit integer, and JavaScript numbers lose precision past 2^53. So clients carry it as a string, and the shared sync package compares two cursors as strings: first by length, then digit by digit. It is a small thing that would cause a silent bug if it were missed.

A subtler bug sat in how the cursor moves. Conversations, messages and artifacts are paged separately, so one table can fall behind another within a single pull. If a client moved its cursor to the highest version it saw in any row, it could jump past rows the slower table had not sent yet, and never ask for them again. So the server returns a safe cursor bounded by the slowest table, and clients move only to that. The function that picks the next cursor is small, pure and tested, so this choice cannot regress inside the larger sync code where it is hard to test.

### Writes are compare-and-set

To push a change, a client sends the row with the version it started from. A base of zero means a new row. Any other base means an edit, and the server applies it only if the stored row still has that version. If someone else changed the row first, the server applies nothing for that row and returns the current copy in a conflicts list.

The client then decides. If the user has edited the row again since sending it, the client keeps the local edit, adopts the server's version, and pushes again on the next pass. If not, it takes the server's copy.

Some fields belong to the device until they are pushed: a rename that has not been sent, the chosen model, the project, the pinned state. When a pull updates a conversation that still has unsent local edits, those fields keep their local values and everything else takes the remote ones. An earlier version kept the whole local record instead, so one unsent rename threw away every remote change to that chat. Clients that use the shared sync package get this behavior from one place, and golden fixtures pin it.

Pushes are safe to repeat. If a phone loses its connection after the server applied a change but before the reply arrives, the retry finds the same content already in place and counts it as applied.

### Deletes leave a tombstone

Deleting a chat does not remove its row at once. It sets a deletion time and a new version, and the next pull carries that tombstone. A message deleted through sync leaves one too, with its content emptied.

While that row is there, a device that still holds an old copy can push it, but the server adds nothing for an id it already has, so the chat you deleted does not come back. The shared sync package gives every synced object the same deletion field.

### Branches stay in order

Chats can branch when you edit a message or regenerate an answer. When a push adds new messages to a branched conversation, the server links them to the current branch tip under a lock, so two devices sending at once cannot leave messages pointing at the wrong parent. Edits and deletes keep the lineage they already have.

### Versions of the protocol

A client that sends changes declares which protocol version it speaks. The server knows its own version and the oldest one it still accepts. A client that is too old gets a clear message to update. Without that check, it would hit a parse error it could not explain to anyone.

### Sync belongs to one account

The phone records which account it is syncing for when a sync pass starts, and checks it again after every step. If you sign out, or a different account signs in, partway through, the pass stops. One account's data must never be written into another account's local store.

## What stays out of sync

Sharing everything everywhere would break promises made elsewhere, so some things are kept apart on purpose:

- **Local chats never sync.** A chat that ran on a model on your device stays there. The phone only runs its sync loop while it is in Cloud mode and signed in.
- **Chrome mirrors with care.** The extension keeps its own store and copies a conversation to your account only when every turn in it ran in Cloud. A single Local or key-based turn keeps that chat in the browser.
- **Temporary chats are excluded.** The sync queries filter them out on the server.
- **Local coding sessions stay put.** In the command line tool and the VS Code extension, a session on a local model or your own key stays on your machine. A Cloud session also appears in your chat history.

## What we learned

Put the meaning of an answer in shared code and let each platform draw it. Let the server hand out versions, and make every write say which version it started from. Keep deletions as data. And when a bug could only show up across devices, put the fix in shared code and pin it with a test.`,
};
