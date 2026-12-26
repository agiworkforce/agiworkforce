# One Plugins entry for skills and connectors, and a wider settings window

Status: Current; merged by pull request 720 on 2026-12-20 and part of the deployed web build
Owner: Founder
Last updated: 2026-12-26

**Note, 2026-12-26.** Only the status line changed. The rest is the decision as recorded on 2026-12-09.

The founder asked on 2026-12-09 that skills and connectors move inside plugins, that the separate
Customize directory in Settings go away, and that the settings window be larger. The leaders'
settings windows were read the same day for how they arrange this; what follows is the decision in
our own words.

## What was decided

- **D-2026-12-09-05 One Plugins entry holds skills, connectors and plugins.** The Settings rail has
  no Customize group and no separate Skills or Connectors entry. The one Plugins entry opens a
  single list of everything the account has or can turn on. A segmented filter, All, Connectors,
  Skills, narrows it to that kind; a plugin is listed under All only and shows what it bundles in
  its own row. Sections are Needs attention (a connection the server reports as expired or not
  responding, with Reconnect), Active, and Not active. A connector that is not available yet is
  shown as unavailable and sorted after every one that can be connected. The Slack app stays its own
  entry after Plugins, because it is an app the account installs elsewhere, not a kind of plugin.
- **D-2026-12-09-06 Browse plugins is one directory.** The directory has the same filter and a
  search field. Its overview shows Yours, Most used (only from a measured rank), New (only from a
  real new flag) and each kind with Show all; an entry opens its existing detail view, which
  already carries what it connects to, its tools, whether sign-in is required, its publisher and
  its safety facts. Categories are not invented: the per-kind catalogue keeps its own category
  filter. Nothing in the directory is mock data and no count is made up.
- **D-2026-12-09-07 Old addresses keep working.** `/settings/skills`, `/settings/connectors`,
  `/settings/plugins`, the `#settings/customize-*` hashes (including `/browse/<id>` and `/new`),
  `/skills`, `/connectors`, `/apps`, `?settings=skills|connectors|plugins` and the chat customize
  route all open the Plugins entry on the kind they name. The hash adds one segment,
  `/directory`, for the directory view.
- **D-2026-12-09-08 The web settings window is 1024 px wide at most.** Same height rule as before,
  shrinking with the viewport; the rail stays 220 px and the content column grows from 672 to
  736 px. The shared shell takes the size as an opt-in prop, so the desktop renderer's modal keeps
  its current size until it opts in.
- **D-2026-12-09-09 Settings search keeps finding them.** The Plugins entry carries the words that
  used to find Skills and Connectors (skills, connectors, MCP, integrations, apps, marketplace).
  The nav "Beta" label moves from the entry to the plugin rows, because the entry now holds things
  that are generally available.

- **D-2026-12-09-14 The web Settings rail has twelve entries in three groups, and a Help link.**
  The rail was twenty entries and scrolled at 1440 by 900, with its first entries sliding under the
  search field. It is now three groups, set apart by a gap, wide rail and narrow strip alike, and not by a line or a printed heading: Account, Billing, Usage; General,
  Personalization, Capabilities, Notifications, Privacy, Wellbeing; Workspace, Plugins, Slack app.
  Each group has a name (Account and billing, Settings, Workspace and add-ons) that is kept for
  assistive technology and for anything that lists the groups, and is not printed in the browser.
  Workspace is always listed, so the rail is twelve rows; it is not hidden for any account. Help is a
  link under the rail, not an entry. A merged entry is one scrolling pane that stacks the existing
  section components unchanged, each under a heading with the name it had as an entry, in this
  order: Account holds Account and Security; Billing holds Billing and Referrals; General holds
  General, Appearance and Keyboard; Capabilities holds Capabilities and Voice; Privacy holds Privacy
  and Safety; Wellbeing holds Time and focus and Reflect. Usage, Personalization, Notifications,
  Workspace, Plugins and the Slack app are unchanged. Wellbeing has its own key, so the desktop
  renderer's Time and focus entry keeps its name. Every old address (`/settings/<old>`,
  `#settings/<old>`, `?settings=<old>`, and the links inside the product) opens the entry that holds
  it and scrolls to that section's heading, and a field or section found by Settings search, in any
  language, opens its entry at that section. Referrals and Reflect, which create or build something
  when they open, wait behind a button until the person asks for them or addresses them by name. A
  link to a section of the pane already open only scrolls, and does not ask to discard its edits. The
  rail fits without scrolling in a browser viewport 764 px high or more, from the shell's own row
  sizes; in a shorter window the entries scroll and Help stays in view. In the desktop shell every group is named on screen, because the
  web's General and the shell's General share a rail. The shared `packages/ui` rail is unchanged
  for the desktop renderer; the grouping lives in the web navigation layer and the shell gained only
  an optional slot under the rail for the Help link and an optional hidden group name.

## Not changed

- Mobile keeps its Customize hub with separate Plugins, Skills and Connectors screens, and the VS
  Code settings webview keeps its Plugins, MCPs and Skills tabs. Both are separate navigation
  structures in their own files, so aligning them is a follow-up, not part of this change. Mobile also still titles skills by their slug. The Chrome
  extension options page has no skills or connectors. The desktop renderer's cloud settings modal
  still shows the Customize group and the unmerged entries, because it reads the shared navigation
  constant that this change leaves alone.
- `/plugins`, `/plugins/<id>` and `/connectors/mcp-directory` stay public pages for visitors who are
  not signed in.

## Fixes made in the same files

- The public MCP directory pages no longer tell a signed-in visitor to sign in, and no longer say
  "0 connectors indexed so far" when no record is indexed: they say the index is being built. This is
  a wording fix. The page still lists only what the registry index holds, which is separate from the
  connectors the in-product list shows, so an empty index still shows no connectors there.
- The skills list is no longer a table of slash names with an empty "Last updated" column: each row
  shows the skill's title, its kind and publisher, and a switch where the skill can be turned off, and
  no date column is shown. The directory cards and detail header show the title and a one-line
  summary of the instruction the model reads.
- `/settings/<section>` for a section that exists only on the desktop shell opens Settings on
  General; a name that is no section anywhere keeps the not-found page.
- Settings > General: the follow-ups switch is labelled "Suggest follow-ups after web searches",
  which is what it does.
- Settings > Keyboard (now a section of General) lists the command palette shortcut, read-only, because it cannot be turned off
  or rebound.
- The Security section used Title Case for "Security Settings", "Save Security Settings" and
  "Change Password"; it now uses the sentence case of the rest of Settings.
