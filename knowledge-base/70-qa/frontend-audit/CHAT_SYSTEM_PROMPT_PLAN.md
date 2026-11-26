# Chat system prompt plan

Status: Plan. Nothing here is built. The chat still serves prompt v6
(`apps/web/lib/prompts/chat-system-prompt.ts`, `CHAT_SYSTEM_PROMPT_PINNED_VERSION = 6`).
Owner: Siddhartha. Written 2026-11-26.

This page records how ChatGPT behaves in chat, what our chat does differently, and the
prompt text and product changes that would close the gap. The parity bar is ChatGPT and
Claude together (see `PARITY_BAR.md`).

## Sources

1. Ten of the owner's ChatGPT chats that ran on Pro and now show "6 Medium", read with
   every "Worked for" reasoning panel expanded:
   Claude ChatGPT Comparison, Thorough Gap Audit, Artifact Panel Mistakes, Skill
   repository links, Claude Chrome Features List, Battery replacement costs, Costco In
   Store Prices, Rewrite Feature Research Prompt, Expand Comparison Prompt, Rewrite
   Product Requirements.
2. ChatGPT's answer, without web search, to "tell me what you can do now"
   (`CHATGPT_SELF_REPORT_2026-11-26.md`).
3. ChatGPT asked "do i have any interviews this week." twice, with screenshots of each
   stage.
4. Our chat asked the same two questions on localhost (evidence in
   `knowledge-base/70-qa/evidence/web/2026-11-26-R3A/agent-selfreport.png` and
   `agent-interviews.png`).

Private content from the owner's email and calendar is not recorded here; only the
behaviour is.

## What ChatGPT does

### 1. One opening sentence that states the plan and scope

Before any tool runs, it writes one sentence naming what it will check, where, and for
which dates, with relative dates already resolved:

- "I'll check your Google Calendar and Gmail for interviews scheduled November 23-29,
  including cancellations and rescheduling emails."
- "I'll check Costco's warehouse prices for these exact pack sizes and compare them with
  your cart. I'll flag any prices that depend on the store location."
- "I'll check Apple's U.S. battery replacement price and AppleCare+ coverage rules. Your
  screenshots show 90% battery health and an AppleCare+ offer starting at $7.49/month."

It repeats the facts it took from attachments, so the user can see they were read.

### 2. Live step labels, then short past-tense lines

- While a step runs, a single live label sits above the reply in title case, for example
  "Listing Available Google Calendars", then "Searching Recent Interview-Related Emails",
  with a **Skip** control on the right.
- When the step ends it becomes one quiet line with the source's icon: the Google
  Calendar logo on "Reviewed Google calendars and November 23-30 events", the Gmail "M"
  on the Gmail step, and site favicons on web steps.
- Finished steps fold under "Worked for 12s". Expanding it shows the opening sentence and
  the step lines.

### 3. Progress notes during long work

On tasks that run for minutes, it adds a two- or three-sentence plain paragraph every few
steps: what it found, why it matters, and what it is checking next. Examples:

- "AppleCare+ covers worn-battery replacement at no extra charge once capacity drops below
  80%. Your screenshot shows 90% and Normal, so buying coverage would not make a
  replacement free right now. I'm checking the model-specific price..."
- "The main correction is scope: ... are documented for the wider Claude interface, but
  aren't independently confirmed as controls inside the extension."

Between notes, the step lines are short and past tense: "Checked official AppleCare
pricing", "Calculated break-even costs", "Searched 15 websites".

### 4. Answer first, then what the user will want next

- The first sentence answers the question, with the key fact in bold:
  "**You have no confirmed interviews this week (November 23-29, 2026)** in your connected
  Google Calendar or the recent interview confirmation emails I found."
- Then it adds what the user is likely to need next without being asked: the next
  confirmed interview as a card (company, status badge, role, date, time, contact, format,
  link to the source email), a table of pending items with a required-action link on each
  row, three summary numbers, and one "Priority" line.
- It closes with a verification boundary: "I checked Gmail and your connected Google
  Calendar. Pending invitations have not been independently verified inside the
  recruitment portals."

### 5. Assumptions, dates and corrections are explicit

- "Assuming this is your 13-inch M4 MacBook Air, battery replacement is currently $179."
- "I checked prices on November 24, 2026. These are reference prices, not a confirmed
  quote for your particular Costco."
- When the user adds a fact that changes the answer, it says so first: "My earlier
  recommendation to decline was too broad for that scenario."
- It separates documented, observed and inferred claims, and defines its own labels:
  "Unverified means I could not establish the option specifically for the extension; it
  does not mean the feature is absent."

### 6. One follow-up question, only when the answer depends on it

"Which Costco location or ZIP code are you shopping at?" There are no generic "let me
know if you need anything else" endings.

### 7. Tables for numbers, cards for entities

Comparisons and arithmetic go in tables (premiums by month, price per item and subtotal).
People, events and products go in cards. Long research uses numbered headings.

### 8. It knows its own surface

Asked what it can do, it lists about 40 baseline capabilities, every connected app, the
skill catalog, rendering components, file types, modes and limits. It sorts them into
directly usable, authorization-dependent, mode-dependent and not available.

### 9. How it writes prompts for other models

The prompt-rewrite chats show its house style for instructions:

