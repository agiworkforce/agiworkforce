# Public pages: features, apps and tools

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-27

The public pages that show the product: the feature pages, the page of each app, own keys and local models,
connected apps, plugins, skills and the gallery. Each entry says what the page is for, its sections in order, what
can be tried on it, what moves, and what changes on a phone.

The frame, the shared parts (window, message box, key row, copy line) and the words Seen, Read and Unverified are
explained in [pages-public.md](pages-public.md). This page does not own how the product itself behaves; each
feature has its page in `knowledge-base/20-features/`. Every control of the examples has a row in
`docs/qa/public/feature-examples.md` and `docs/qa/public/home-and-apps.md`.

## What the examples are

Almost every page here holds a working example. They follow four rules, and a new one should too.

- **They run in the page.** Nothing typed into an example is sent or stored. The exceptions are plain forms that open the chat
  with the words, and they look like a message box with a send button.
- **They keep the product's rules.** `VersionDesk` adds a version only when the text differs, `GateRun` asks the server's own
  decision function, `HelpDesk` prints the real help text of the binary.
- **They end.** A window plays one action once, when enough of it can be seen (`Act`, `useSeen`), and then rests. With
  reduced motion it starts in its end state.
- **Their answers name no model.** Example answers run on Auto.

## Feature pages

Pages in `apps/web/app/features/`, parts in `apps/web/features/site/features/`. All Seen at both widths. Below 700 to 900 px
every page is one column; what changes besides that is named. The plans a feature needs come from
`billingPlanCapabilityPlanLabels`, never from the page.

### Features, the overview

Route `/features` (`Hub.tsx`).

1. Heading in two sizes, "Try chat" and the CLI, then the **start deck** (`StartDeck`): five kinds of first message. Choosing one
   puts an example into the message box, and sending opens the chat with it.
2. **Chat and what it opens into**: six boxes of different widths.
3. **Create and speak**: images, video, voice.
4. **Bring your own tools in**: four boxes in one frame.
5. **Pick where the request runs**: two ways to start, alone or as a team.

Each box is one link to its page and shows a piece of the interface from `Boxes.tsx`. The sentences on images, video and
connectors change with the release state (`capabilityNote`, `connectorsAvailabilityNote`).

### AI chat

Route `/features/ai-chat` (`AiChat.tsx`). The window with an example answer; the message box at reading size with four
notes, and pointing at a note lights its control (`ChatAnatomy`); **slash commands** (`SlashDeck`), where a chosen command
stands ready to send, with the menu in a window below; four boxes to artifacts, projects, memory and tools.

### Projects

Route `/features/projects` (`Projects.tsx`, `ProjectDesk.tsx`).

1. The project window.
2. What gathers in a project: instructions, files, chats. On a wide window the three move together as they come into view.
3. **Presets** (`PresetPicker`): the app's own five, filled into fields that can be changed. "Copy instructions" takes what stands
   there.
4. **How context is put together** (`ContextStack`): choose one of three questions and see which passages of the files and
   chats light up.
5. What can be done with a project, and memory in a project.

Presets are `PROJECT_TEMPLATES` of the shared types package, so page and app show the same.

### Memory

Route `/features/memory` (`Memory.tsx`, `MemoryList.tsx`). It opens on **a list to try**: add a fact, click one to rewrite it
(Enter saves, Escape leaves it), delete it, search. "Forget everything" asks "Delete all … saved facts?" first; an empty list offers
"Put the example back". Below it stand the real pane in a window with the rules under it, three origins of a fact, each with
the words before and the fact after, and what a model receives. The length of a fact is
`MANAGED_MEMORY_MAX_CONTENT_CHARS`.

### Deep research

Route `/features/deep-research` (`DeepResearch.tsx`, `ResearchRun.tsx`). A question to send and the window; then **a plan to
change and start**: edit a step, remove one, add one up to six. Starting ticks the steps off, scrolls to the report below and shows
it as complete; "Edit the plan again" goes back. Citations in the report jump to their source. Last, the limits of a run and the plans
that include it.

### Artifacts

Route `/features/artifacts` (`Artifacts.tsx`, `SourceSplit.tsx`, `VersionDesk.tsx`).

1. The window at full width.
2. **One sheet, two readings**: a handle between page and source that drags, taps and takes the arrow
   keys. It stops before either edge (18 to 92 percent). Then a message to send, what each type renders, and how code is kept apart.
