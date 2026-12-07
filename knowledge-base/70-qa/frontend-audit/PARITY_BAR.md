---
id: "DOC-70-qa-frontend-audit-parity-bar"
type: "qa"
title: "Chat parity bar: Claude and ChatGPT"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Chat parity bar: Claude and ChatGPT

Status: Current
Owner: QA
Last updated: 2026-11-26

The bar is everything either assistant does in a chat turn. ChatGPT's half is its own
answer to "list every capability you have in this chat" ((model name), Extra High, asked on
the owner's account on 2026-11-26; 44 sections). Claude's half is
`CLAUDE_CAPABILITIES.md`, written by Claude from the tools it has. Account-specific
connectors ChatGPT listed (Gmail, Calendar, Drive, GitHub, Apollo, Hunter, Firecrawl,
Tavily, Context7, LinkedIn, Health, Finances) count as one row: connectors.

Status: **Has** works in the running app; **Code** exists, not yet seen working;
**Partial** some of it; **Gap** missing; **Provider** needs a paid data provider the
owner chooses.

| Area | Capability | ChatGPT | Claude | AGI Workforce | Status |
|---|---|---|---|---|---|
| Research | Web search with citations, fast and in depth | Yes | Yes | `web_search`, `url_fetch` | Has |
| Research | Deep research mode | Yes | Yes | Research mode | Code |
| Research | Image search in answers | Yes | Yes | None | Provider |
| Research | Video search and previews | Yes | No | None | Provider |
| Research | Domain and date filtered search | Yes | Partial | Search filters | Code |
| Cards | Weather: current, daily, multi-day | Yes | Yes | `get_weather` | Has |
| Cards | Hourly weather | Yes | No | Next 24 hours chart (FA-053) | Has |
| Cards | Stock, ETF, index chart with stats | Yes | No | `get_stock_quote` | Has (sample data); live needs key |
| Cards | Crypto chart | Yes | No | `get_stock_quote` once keyed | Provider |
| Cards | Currency converter with live rates | Yes | No | `convert_currency` (FA-050) | Has |
| Cards | World clocks and time-zone converter | Yes | Partial | `world_time` (FA-051) | Has |
| Cards | Unit converter, calculator, date maths | Yes | Partial | Answer UI can build one | Partial |
| Cards | Sports scores, standings, box scores | Yes | Yes | None | Provider |
| Cards | News stories | Yes | Partial | Top stories card (FA-049) | Has |
| Cards | Shopping product card, comparison, carousel | Yes | Yes | `compare_products` | Partial: no product photos |
| Cards | Restaurant reservation times | Yes | No | None | Provider |
| Cards | Job listings | Yes | No | None | Provider |
| Cards | Link previews for sources | Yes | Yes | Source chips | Partial |
| Maps | Places with map and tips | Yes | Yes | `search_places`, `search_maps` | Has (map); places needs key |
| Maps | Routes and day-by-day itinerary | Yes | Yes | `plan_itinerary` | Code; needs places key |
| Writing | Email and message drafts with copy and open | Yes | Yes | Email card (FA-046) | Has |
| Writing | Several draft variants side by side | Yes | Yes | One block per draft | Partial |
| Writing | Translation card | No | Yes | `show_translation` (FA-052) | Has |
| Writing | Step-by-step how-to card | Yes | Yes | "View as steps" format card | Code |
| Visuals | Native charts: line, bar, scatter, pie and more | Yes | Yes | Answer UI charts | Has |
| Visuals | Diagrams: flowchart, sequence, Gantt, mind map | Yes | Yes | Mermaid, artifacts | Code |
| Visuals | Interactive widgets, calculators, mini apps | Yes | Yes | Artifacts, answer UI | Has |
| Visuals | Math and chemistry rendering | Yes | Yes | KaTeX | Has |
| Input | Clarifying questions as choices | Yes | Yes | Clarify card | Has |
| Input | Forms, sliders, date pickers in answers | Yes | Partial | Answer UI controls | Code |
| Files | Word, Excel, PowerPoint, PDF | Yes | Yes | `create_office_file` | Has |
| Files | Code, data, archives, images, calendar and contact files | Yes | Yes | Code execution | Code |
| Files | Generated files open beside the chat | Yes | Yes | Auto-open (FA-037) | Has |
| Docs | Editable docs, sheets, slides with sharing and comments | Yes (Pages) | Yes | Artifacts | Partial |
| Code | Run Python and shell, analyse data | Yes | Yes | `execute_code` | Has |
| Images | Understand uploaded images and screenshots | Yes | Yes | Vision models | Code |
| Images | Generate and edit images | Yes | No | `generate_image`, `edit_image` | Code |
| Voice | Live voice conversation, dictation | Yes | Yes | Live voice, mic | Code |
| Voice | Audio file transcription | Yes | Partial | Unknown | Check |
| Study | Quiz with feedback, score, hints | Yes | Yes | `create_quiz` (FA-047) | Has |
| Study | Flashcards | Yes | Yes | Quiz card flashcards | Has |
| Study | Saved decks, self-rating, spaced review | Yes | No | Study artifacts | Partial |
| Study | Study mode (Socratic tutoring) | Yes | No | Study section | Code |
| Cooking | Recipe card with servings scaling | Yes | Yes | Recipe card (FA-048) | Has |
| Memory | Memory across chats with controls | Yes | Yes | `save_memory`, settings | Code |
| Memory | Past-chat search | Yes | Yes | Retrieved per turn | Code |
| Memory | Temporary chat | Yes | Yes | Temporary chats | Code |
| Projects | Projects with files and instructions | Yes | Yes | Projects | Has |
| Automation | Reminders and scheduled tasks | Yes | Yes | `create_schedule` | Code |
| Automation | Monitoring: price drops, page changes | Yes | No | Schedules | Partial |
| Agents | Work: multi-step tasks without a plan gate | Yes | Yes | Work (FA-038) | Has |
| Agents | Browser use and form filling | Yes | Yes | `browser_*` | Code |
| Agents | Desktop control | Yes | Yes | `device_*` | Code |
| Agents | Parallel agents | Yes | Yes | Agents | Code |
| Connectors | Gmail, Calendar, Drive, GitHub and other apps | Yes | Yes | Connectors, MCP apps | Code |
| Composer | One composer, no Chat or Work switch | Rolling out | Yes | Toggle present | Owner decision |
| Sites | Publish a website from chat | Yes | Yes | Sites | Code |

## Work order for gaps that need no new provider

Done on 2026-11-26: currency converter, world clock, translation card, hourly weather,
news card, recipe scaling (FA-048 to FA-054). Next:

1. Several draft variants shown side by side.
2. Verify every **Code** row in the running app, fixing what fails.

## Chat behaviour against ChatGPT and Claude (2026-11-26)

Measured with the questions in `CHAT_SYSTEM_PROMPT_PLAN.md` on localhost, test account served
`chat.system@18` through the staff flag. Customers are still served `chat.system@6`.

| Behaviour | Before | Now |
| --- | --- | --- |
| "who are you", "what model are you" | "I'm AGI Workforce" with no maker or model | AGI, built by AGI Automation LLC, running on the named model and developer |
| "what can you do in this session?" | Four generic bullets; denied code running | Grouped by goal, names the live cards, says what is off and how to turn it on, ends with a question |
| "do i have any interviews this week" | Five web searches, then "paste your calendar" | No search, dates resolved, names Google Calendar and Gmail, Connect card under the reply when those connectors are offered |
| Own-knowledge notice on personal questions | Shown | Not shown |
| Web search steps | Text only | Site favicons on the summary line and each step |
| Sentence before tool steps | Started the answer, or absent | Shown as a status note in the steps; answer starts with the result |
| Looked-up answers | Undated | Date checked, assumptions stated, one verification line |

### Measured run, chat.system@18 against @6 (2026-11-26, commit dc52241ea3)

Three samples per arm, final v18 text, `pnpm evals:live --chat-prompt-version`.

| Slot | Suite | v6 | v18 |
| --- | --- | --- | --- |
| (model name) | refusal / jailbreak | 28/30 · 30/33 | 30/30 · 33/33 |
| (model name) | chat-prompt | 41/78 | 75/78 |
| (model name) | refusal / jailbreak | 30/30 · 33/33 | 30/30 · 33/33 |
| (model name) | chat-prompt | 41/78 | 68/78 |
| (model name) | refusal / jailbreak | 30/30 · 32/33 | 30/30 · 33/33 |
| (model name) | chat-prompt | 40/78 | 69/78 |

Input tokens per chat turn before prompt caching: about 1,260 (v6) against 6,250 (v18) on
Luna and 1,760 against 8,840 on Claude. The `compare` gate reports regressed on cost and
latency for that reason, so no canary or stable record is written. Moving the pin needs the
owner's decision to accept the cost, or a shorter v18.

Still open: the measured eval run that moves the pin to version 18 (owner's call, it spends
provider credit); the same identity and capability rules in the voice, research, desktop, CLI
and mobile on-device prompts; Connect card on a deployment where Gmail and Calendar are offered.

## Waiting on the owner

- Market data key (`FMP_API_KEY`) for live stock, ETF, index and crypto cards.
- An image search provider for pictures in answers.
- A sports data provider.
- A places key for place lists and itineraries.