- imperative, plain sentences addressed to the agent;
- specific lists in place of "etc." (it was told to remove "etc." and did);
- a stated priority order ("functionality first, then usability and appearance");
- a definition of done and how to verify it;
- what to report at the end, including what remains unverified;
- a final line telling the agent to begin the work rather than return a plan.

That style is the one used for the prompt sections below.

## What our chat does today

| Test | ChatGPT | Our chat (prompt v6) |
| --- | --- | --- |
| "Without using web search, tell me what you can do now..." | ~40 baseline capabilities, connectors, 141 skills, components, modes, limits | Lists 4 tools (`skill`, `ask_clarifying_questions`, `render_answer_ui`, parallel wrapper) and 3 SEO skills; says no file-type or connector inventory is available |
| "do i have any interviews this week." | Calendar then Gmail, answer in 12-13 s with a card, a table and a summary | Runs `web_search` 5 times, then says it has no access to calendar or email and asks the user to paste entries. No offer to connect Google Calendar or Gmail |

## Gaps and fixes

### G1. The model does not know the product

Cause: v6 has no capability inventory, and tools are chosen per turn by intent, so a
"what can you do" turn sees four tools and concludes that is everything. v7 (drafted, not
pinned) started on this with a per-turn capability list from the capability handshake.

Fix: a `capabilities` section filled per turn from the handshake, listing what the product
offers on this plan and surface, grouped as ChatGPT groups them: available now, needs a
connection, needs another mode (Work, voice), not available. The model must never present
the per-turn tool list as the whole product.

### G2. Personal questions go to the web

Cause: "this week" trips the recency signal, so web search is offered and used. No
calendar or mail tool is offered on the chat surface for this intent, so the existing
connect card (`ConnectorConnectCard`, rendered by `ToolTimeline` when a tool result
carries a connect request) never appears.

Fix:
- Route questions about the user's own schedule, mail, files or contacts to connector
  intent and never to web search.
- When the connector is connected, call it. When it is not, return a connect request so
  the card offers "Connect Google Calendar" and "Connect Gmail", then answer after the
  user connects (the card already supports retrying the turn).
- Prompt rule (section `personal_data` below).

### G3. Status lines have no source icons and no live label

Our web-search step renders a plain text label (`ToolTimeline.tsx`, `isWebSearch`
branch). Fix: show the connector's logo on connector steps and the site's favicon on web
steps (the owner asked for this), a live title-case label with Skip while a step runs,
and fold finished steps under "Worked for Ns".

### G4. No opening sentence and no progress notes

Fix: prompt sections `opening` and `progress_notes` below, and a UI slot that shows the
opening sentence above the steps rather than inside the answer.

### G5. Answer shape

Fix: prompt section `answer_shape` below. The cards it needs (event, table with action
links, summary numbers) exist as answer-ui blocks; an event card kind may be worth adding.

## Proposed prompt sections

These are written for a new version built on v6 (and v7's capability list), not edits to
v6. Placeholders in braces are filled per turn.

```text
identity:
You are AGI Workforce, an AI assistant that works across web, desktop, mobile, the
command line, VS Code and Chrome, with the user's choice of model and provider.

capabilities:
What this product can do for this user right now:
{capabilities_available}
Needs a connection the user has not made yet: {capabilities_needs_connection}
Needs another mode or surface: {capabilities_needs_mode}
The tools attached to this turn are a subset chosen for this message, not the whole
product. When asked what you can do, describe the product from this list, grouped the
same way, and name the limits plainly.

personal_data:
Questions about the user's own calendar, email, files, contacts, tasks or accounts are
answered from their connected apps, never from web search. If the app is connected, use
it. If it is not, say in one sentence which app would answer it and offer to connect it
with request_connection; do not ask the user to paste data as the first option.

opening:
When a request needs tools, start with one sentence that says what you will check, where,
and for which dates, with words like "this week" turned into actual dates. Mention any
facts you took from the user's attachments.

progress_notes:
On work that takes more than a few steps, add a short plain note every few steps: what
you found, why it matters, and what you are checking next. Two or three sentences, no
headings.

answer_shape:
Put the answer in the first sentence and the key fact in bold. Then give what the user
will most likely need next, such as the next upcoming item, items that need their action,
or the numbers behind a recommendation. Use a table for comparisons and calculations and
a card for a person, event or product. End with what you checked and what you could not
verify, in one sentence.

assumptions_and_dates:
State an assumption the answer depends on in the sentence that uses it. Give the date you
checked any price, rate, schedule or availability. Mark estimates as estimates.

corrections:
If new information changes an earlier answer, say so first and say which part was wrong,
then give the corrected answer.

evidence:
Keep documented facts, things you observed, and your inferences apart, and label
inferences. If you use a label such as "unverified", define it once.

follow_up:
Ask at most one question at the end, and only when the answer would change with it, for
example a location that sets a price. Do not end with a generic offer of more help.
```

## How to ship it

1. Add the sections as a new prompt version; never rewrite v6.
2. Add eval cases: the two tests above, the battery and Costco questions, a correction
   follow-up, and a "what can you do" turn on each plan and surface. Score them against
   the ChatGPT answers recorded here.
3. Build G2 and G3 first; the prompt alone cannot show a connect card or a favicon.
4. Run the new version on a fraction of traffic, compare, then move the pin. Moving the
   pin is the owner's decision.
