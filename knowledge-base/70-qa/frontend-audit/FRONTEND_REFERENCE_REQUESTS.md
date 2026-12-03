---
title: Frontend reference requests
status: Current
owner: Repository maintainers
updated: 2026-11-26
---

# Frontend reference requests

Screenshots of ChatGPT and Claude that would settle a specific design decision in [FRONTEND_AUDIT_AND_FIXES.md](FRONTEND_AUDIT_AND_FIXES.md). Only decisions that cannot be made from established practice are listed. Avoid capturing private conversations or account details; a new, empty chat is enough for every request below.

Statuses: Requested, Received, Reviewed, Resolved.

## Received

| ID | Product, platform | What | Used for | Status |
|---|---|---|---|---|
| REF-000 | Claude, macOS desktop, dark | Session panel (Progress, Outputs, Claude in Chrome, Computer use, Used in this session), composer and footer, four screenshots sent 26 Nov | R3-11 panel styling | Reviewed and applied to the Revision 3 design |

## Requested

### REF-001 ChatGPT file-generation activity (High)

- **Platform:** Web, light mode.
- **Component:** the activity line while a file is made, and the finished file.
- **Purpose and current issue:** decides placement, type and motion for FA-014 (activity under the user message) and how the finished file is shown.
- **Prerequisites:** any plan with file creation (code tools on).
- **Start:** chatgpt.com, New chat.
- **Steps:** paste the prompt below; press Send; capture while the activity shows (repeat if it is too quick); capture again right after the file appears. Keep the user message, the activity or file, and the composer in each capture.
- **Exact prompt:** `Create a downloadable CSV file named fruit-prices.csv containing five fruits, their prices in dollars, and their quantities. Return the actual downloadable file, not just the CSV contents.`
- **Scope:** full window. **States:** running, finished.

### REF-002 Claude model selector (High)

- **Platform:** Web, light mode.
- **Component:** model selector, closed and open, plus any "More models" or effort control.
- **Purpose and current issue:** FA-015; how models, the selected state and effort fit in a small menu.
- **Start:** claude.ai, New chat.
- **Steps:** click the model name in the composer; capture with the composer visible; if there is a "More models" entry, open it and capture; if there is an effort or thinking control, open it and capture.
- **Scope:** composer and menu. **States:** closed, open, submenu.

### REF-003 ChatGPT rich content (High)

- **Platform:** Web, and the phone app if available.
- **Component:** headings, lists, quote, table, code, maths in one answer.
- **Purpose:** audit area M; spacing, overflow and controls for tables and code.
- **Start:** chatgpt.com, New chat.
- **Exact prompt:** `Create a structured response containing a heading, two paragraphs, a numbered list, a nested bullet list, a blockquote, a five-column table, a Python code block, an inline mathematical equation, and a displayed mathematical equation.`
- **Steps:** Send; capture the finished answer from top to bottom (two or three captures); on the phone, scroll the table sideways and capture; capture any copy or download control on the code block.
- **States:** finished.

### REF-004 Claude rich content (High)

Same as REF-003 on claude.ai with the same prompt, so the two can be compared.

### REF-005 ChatGPT permission request for a connected action (Medium)

- **Platform:** Web.
- **Component:** the request shown before an agent sends an email.
- **Purpose:** R3-10 copy and buttons.
- **Prerequisites:** Plus or above, Agent mode, Gmail connected.
- **Start:** chatgpt.com, New chat, choose Agent mode from the tools menu.
- **Exact prompt:** `Draft an email to yourself with the subject "Test" and the body "Hello", and ask me before sending it.`
- **Steps:** Send; capture the moment it asks for approval. Do not approve.
- **Note:** a prompt does not guarantee the product shows a confirmation; record what actually happened.

### REF-006 Claude artifact at a narrow window (Medium)

- **Platform:** Web.
- **Component:** artifact header and toolbar at about 800 px window width.
- **Purpose:** FA-017.
- **Start:** claude.ai, New chat.
- **Exact prompt:** `Write a one-page document titled "Price comparison for November, week 47" with a short summary paragraph.`
- **Steps:** Send; when the document opens beside the chat, narrow the browser window to about 800 px wide; capture the document header and its toolbar; open the version or more menu if shown and capture.

### REF-007 ChatGPT and Claude phone composer and model sheet (Medium)

- **Platform:** iOS or Android apps.
- **Component:** composer with the keyboard open, and the model sheet.
- **Purpose:** audit area R for the mobile app.
- **Steps:** open a new chat; tap the text field (keyboard open) and capture; tap the model name and capture the sheet.

### REF-008 ChatGPT long-running reply with Stop and a typed follow-up (Medium)

- **Platform:** Web.
- **Component:** the composer while a reply streams and the user types.
- **Purpose:** R3-2 (Send update) and FA-001.
- **Exact prompt:** `Write a 1500-word essay on the history of the bicycle.`
- **Steps:** Send; while it streams, type `make it shorter` without pressing Enter; capture the composer and the send or stop control; hover the control and capture any tooltip.