3. **Versions**: "Change the text" adds a sheet, "Send the same text" adds none and says why, "Restore" copies an old one to the
   end. Six sheets are the most.
4. Five ways out, one open at a time.
5. The gallery.

On a phone the version sheets scroll sideways.

### Images

Route `/features/images` (`Images.tsx`, `ImageBench.tsx`). A drawn picture across the page, then **ways to change it**: describe,
select an area, shape, variation. Each makes a version that can be stepped through, twelve at most. Then the image window with styles as
chips that write the prompt to send, what is checked before an image is made, and the plans. On a phone the picture stays at
the top while the ways scroll past it. A note under the heading appears only when the image service needs one (`ServiceNote`).

The picture is drawn in code (`BoatPicture`), not generated, and the styles are `IMAGE_STYLE_PRESETS` of the chat.

### Video

Route `/features/video` (`VideoPage.tsx`, `Reel.tsx`), black at the top in both themes. **The reel** plays once when it is seen,
from the prompt to the finished film, and then belongs to whoever drags it: a button to play and pause, a track, and six stages to
jump to. Below, "Start a video, then leave the chat" lays the finished window over the waiting one and wipes it in with the
scroll; on a phone the two stand under each other. Last, the limits and the plans.

The main button and the note depend on the video service. Today: "You choose the video model yourself. Automatic does not choose
one." With no model on offer the button leads to images instead (Read). Lengths, picture limits and plans come from the catalogs.

### Voice

Route `/features/voice` (`VoicePage.tsx`, `VoiceDesk.tsx`). A sound wave, the session window, then **a call to try**: mute
(button, or space in the empty field), type instead of speaking, captions, pause, end (button or Escape). The state is said in
words and each explanation lights up while its state is on. No microphone is opened. Then dictation with its three keys, the
voices (`LIVE_VOICES`), and voice by plan.

### Coding agents

Route `/features/agents` (`Agents.tsx`, `AgentFile.tsx`). **A file to write**: a name (turned into a file name), tools as chips,
a permission mode; the lines of the file change with each choice and "Copy file" takes them. Then an agent in the browser, three boxes
on what an agent is, containment on black, and the values used when nothing is chosen.

### Tool permissions

Route `/features/tools` (`Tools.tsx`, `ToolDesk.tsx`).

1. **The account setting** as three choices, with the name of every built-in tool below. Choosing one shows which run and which ask, and
   counts them. The table is the server's (`buildToolApprovalToolRows`).
2. **Two questions to answer**, one about a file and one about private data. The second has no "Allow in this chat", because such a call asks
   every time.
3. **A call on its way** (`GateRun`): five example calls go down seven rules and stop at the one that decides, with "Runs", "Asks you" or
   "Refused". The verdicts are computed when the page is built with `resolveToolCallGate`, the function the chat uses.
4. Saved answers in the CLI, and the gaps that are known.

### Multi-step tasks

Route `/agi-work` (`AgiWork.tsx`). A goal to send, the window with a running task, four steps that tick off with the scroll,
two lists (runs alone, asks first), the nine states of a task, and plans with limits. **With a session cookie the same address shows
the chat** (`buildAgiWorkResponse` in `apps/web/proxy.ts`). Read.

## App pages

One page per app. The state words come from `SURFACE_STATUS` in `apps/web/lib/surface-status.ts`: changing one value there
changes every page and button. All Seen.

### The browser app

Route `/web` (`apps/web/features/site/apps/web/`). A browser with **six working tabs** (`BrowserTabs`): chat, artifacts, projects, deep
research, agents, memory. The address in its bar follows the tab, and the plus leads to a new chat. Then five parts with links,
one example from request to page, three steps of research on black, and other ways to work. Below 800 px the tabs show icons and only
the open one keeps its name.

### AGI Desktop

Route `/desktop` (`apps/web/features/site/apps/desktop/`).

1. Heading with the state in large letters, and three buttons: check the installer, use the browser app, Enterprise access.
2. **A Mac desktop** (`MacDesk`): the menu of the app opens from the menu bar with its own entries; Quick Ask opens over the
   window, from the menu, from the button below, or with the app's own keys (Option, Shift, Space). Enter sends the question to the
   chat. Escape closes and returns the focus.
