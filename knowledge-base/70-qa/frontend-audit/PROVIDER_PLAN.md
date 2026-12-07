---
id: "DOC-70-qa-frontend-audit-provider-plan"
type: "qa"
title: "Provider plan: what ChatGPT, Claude and Perplexity use"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Provider plan: what ChatGPT, Claude and Perplexity use

Status: Plan, on hold. Do not build until the owner says so.
Owner: Siddhartha. Written 2026-11-26.

For each capability: what the three products use (as far as they say publicly or their
tools show), what we use now, and what to build. "Not stated" means the company does not
name a provider; it is not a guess.

## Live data cards

| Capability | ChatGPT | Claude | Perplexity | Ours now | Plan |
| --- | --- | --- | --- | --- | --- |
| Web search | Third-party search providers plus publisher partners (not named) | Not stated | Its own index | Perplexity `/search` API | Keep. Fix: dates often null, so recency sorting falls back to search order |
| Maps (tiles) | Apple Maps or Google Maps, user's choice on iOS | Google | Mapbox | tile.openstreetmap.org | Must replace before launch (OSM tile policy). Google Maps Platform or Mapbox |
| Places and businesses | Unnamed third parties; OpenTable and Yelp for bookings | Google Places | Yelp, Tripadvisor | Nominatim geocoding; places code written for Google Places | Google Places (least work) or Mapbox plus Yelp |
| Restaurant reservations | OpenTable, Yelp | None shown | Not stated | None | Later; needs partner agreements |
| Weather | Not stated | Not stated | Not stated | Open-Meteo (free tier in dev) | Open-Meteo commercial key, or turn off in production (`AGI_WEATHER_TOOL`) |
| Stocks | Not stated | Not stated | Financial Modeling Prep, Unusual Whales, Quartr | FMP code built; sample data until `FMP_API_KEY` | Owner adds `FMP_API_KEY`, then verify live |
| Sports | Not stated | Sportradar | Tako (secondary), OpticOdds | None | Pick Sportradar (matches Claude) or a cheaper feed |
| Elections | Not stated | Associated Press | Not stated | None | Only if needed; AP licensing |
| Currency | Not stated | Not stated | Not stated | Frankfurter (ECB rates) | Keep; note rates are daily reference rates |
| World clock | Built in | Built in | Built in | Built in (IANA zones) | Done |
| News | Publisher partners (AP, Axel Springer, Conde Nast, FT, News Corp and others) | Web search | Its own index | News card from web search results | Keep; add favicons and publication dates |
| Image search | Built in, provider not stated | Built in, provider not stated | Built in | None | Needs a provider choice (owner) |
| Product search and shopping | Product cards with merchant links | Not shown | Shopping cards | None | Later |

## Tools behind the chat

| Capability | ChatGPT | Claude | Ours now | Plan |
| --- | --- | --- | --- | --- |
| Code execution | Python and a terminal in an isolated environment; no internet from Python | Linux workspace with shell | E2B sandbox | Keep; templates on the owner's E2B account need his approval |
| Image generation | Its own image model | Not built in | Routed to image models | Verify in the running app (parity work order) |
| Files out | docx, xlsx, pptx, pdf and more | Docs, Sheets, Slides artifacts plus files | docx and others | Verify each format opens |
| Connectors | Gmail, Calendar, Drive, GitHub and a plugin directory | Connector directory (MCP) | Connectors with a connect card | Route personal questions to connectors (`CHAT_SYSTEM_PROMPT_PLAN.md`, G2) |
| Status lines | Connector logos and site favicons on each step | Tool names | Plain text labels | Add logos and favicons (G3) |
| Scheduled tasks | Automations | Scheduled tasks | Exists | Verify (parity work order) |
| Memory | Saved memory and past chats | Memory and past-chat search | Exists | Verify; the test account's memory stays off after tests |

## Order to build, when the owner says go

1. Connector routing and connect card for personal questions; logos and favicons on step
   lines.
2. Maps and places provider (launch blocker because of the OSM servers).
3. `FMP_API_KEY` for live stocks.
4. Weather key or production off-switch.
5. Image search provider.
6. Sports provider.
7. Shopping and reservations, after partner terms.

## Decisions waiting on the owner

- Maps and places: Google Maps Platform or Mapbox.
- Image search provider.
- Sports provider.
- Open-Meteo commercial key, or weather off in production.
- `FMP_API_KEY`.
