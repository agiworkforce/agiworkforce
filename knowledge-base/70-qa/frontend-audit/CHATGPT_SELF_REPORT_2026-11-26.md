---
id: "DOC-70-qa-frontend-audit-chatgpt-self-report-2026-11-26"
type: "qa"
title: "ChatGPT self-report, 2026-11-26"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# ChatGPT self-report, 2026-11-26

Status: Reference. Owner: Siddhartha.

ChatGPT ((model name), Extra High, the owner's account) was asked, with no web search: "tell
me what you can do now in this chat: every tool, skill, connector, file type, interactive
element, and mode you can use, and your limits." The full answer was saved by the owner.
This page sorts it into what any ChatGPT user gets and what comes from the owner's own
connections, because many lines exist only because he connected those apps.

## Baseline: what ChatGPT has without any connector

| Area | Capabilities |
| --- | --- |
| Web | Web search, open and read pages, follow links, find text on a page, image search, product search, local business search, restaurant availability, online PDF viewer |
| Compute | Python (hidden and user-visible), terminal in an isolated environment, file processing and conversion, remote file download |
| Images | Generate, edit, animated GIF, transparent backgrounds, variations, mockups, screenshot analysis, OCR |
| Memory | Saved memory, past-chat retrieval, file library across chats, saved reference images |
| Automations | One-time and recurring tasks, reminders, price/news/website monitoring, run now, edit, disable |
| Spaces and Pages | Persistent pages with templates, comments, sharing, history, scheduled workflows |
| Files out | docx, xlsx, pptx, pdf, md, csv, json, yaml, sql, sqlite, ipynb, code projects, images, gif, zip/tar |
| Native templates | 20 (dashboards, budgets, memos, decks, trackers, forecasts) |
| Inline components | Headings, lists, checklists, tables, math, code, badges, favicons, citations, memory references, entity links, follow-up actions |
| Layout | Cards, rows, columns, grids, carousels, image galleries, bento, popovers, side-by-side comparisons |
| Controls | Text and multiline input, dropdown, segmented control, radio, toggle, slider, date picker, form submit, copy, reset |
| Charts | Bar, line, pie/donut, scatter, histogram, area, flowchart, Gantt; more through code |
| Mini apps | Calculators, quizzes, flashcards, games, simulations, dashboards inside the chat |
| Widgets | Weather, currency, unit converter, calculator, local time, holidays, timer |
| Sports | Scores, schedules, standings, team and player profiles and stats, box scores, rankings, brackets |
| Discovery | Product cards, shopping comparisons, business listings, reservations, maps, routes, itinerary maps, jobs, news, images, video previews, financial charts, plugin connect cards |
| Writing blocks | Email, message, social post, document, general; multiple variants; inline revision |
| Modes | Instant, Medium/High/Extra High thinking, Pro, Chat, Work, Computer Use, Cloud Browser, connected browser, Research, Voice, Study, Temporary Chat, Projects, Custom GPTs, Codex, Dots |
| Account | Personality, accent colour, appearance, plugin permissions, parental controls, Trusted Contact |

## From the owner's connections and plugins

These appear because the owner connected or installed them; another user would not see
them.

- Connector operations: 936 across 22 groups. The large ones are Vercel (280), Neon
  (141), Apollo.io (116), Hunter (99), GitHub (89), Google Drive (48), Firecrawl (34),
  Gmail (21), Google Calendar (15) and Health (13); smaller ones include Tavily, Google
  Contacts, Context7, OpenAI Platform and LinkedIn.
- Skills: 141 in the catalog, most from plugins: Sales (18), Vercel (33), Firecrawl
  (19), Tavily (6), Neon (7), macOS development (11), web development (6), MCP apps (2),
  Google Workspace (5), plus ChatGPT's own artifact templates (20), Pages (4) and others
  (10).

## Limits it names

- Python has no internet access; no guaranteed GPU; no persistent background processes in
  ordinary chat.
- No control of the user's whole Mac; local Chrome clicks need Work mode.
- It cannot switch the user's model or mode, change billing, or bypass limits.
- Memory can be incomplete; facts need fresh retrieval to be current.
- Purchases, account changes, outgoing messages and deletions need confirmation.

## Our chat, same question

Our chat on localhost (prompt v6, test account) listed four tools (`skill`,
`ask_clarifying_questions`, `render_answer_ui`, a parallel-call wrapper) and three SEO
skills. It said no file-type or connector inventory was available. Most of the baseline
table above already exists in our product (`CAPABILITY_MATRIX.md`); the model is not told
about it. Fix plan: `CHAT_SYSTEM_PROMPT_PLAN.md`, gap G1.