3. **What the window adds**: six boxes, two of them with the question the app really asks.
4. The account, the Mac and what stands between them, on black.
5. **Is there an installer?** The check on this page has four answers:
   checking, available (buttons per processor, steps, checksums), none, and could not check with "Retry release check". The last one is
   Seen; the others are Read (`DesktopDownloadAvailability.tsx`).
6. Specifications, drawn as an About window.

### AGI Mobile

Route `/mobile` (`apps/web/features/site/apps/mobile/`). Words, a phone and three stories side by side (`PhoneTour`). Opening
a story changes the phone, and the phone works: its menu opens and closes, its Local and Cloud switch switches, and the question
"Send files to AGI Cloud?" can be answered. Then **the hard line**: Local above, Cloud below on black, and between them the card about
moving from one to the other. Last, six boxes. The page says in the heading that the app is not out. On a phone the three parts stand
under each other.

### AGI Extension for Chrome

Route `/chrome-extension` (`apps/web/features/site/apps/chrome/`).

1. **A browser with a travel page** (`ChromeWindow`). The panel slides in once the window is seen, opens and closes from the toolbar, and
   answers one of four questions about the page beside it. Every answer restates that page.
2. **Five screens of the real extension** on a shelf (`ShotShelf`), the only screenshots of the product on the site. The names above go to a
   screen and follow the shelf.
3. Three install steps, only while the extension is released.
4. Why Chrome says it can read every site.
5. What is sent to the cloud, on black.
6. Where the data goes, row by row.

### AGI CLI

Route `/cli` (`apps/web/app/cli/page.tsx`, parts in `apps/web/features/site/developers/`).

1. **A session that waits for an answer** (`ApprovalSession`). Arrow keys, a letter (`y`, `n`, `s`, `a`), Escape for no, or a click; what
   happens next depends on it, and "Ask again" goes back.
2. **The help of every subcommand** (`HelpDesk`): choose one or type `agi <name> -h`. An unknown one answers "This page only prints
   help". The text is `CLI_HELP` in `cli-help.ts`; a test compares it with the binary's source.
3. The sandbox, seven boxes, three routes in one frame.
4. **Install**: the command shows only when a signed release is published. Seen
   without one: "No signed release is published yet, so there is no install command to run."

### AGI Code for VS Code

Route `/vscode-extension` (`apps/web/app/vscode-extension/page.tsx`). An editor with **six slash commands** as tabs, each a scene of
its own; **two changes to judge** (`DiffReview`: accept, reject, all at once, restore); **a question with attachments** that can be taken
off (`ContextChips`); how much the agent asks, as five rows with a growing bar; install steps; and one session in editor and terminal.

### AGI Code

Route `/agi-code` (`apps/web/app/agi-code/page.tsx`). **One run in five pictures** on a strip that scrolls sideways and whose names
follow (`RunStrip`); each picture comes forward as it takes the middle. Then **a start command** put together from three choices, to
copy (`StartCommand`), the two apps side by side, and six boxes. With a session cookie the address shows Code in the cloud
(`buildAgiCodeResponse`). Read.

## Keys, local models and providers

| Page         | Sections in order                                                                                                                                                                 | What can be tried                                                                                                                                                                                                | Source                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `/byok`      | The key desk; where a key stays; four commands; what own keys cover                                                                                                               | Choose who holds the account: sign-in, variable and bill follow (`KeyDesk`), and both lines can be copied                                                                                                        | The key providers of the CLI (`apps/web/lib/byok-providers.ts`) |
| `/local`     | A frame named "Your computer" with a terminal; what it costs; the boundary; where each app stands                                                                                 | Choose a runtime, type a model name that goes into every command, and **turn the network off**: the session simply goes on (`LocalMachine`). Try to leave Local mode and read the CLI's own refusal (`Boundary`) | `CLI_LOCAL_RUNTIMES`                                            |
| `/providers` | Four figures from the catalog; the list of providers, then the local runtimes; two ways to start; what a change of model means; how code reads the catalog; what each count means | Open a provider, one at a time, for its command, billing, default and models (`ProviderRoster`); three readings of the same file as tabs (`CodeDeck`)                                                            | The model catalog and `CATALOG_SCOPES`                          |

All Seen. `/providers` names models and is about the command line; `/ai-models` is the list for plans.

## Connected apps, plugins and skills

### Integrations

