# ChatGPT plans: what Free gets, observed in the product

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-01
Verified: 2026-12-01
Coverage: chatgpt.com/pricing read signed out, and chatgpt.com used signed in on a Free account in a
desktop browser at 1440x900, both on 2026-12-01 (US English). Go, Plus and Pro are from the pricing
page only until a paid account is checked the same way.

This file records what a ChatGPT Free user is offered, as seen in the product rather than only on
the pricing page. It extends `docs/research/claude-chatgpt-comparison-2026-11-18.md` and the plan
trace in `knowledge-base/50-competitors/subscriptions-and-plans.md` (catalogue of 2026-11-22);
where they disagree, this file is newer for ChatGPT plans. Product decisions still follow
`docs/product/competitive-guidance.md`.

**Caveat on the account.** The Free account used had been on Plus and Pro and lapsed to Free. Some
of what it shows is left over from the paid plan (projects, files, a paused Dot, scheduled tasks,
installed plugins, usage history). Each finding below says whether it is a Free offer or a
leftover. A never-paid Free account was not checked.

## The plans as the pricing page states them (2026-12-01)

Prices: Free $0; Go $8 a month ("may include ads"); Plus $20 a month; Pro from $100 a month in three
usage tiers (100, 200, 500). Business shows a standard seat at $20 and a premium seat at $100 a
month ("more usage, no 5-hour limit"). "Unlimited" everywhere means "subject to abuse guardrails".

| Area                                                                             | Free                                  | Go                        | Plus                 | Pro                           |
| -------------------------------------------------------------------------------- | ------------------------------------- | ------------------------- | -------------------- | ----------------------------- |
| Everyday text chats, chat history                                                | Unlimited                             | Unlimited                 | Unlimited            | Unlimited                     |
| Newest flagship models (GPT-6.1 Sol, GPT-6 Astra, GPT-6 Sol)                     | No                                    | No                        | Yes                  | Expanded                      |
| GPT-6 Luna, GPT-5 Thinking Mini                                                  | Yes                                   | Yes                       | Yes / Expanded       | Expanded / Unlimited          |
| Legacy models                                                                    | No                                    | No                        | Yes                  | Yes                           |
| Response speed                                                                   | Limited by bandwidth and availability | same                      | Fast                 | Ultrafast on eligible tiers   |
| Instant context window (input)                                                   | 27K (~12 pages)                       | 54K (~40 pages)           | 54K (~40 pages)      | 128K (~250 pages)             |
| Reasoning context window (input)                                                 | Varies                                | 256K (~320 pages)         | 256K (~320 pages)    | 400K (~680 pages)             |
| ChatGPT Work (agent)                                                             | Limited, desktop app only             | Limited, desktop app only | Desktop, web, mobile | Desktop, web, mobile          |
| Codex                                                                            | Limited                               | Limited                   | Yes                  | Expanded                      |
| Dots (always-on agent), ChatGPT Space                                            | No                                    | No                        | No                   | Yes                           |
| Plugins: discover and use                                                        | Yes                                   | Yes                       | Yes                  | Yes                           |
| Plugins: create and share                                                        | No                                    | Yes                       | Yes                  | Yes (plus share to workspace) |
| Developer mode (beta)                                                            | No                                    | No                        | Yes                  | Yes                           |
| Voice                                                                            | Yes                                   | Expanded                  | Expanded             | Unlimited                     |
| Voice with video                                                                 | No                                    | Yes                       | Yes                  | Yes                           |
| Memory; memory with past chats                                                   | Limited                               | Yes                       | Expanded             | Expanded                      |
| File uploads, data analysis, vision                                              | Limited                               | Yes                       | Yes                  | Yes                           |
| Image generation                                                                 | Limited                               | Yes                       | Yes                  | Yes (unlimited, faster)       |
| Image generation with Thinking                                                   | No                                    | No                        | Yes                  | Yes                           |
| Interactive tables and charts                                                    | No                                    | No                        | Yes                  | Yes                           |
| Deep research; apps for deep research                                            | Limited                               | Limited                   | Yes                  | Yes (maximum)                 |
| Projects                                                                         | Yes                                   | Yes                       | Yes                  | Yes                           |
| Scheduled tasks                                                                  | No                                    | Yes                       | Yes                  | Yes                           |
| Sites                                                                            | No                                    | No                        | Yes                  | Yes                           |
| Search, skills, study mode, built-in browser, health, finances, macOS code edits | Yes                                   | Yes                       | Yes                  | Yes                           |
| Excel, Word, PowerPoint, Sheets extensions                                       | Limited                               | Limited                   | Yes                  | Expanded                      |
| Test new features early                                                          | No                                    | No                        | Yes                  | Yes                           |
| Monthly API credits                                                              | No                                    | No                        | No                   | $100, $200 or $500 by tier    |
| Training on content                                                              | Opt-out available on every plan       |                           |                      |                               |

## What Free looks like in the product

**Home and navigation.** The account shows "Free" with an Upgrade button in the header and in the
account row. Sidebar: New chat, Images, Dot, Scheduled, Library, Plugins, Health, More (Finances,
Maps and an installed plugin), then Projects and Recents. Dot and Scheduled appear because of the
lapsed paid plan (see below). There is no separate GPTs, Codex or Sora entry in the sidebar.

**No model picker.** The header reads only "ChatGPT". The one model control is a "Think" on/off
toggle in the composer; there is no effort level. Settings > General has a "Higher intelligence"
switch: ChatGPT may use a higher intelligence setting on its own for a complex question. Answers
show no model name; the answer's menu offers Retry (no model choice), Branch in new chat and View
sources.

