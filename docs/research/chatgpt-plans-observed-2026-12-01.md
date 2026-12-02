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
The in-product plan dialog lists "Ad supported" for Free and "No ads" for Plus. The ad is not kept
with the chat: reopening the conversation later showed the answer without the ad. Ads controls
offer History (ads seen or opened), Topics, "Delete ads data" (chats unaffected), a "Personalize ads"
switch that is on by default ("uses your past chats, activity, and preferences to select ads. Ads
may still be based on your current chat") and "Change plan to go ad-free". A Pro upsell banner also
appeared above the composer during a chat: "Bring Astra to your most demanding work", with Upgrade
to Pro.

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
plans", which opens four columns: Go at $8 ("Expanded access": more messages with tools, more image
creation, more memory and storage, more voice chats, ad supported), Plus, and Pro ("Frontier
intelligence") with a 100, 200 or 500 switch priced $100, $200 and $500. Every Pro tier lists the
most capable Pro model, Dots, maximum memory with 100 GB of storage, early access and no ads; Codex
and agentic usage is "More" at 100, "Faster" at 200 and "Fastest" at 500, and 500 adds "Ultrafast
speed".

**Memory (Free offer).** Memory is on, with a generated "Memory summary" of the user in topic
sections, an "Ask for an update" box and a way to submit corrections. The older "Saved memories"
list is still reachable but marked "a legacy version of memory, which is no longer used", with
"Revert to this experience". Neither view shows a capacity meter or a "memory full" state, so the
pricing page's "limited memory" is not visible as a number.

**Connectors (Free offer).** Plugins run on Free. In a temporary chat, Context7 (public
documentation) answered after "Worked for 5s". In a normal chat, Gmail answered a yes-or-no search
after "Worked for 4s". In the temporary chat, Google Drive replied "Google Drive search access is not
available in this chat"; Drive is listed under Popular rather than Installed, so this is either the
temporary chat or Drive not being connected, not shown to be a plan limit. Typing "@" in the composer
suggests plugins and Library files; a chosen plugin becomes a "$" mention.

**ChatGPT Work.** Not in the Free web app. Its product page says "Available to all plans on desktop
and to Plus, Pro, Business, Enterprise, and Edu on web and mobile", so Free gets Work only in the
desktop app (not checked here).

**Projects (Free offer).** "Create project" opens with no plan gate: a name, a memory setting and
Create. Creation itself was not submitted. A project's menu offers Project settings, Pin, Share
project, Rename, Project home and Delete; the project home has an icon and color, Share, a "New chat
in" composer, and Chats and Sources tabs.

**Plugins (Free offer).** The directory has Plugins and Skills tabs, installed, popular, new and
noteworthy, and categories. Its Add menu offers Create plugin, Upload plugin archive and Add custom
MCP server; the custom MCP form (server URL or tunnel, OAuth or none, a risk acknowledgement) opens
on Free with no gate. Nothing was submitted, so whether Free is refused at submit is unknown. The
Skills tab reads "Skills aren't available for this account".

**Scheduled tasks (leftover).** The page lists the account's earlier tasks; some still show a next
run (daily) and "Always on" monitors. The "Schedule a task" form (instructions, repeat, time, end,
advanced) opens on Free with no gate; nothing was created. The pricing page says Free has no
scheduled tasks, so whether these keep running on Free is unverified.

**Dot (leftover).** /dots opens the existing Dot; there is no way to create another on Free. The
Dot page shows the agent "Paused", with the composer replaced by a Paused bar, a "Resume your dot"
control, a call button, its browser and recent activity; its menu offers Rename, Resume, Send
feedback and Delete. Resume was not pressed, so whether Free can resume it is unverified. The
pricing page lists Dots for Pro only.

**Images (Free offer).** The Images page has Trending, Templates and My images, about forty style
presets, and its own "Describe a new image" composer with the Think toggle. One test image came back
in about ten seconds with Edit, Share, Copy image and Try again, and no limit notice; it was saved
although Library storage was full. Choosing Create image in the chat composer also shows the presets
and an "Upload a photo" tile.

**Other tool modes (Free offer).** Deep research becomes a chip in the composer; no remaining count
shows before sending (a report was not run). Chips are $-mentions: deleting the chip leaves
"$deep-research" as text. Sketch opens a drawing editor (select, pen, text, shapes, eraser, undo,
redo, brush size, 13 colors and a custom color) with "Attach sketch". Voice mode was not started.

**Chats (Free offer).** A chat's menu offers Pin, Rename, Share, Lock, Move to project, Archive and
Delete. Opening Share creates a public link at once ("Anyone with this link can access messages up
to this point. Memory sources won't be shared with viewers") with Copy link, X, LinkedIn and Reddit.
Editing a sent message opens it in place with Cancel and Send; sending added the edited message and a
new answer below the original, with no version arrows. "Branch in new chat" opens "Branch · <title>"
with a "Continued from" divider, saved only once something is sent. Unsent composer text is kept
across pages and goes out with the next message.

**Temporary chat (Free offer).** "This chat can reference memory, plugins, and custom instructions,
but it won't appear in your history", with a Personalized or Unpersonalized switch and "For safety,
we may keep a copy of this chat for up to 30 days." Its "+" menu greys out Create image and leaves
out Deep research, Work in a project and Sketch.

**Search, Health, Finances, Maps (Free offer).** Search opens a dialog of recent chats. Health has
Home, Chats, Records and Accounts tabs, prompts built from connected health data, and a "not
intended for diagnosis or treatment" notice. Finances is a "Connect accounts" page with a preview of
net worth, spending and portfolio views. Maps has an "Ask ChatGPT what's nearby" composer, a prompt
to share location, and a map of rated nearby places with place cards.

**Library (Free offer).** Tabs Suggested, Favorites, Folders, Images and All, grid and list views,
filters and search. "New" creates a Note, Image, Document, Spreadsheet, Presentation or Folder, or
uploads files.

**Profile menu.** Name and plan, Upgrade plan, Personalization, Profile, Settings, Help, Log out.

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
with "Redeem gift card", transaction history, billing details and payment methods. Security and
login has passkeys, password, account PIN for locked chats, authenticator and text-message MFA,
active sessions, security history, "Sign in with ChatGPT" connections, advanced account security,
lockdown mode against prompt injection, and app security switches. Account shows name, username,
email, plan, age range, builder profile and Delete account. Parental controls link teen accounts;
Trusted contact may be notified if a chat shows a serious self-harm risk. Appearance has color
mode, theme presets, accent, background and foreground colors. Notifications cover Codex, dots,
group chats, health, library, marketing, tips, projects, responses, tasks and usage resets (push or
email). Keyboard lists customizable shortcuts, including ones for model effort. Passwords stores
website logins and can use 1Password. Archived chats failed to load ("Couldn't load cloud chats")
on two tries.

**Signed out.** chatgpt.com works without an account: New chat, Images, Plugins, plans and pricing,
Help, Deep research and Settings, with "Log in to get answers based on saved chats, plus create
images and upload files."

## Free used as a power user (2026-12-01, evening)

The same Free account, driven in a browser with synthetic business prompts and Think switched on.

- **Plain chat:** ten short messages in a row and then a long 90-day plan with tables; no limit,
  counter or notice appeared. Think stayed on for the conversation and resets to off in a new
  chat. Trivial prompts were answered without a visible thinking step; the plan showed "Planned
  growth strategy" and "Planning retention tactics" before answering.
- **Web search with Think:** a "five biggest AI announcements this week" request ran several
  searches, stated its date window, verified dates against sources and ended with a ranked
  table. Two more search requests (flour prices, 2026 cottage-food laws) also answered with
  sources. Three searches in one evening produced no limit.
- **Images:** eight images were generated across two chats. The ninth request was answered
  with "Upgrade to Plus to bring your branded delivery van image closer to the look you want
  with up to 300 advanced images per day, or try again tomorrow at 7:20 PM", which places the
  Free advanced-image allowance at about eight per rolling day. Each image turn carried an ad
  below it, sometimes unrelated to the request (a dog-food ad under a bakery menu board).
- **Upload and analysis:** a 720-row synthetic sales CSV was attached (the file chooser was
  driven by script) and analysed in 26 seconds of code execution: net revenue by month and
  region, a native chart, and a plain statement that the file has no cost column, so margins
  could not be ranked. A later turn showed "Your file storage is full. Free up space or upgrade
  to upload more files." with Manage storage and Upgrade to Plus, although this upload had been
  accepted.
- **Storage while over the Free cap:** Settings, Storage read "6.30 GB of 512 MB used" (files
  5.91 GB in 1,012 files, images 399 MB in 907 images), left over from the account's Pro period.
  Nothing was deleted on the downgrade: Library keeps every file, shows "Your storage is full. New
  files can't be added until you free up space or upgrade", and offers Manage and Upgrade. Chat
  attachments for analysis and new generated images still worked while over the cap.

- **Deep research and the image counter:** the composer + menu lists "Deep research: Get a
  detailed report" and "Create image: 0 images left until 7:20 PM". A deep research request on
  this account ended after "Worked for a couple of seconds" with only "Rate limit has been
  reached": no report, no reset time and no upgrade offer. Whether a Free account that never
  paid gets any deep research runs is unverified.

## Where the pricing page and the product disagree

- The pricing table gives Free Projects; the Plus card lists "Projects, scheduled tasks, and custom
  GPTs" as Plus additions. The product lets Free open Create project.
- The pricing table says Free has no scheduled tasks and no plugin creation, yet both forms open on
  Free. Whether they are refused at submit is unverified.
- The Codex page omits Free and Go; the pricing table gives both limited Codex.
- The pricing table gives Free Skills; the Skills tab says skills aren't available for this account.

## Not yet verified

- Numeric Free limits for messages with tools, uploads, images, voice, deep research and memory:
  the product shows no counts until a limit is hit.
- Go, Plus and Pro in the product; to be checked the same way after an upgrade.
- Voice mode on Free, and whether a never-paid Free account gets any deep research runs.
- What a Free account that never paid sees for storage; this one was a former Pro account.
- Whether a paused Dot can be resumed on Free, and whether leftover scheduled tasks still run.
- ChatGPT Work in the Free desktop app.
- The ChatGPT desktop and mobile apps on Free.
- A never-paid Free account.

## Differences from AGI worth knowing

These are observations, not decisions; decisions follow `docs/product/competitive-guidance.md`.

- ChatGPT Free shows a usage meter (one monthly agentic limit) and a usage-reset credit. AGI's
  owner decision is that Free usage screens show Upgrade only.
- ChatGPT Free is ad supported, with sponsored product cards below shopping answers.
- ChatGPT Free has no model picker: one Think toggle plus automatic "Higher intelligence".
- ChatGPT Free storage is 512 MB, enforced in Library with an upgrade prompt.
- ChatGPT Free generates about eight advanced images a day and runs Think on hard prompts. AGI
  Free has no image generation (Premium and above in `BILLING_PLAN_CAPABILITY_TIERS`) and offers
  extended thinking at the low level only.
- ChatGPT Free web search runs several searches and checks dates before answering. AGI Free ran
  one search over five sources and said it read snippets only; AGI Free search is counted
  against a 30-day allowance.
- ChatGPT Free connectors work (Gmail, Context7). AGI connectors are a paid capability.