Route `/integrations` (`apps/web/app/integrations/page.tsx`). **A board of connections** (`ConnectBoard`): sixteen choices, from key
providers over local runtimes to an MCP server. The command to copy follows, and for a server its name and address can be typed. Then
the way from the Chrome panel to AGI Desktop with a window, and a table of everything that connects. On a phone the choices stand three in a
row. Seen.

### Connectors and the MCP directory

**`/connectors`** (`apps/web/app/connectors/ConnectorsOverview.tsx`). For a visitor: the apps that connect today, four steps, a chat
in which an app asks before it writes, and a search that leads to the directory. **For a signed-in person the address opens the
connectors in Settings** (`SettingsModalRedirect`). The second is Seen, the visitor page is Read.

**`/connectors/mcp-directory`** (`apps/web/app/connectors/mcp-directory/page.tsx`). A plain search form with a category list (twelve
links on a wide window), so it works without scripts and every result has its own address. By default it lists what was checked by hand;
"Show Community listings" adds the rest. Featured servers stand first, a long list is cut and says so. The states, all worded: still being
indexed (Seen), no match, short list, community view.

**`/connectors/mcp-directory/[...id]`**: one record with publisher, sign-in at the provider, host, links and tool names, and the sentence that
reading the page connects nothing. Read; the example has no records. Opening one on a stack with a filled index would settle it.

### Plugins

**`/plugins`** (`apps/web/app/plugins/page.tsx`). The packs that can be installed, then the ones that cannot yet; what a pack brings; what a
plugin for the command line can contain; how an install is checked, with a terminal; how to install. **`/plugins/[id]`** is the record of
one pack: contents, install command if there is one, declared skills and capabilities, connectors, publisher, releases. Both Seen. A
registry that cannot be read is named as such and offers a reload (Read).

**`/apps`** (`apps/web/app/apps/page.tsx`) says the same to a visitor in one page with the public catalogue, and opens the plugins in Settings
for a signed-in person. It names `/plugins` as its main address for search engines. The visitor page is Read.

### Skills

Route `/skills` (`apps/web/app/skills/SignedOutSkills.tsx`, `SkillsDesk.tsx`). For a visitor: a message box with its slash menu open. Typing
filters the menu and, on the same page, the index of all built-in skills by letter; choosing a skill gives a link that opens the chat
with it. If the skill list cannot be read, the page says so. A signed-in person goes to the skills in Settings. The visitor page is Read.

## Gallery

**`/gallery`** (`apps/web/app/gallery/GalleryClient.tsx`). The heading is "Artifacts". Scope (All, Yours, and Shared with you for a signed-in
person), a search, a filter by type and date, and "New artifact". A visitor meets the examples first, because there is nothing of their
own. An example opens in a dialog with preview and source. "New artifact" asks for a kind, then up to three short questions, and opens the
chat with a prompt; "Skip and start now" ends the questions. States: three grey cards while loading, "No artifacts match your search." with
"Clear filters", an empty note with a button. Seen with an account; the visitor's scope is Read.

**`/gallery/[templateId]`** shows one example at full width with "Build one like it". The examples are `INSPIRATION` in
`apps/web/app/gallery/inspiration.ts`; the pages are not indexed. Seen.

## Known limits

- **`/mobile` says "coming soon" twice** in one line: "AGI Mobile is coming soon. Coming soon. iPhone and Android, to be announced." Seen.
- **The projects page moves blocks in with the scroll.** The three groups slide from the sides while they come into view
  (`.gather` in `projects.module.css`). The design standard says that nothing slides in because the reader scrolled to it. Read.
- **"Marketplace" and "VSIX distribution" stand on one page.** `/vscode-extension` tells people to install from the Marketplace and closes
  with "VSIX distribution". Seen.
- **Tab titles and headings differ for one page**: the directory is "MCP connector directory" in the tab and "MCP server directory" on the page
  and in the menus. Seen.
- **Old titles still stand in the code.** `gallery`, `download`, `api-docs`, `support`, `help` and `use-cases` carry a title and a description in
  their `layout.tsx` that the page's own replace. A reader of the code can take them for the real ones. Read.

## Related documents

- [pages-public.md](pages-public.md): the frame, the shared parts, home, pricing, company.
- [pages-public-reading.md](pages-public-reading.md): documentation, help, trust, legal.
- `knowledge-base/20-features/` and `knowledge-base/30-surfaces/`: what the product does behind these pages.
- [extensions.md](../extensions.md), [desktop.md](../desktop.md): how the apps are built.
