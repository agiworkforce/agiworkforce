---
id: "DOC-70-qa-frontend-audit-capability-matrix"
type: "qa"
title: "Chat capability matrix: AGI Workforce against ChatGPT and Claude"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Chat capability matrix: AGI Workforce against ChatGPT and Claude

Status: Current
Owner: QA
Last updated: 2026-11-26

What each assistant offers in a chat turn, and where the web chat stands. "Code"
means the capability exists in the repository; "App" means it was seen working
in the running local app on this date. Gaps are worked in the order of the
Priority column. Evidence lives in `knowledge-base/70-qa/evidence/web/2026-11-26-R3A/`.

| # | Capability | ChatGPT | Claude | AGI Workforce | App | Priority / next |
|---|---|---|---|---|---|---|
| 1 | Web search with cited sources | Yes | Yes | `web_search`, source chips | Yes: news 4.7 s, stock 3.1 s to first text | Done (FA-037) |
| 2 | Pictures from the web in answers | Yes | Yes (image search) | No | No | P1: image results tool and gallery |
| 3 | Weather card | Yes | Yes | `get_weather` answer card | Yes (FA-040) | Done; production needs a key decision |
| 4 | Stock card with chart and stats | Yes | No dedicated card | `get_stock_quote`, `stock-quote.v1` | Yes with sample data: light, dark, phone, 1M range, reload (FA-043) | Needs `FMP_API_KEY` for live data |
| 5 | Sports scores and standings | Yes | Yes | No | No | P2: needs a sports data provider |
| 6 | News stories as cards | Yes | Link cards | Prose with chips | No | P2: news card from search results |
| 7 | Maps and place lists | Yes | Yes | `search_maps`, `search_places` | Yes (FA-035) | Done |
| 8 | Day-by-day itinerary | Partial | Yes | `plan_itinerary` card | Map card only: the itinerary needs the places provider, not set locally | Verify with a places key |
| 9 | Product comparison and shopping | Yes | Yes | `compare_products` card | Answer card with sources, 19 s | Product photos missing |
| 10 | Recipe with scalable servings | Partial | Yes | Recipe format card from prose | "View as recipe" toggle | P2: check servings scaling |
| 11 | Translation card | No | Yes | No | No | P3 |
| 12 | Drafted message with send or copy | Partial | Yes | Email card, also from prose (FA-046) | Yes | Done |
| 13 | Quizzes and flashcards | Study mode | Yes | `create_quiz` card (FA-047), Study artifacts | Yes | Done |
| 14 | Inline charts and diagrams | Yes | Yes | `render_answer_ui` charts, Mermaid | Yes (FA-036) | Done |
| 15 | Interactive widgets and pages | Canvas | Yes | HTML artifacts, answer UI controls | Yes: mortgage calculator, 29 s | Done |
| 16 | Word, Excel, PowerPoint, PDF files | Yes | Yes | `create_office_file` | Yes: .docx 34 s, .xlsx 37 s | Done (FA-034) |
| 17 | Code execution and data analysis | Yes | Yes | `execute_code` | Yes | Done |
| 18 | Image generation and editing | Yes | No | `generate_image`, `edit_image` | Code only | Verify |
| 19 | Memory across chats | Yes | Yes | `save_memory`, `search_memory` | Code only | Verify (test account memory stays off) |
| 20 | Search of past chats | Yes | Yes | Retrieved into each turn with citations | Code only | Verify |
| 21 | Projects with files and instructions | Yes | Yes | Projects | Yes | Done |
| 22 | Connectors and MCP apps | Yes | Yes | Connectors, `mcp-app.v1` | Code only | Verify |
| 23 | Scheduled tasks | Yes | Yes | `create_schedule` | Code only | Verify |
| 24 | Deep research | Yes | Yes | Research mode | Code only | Verify timing against ChatGPT |
| 25 | Browser agent | Yes | Yes | `browser_*`, Work | Yes (Work, FA-038) | Done |
| 26 | Desktop control | Yes (agent) | Yes | `device_*` tools | Not tested here | Desktop surface pass |
| 27 | Voice conversation | Yes | Yes | Live voice | Not tested here | Later |
| 28 | Clarifying questions as choices | Partial | Yes | `ask_clarifying_questions` card | Yes, kept after reload | Done |
| 29 | Follow-up suggestions | Yes | No | Suggested follow-ups | Yes | Done |
| 30 | One composer, no Chat or Work switch | Rolling out | Yes | Chat and Work toggle | Yes, toggle present | Pending owner pricing decisions |
| 31 | Work starts without plan approval | Yes | Yes | Plan shown as progress | Yes (FA-038) | Done |
| 32 | Generated files open beside the chat | Yes | Yes | Auto-open panel | Yes | Done |