**Composer "+" menu.** Add photos & files, Add from library, Create image, Add browser tabs (needs
the Chrome extension), Web search, Work in a project, Deep research, Sketch (draw and attach),
Thinking, then installed plugins and "Type to search plugins". Dictation and voice-mode buttons sit
beside the composer.

**Ads (Free offer).** A shopping question got an answer with web search, product cards with prices
and ratings, a comparison table and an inline three-question picker form. Below the answer sat an
ad: the advertiser's name, an "Ad" badge, an options menu and a scrolling row of sponsored product
cards, followed by "Ads do not influence the answers you get from ChatGPT. Your chats stay
private." with a link about ads and personalization. Settings > Data controls has "Ads controls".
The in-product plan dialog lists "Ad supported" for Free and "No ads" for Plus.

**Usage page (Free offer).** Settings > Usage shows the plan ("ChatGPT Free, $0 / month") and one
"Monthly usage limit" meter (percentage remaining and time to reset). The limit is shared across
Codex, Work, workspace agents and ChatGPT for Excel; chat conversations are not counted. Usage limit
resets: one "Full reset (Monthly)" was available, which restores the 5-hour limit, the weekly limit
or both. An Analytics tab shows usage by feature, weekly limit history, plugins called and messages
by model and surface.

**Storage (Free offer).** Free includes 512 MB of ChatGPT storage; Plus is listed at 20 GB. Over the
limit, Library shows "Your storage is full. New files can't be added until you free up space or
upgrade for more storage" with Manage and Upgrade. The storage page splits usage into files and
images.

**Upgrade dialog (Free offer).** It opens on the Business tab by default. The Personal tab shows
only Free ("Try ChatGPT": unlimited everyday text chats, limited image creation, limited memory and
storage, limited voice chats, ad supported) and Plus marked Recommended ("Advanced capabilities":
advanced models, higher-quality images, agentic actions across apps and files, Codex, expanded
memory and 20 GB storage, email and calendar connections, larger projects, personal finance and
data analysis tools, no ads; "No commitment. Cancel anytime."). Go and Pro sit behind "See all
plans".

**Projects (Free offer).** "Create project" opens with no plan gate: a name, a memory setting and
Create. Creation itself was not submitted.

**Plugins (Free offer).** The directory has Plugins and Skills tabs, installed, popular, new and
noteworthy, and categories. Its Add menu offers Create plugin, Upload plugin archive and Add custom
MCP server; the custom MCP form (server URL or tunnel, OAuth or none, a risk acknowledgement) opens
on Free with no gate. Nothing was submitted, so whether Free is refused at submit is unknown.

**Scheduled tasks (leftover).** The page lists the account's earlier tasks; some still show a next
run (daily) and "Always on" monitors. The "Schedule a task" form (instructions, repeat, time, end,
advanced) opens on Free with no gate; nothing was created. The pricing page says Free has no
scheduled tasks, so whether these keep running on Free is unverified.

**Dot (leftover).** The Dot page shows the agent "Paused" with a "Resume your dot" control, its
browser and recent activity. Resume was not pressed. The pricing page lists Dots for Pro only.

**Images (Free offer).** The Images page has Trending, Templates and My images, about forty style
presets, and its own "Describe a new image" composer with the Think toggle.

**GPTs.** A banner reads "GPTs will be retired on December 11"; GPTs their creators migrate stay
available as plugins.

**Codex.** chatgpt.com/codex is a product page (download for macOS, go to cloud) whose plan list
names only Plus, Pro and Business, although the pricing table gives Free limited Codex.

**Settings available on Free.** Account: security and login, account, parental controls, trusted
contact, usage, billing. App: general, appearance, notifications, voice, personalization, pets,
keyboard. Data and privacy: archived chats, storage, data controls. Also plugins, passwords and
code review. Personalization offers memory, a memory summary, reference photos for images of
yourself, tone controls (base style, warmth, enthusiasm, emoji, visual answers, headers and lists),
custom instructions, and switches for fast answers, personalized suggestions, recording history,
automatic web search, voice, library search and connector search. Billing shows the plan, a balance
with "Redeem gift card", transaction history, billing details and payment methods.

**Signed out.** chatgpt.com works without an account: New chat, Images, Plugins, plans and pricing,
Help, Deep research and Settings, with "Log in to get answers based on saved chats, plus create
images and upload files."

## Where the pricing page and the product disagree

- The pricing table gives Free Projects; the Plus card lists "Projects, scheduled tasks, and custom
  GPTs" as Plus additions. The product lets Free open Create project.
- The pricing table says Free has no scheduled tasks and no plugin creation, yet both forms open on
  Free. Whether they are refused at submit is unverified.
- The Codex page omits Free and Go; the pricing table gives both limited Codex.

## Not yet verified

- Numeric Free limits for messages with tools, uploads, images, voice, deep research and memory:
  the product shows no counts until a limit is hit.
- Go, Plus and Pro in the product; to be checked the same way after an upgrade.
- The ChatGPT desktop and mobile apps on Free.
- A never-paid Free account.

## Differences from AGI worth knowing

These are observations, not decisions; decisions follow `docs/product/competitive-guidance.md`.

- ChatGPT Free shows a usage meter (one monthly agentic limit) and a usage-reset credit. AGI's
  owner decision is that Free usage screens show Upgrade only.
- ChatGPT Free is ad supported, with sponsored product cards below shopping answers.
- ChatGPT Free has no model picker: one Think toggle plus automatic "Higher intelligence".
- ChatGPT Free storage is 512 MB, enforced in Library with an upgrade prompt.
