# Settings window: open, move, search and links

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-26

The settings window of the web app: how it opens and closes, its list at the left, its search, and the addresses that open one part of it. What each part does is in the other files of `settings/` and in the billing and usage files.

## Covers

- `dialog:web/web-settings`
- `dialog:web/settings`
- `panel:web/settings-section-link`
- `panel:web/stacked-settings-pane`
- `panel:web/settings-preference-row`
- `panel:web/sign-in-again`
- `web:/settings`
- `web:/settings/[section]`
- `web:/settings/general`
- `web:/settings/privacy`
- `web:/settings/billing`
- `web:/settings/usage`
- `web:/settings/capabilities`
- `web:/settings/notifications`
- `web:/settings/voice`
- `web:/settings/safety`
- `web:/settings/reflect`
- `web:/settings/time-focus`
- `web:/settings/referrals`
- `web:/settings/archived`
- `web:/settings/deleted-chats`
- `web:/settings/shared-links`

## Flow SET-WIN-01: Open the window, move through it and close it

Covers: `dialog:web/web-settings`, `dialog:web/settings`, `panel:web/settings-section-link`, `panel:web/stacked-settings-pane`, `panel:web/settings-preference-row`, `panel:web/sign-in-again`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat`, signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: "Send with Enter" is on. Break reminder under "Wellbeing" is "Off".
- Anchors: the account button (your name) at the bottom of the sidebar; after step 2 a window titled "Settings" with a box "Search" at its top left and an x at its top right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the account button at the bottom of the sidebar | A menu with "Settings" | 2 s |
| 2 | Click "Settings" | A window "Settings" over the page, the part "General" at the right, and the address ends in `#settings/general` | 5 s |
| 3 | Look at the list on the left | "Account", "Billing", "Usage", a gap, "General", "Personalization", "Capabilities", "Notifications", "Privacy", "Wellbeing", a gap, "Workspace", "Plugins", "Slack app", and "Help" under the list | 3 s |
| 4 | Look at the right side | Three parts under one another with the headings "General", "Appearance" and "Keyboard" | 3 s |
| 5 | Click "Account" | The parts "Account" and "Security", and the address ends in `#settings/account` | 5 s |
| 6 | Click "Billing" | The part "Billing" and under it "Referrals" with a button "Show Referrals" | 5 s |
| 7 | Click "Privacy" | The parts "Privacy" and "Safety" | 5 s |
| 8 | Click "Capabilities" | The parts "Capabilities" and "Voice" | 5 s |
| 9 | Click "Wellbeing" | The parts "Time and focus" and "Reflect", the second with a button "Show Reflect" | 5 s |
| 10 | Click "Help" | "Documentation, support, and service status." with links "Documentation", "Help center", "Contact support", "Release notes", "System status" and "Legal", and a button "Report a bug" that opens the feedback form with "Something is broken" chosen | 5 s |
| 11 | Click beside the window, on the dimmed page | Nothing happens; the window stays | 2 s |
| 12 | Click the x at the top right ("Close settings") | The window closes, the chat page is as before and the address no longer ends in `#settings/` | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Repeated press | Click the account button | The menu | 2 s |
| 14 | Repeated press | Rapid-click "Settings" | One window. One press of x later closes all of it | 5 s |
| 15 | Input limits | Click "Wellbeing" | "Time and focus" with "Break reminder" | 5 s |
| 16 | Input limits | Choose `30 minutes` in the list "Break reminder" | The line under the heading says "Unsaved changes" | 3 s |
| 17 | Input limits | Click "General" | A question "Discard unsaved changes?" with "Your time and focus changes have not been saved. If you leave now, they will be lost.", "Keep editing" and "Discard" | 2 s |
| 18 | Input limits | Click "Keep editing" | "Wellbeing" stays with 30 minutes | 2 s |
| 19 | Input limits | Press Escape | The same question | 2 s |
| 20 | Input limits | Click "Discard" | The window closes | 3 s |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Open `http://localhost:3000/chat#settings/usage` | The window opens on "Usage" with "Loading your usage" until the plan's usage is there (for `free`, "Upgrade for more models and features" with "Upgrade"), never a blank part or an error | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Error | Click "General" | The part "General" | 5 s |
| 25 | Error | Set up GATE-FAIL-ONCE | The gate's page says "Network gate: One server error" | 2 s |
| 26 | Error | Click the switch "Send with Enter" | The switch moves, and soon a red line "The network gate answered instead of the server. This device keeps your choice." with "Retry" shows under "Preferences" | 20 s |
| 27 | Error | Click "Retry" | The red line is gone | 10 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 29 | Offline | Click the switch "Send with Enter" | The switch moves and stays, and a red line "You appear to be offline. Check your connection. This device keeps your choice." with "Retry" shows under "Preferences" | 20 s |
| 30 | Offline | Set up BROWSER-ONLINE | The window stays, and within a few seconds the red line is gone: the change was sent by itself | 2 s |
| 31 | Refresh | Reload | The window opens again on "General" with "Send with Enter" on | 15 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 33 | Session ends while idle | Click "Account" | "Account" and "Security" open in the window; the page does not go to sign-in by itself | 15 s |
| 34 | Session ends while idle | Click "General" | The part "General" | 5 s |
| 35 | Session ends while idle | Click the switch "Send with Enter" | A red line "Your session has expired. Sign in again to continue." with the underlined link "Sign in again" beside it, and no "Retry": sending again cannot work now | 20 s |
| 36 | Session ends while idle | Click "Sign in again" | The sign-in page | 15 s |
| 37 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 38 | Session ends mid-action | Open `http://localhost:3000/chat#settings/wellbeing` | "Time and focus" | 10 s |
| 39 | Session ends mid-action | Choose `30 minutes` in the list "Break reminder" | "Unsaved changes" | 3 s |
| 40 | Session ends mid-action | Set up SESSION-REVOKED | The first browser still shows the choice | 5 s |
| 41 | Session ends mid-action | Click the button "Save changes" | The line "Save failed: Your session has expired. Sign in again to continue.", never "Saved" | 15 s |
| 42 | Session ends mid-action | Reload | The browser asks whether to leave the page because changes may not be saved | 3 s |
| 43 | Session ends mid-action | Click the browser's button that reloads | The sign-in page | 15 s |
| 44 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 45 | Empty | Open `http://localhost:3000/chat#settings/wellbeing` | "Break reminder" says "Off" | 10 s |

### Pass

Every entry of the list opened its parts, the window closed only by the x or Escape, an unsaved change was never lost without the question, and a choice that did not reach the account said so.

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the second browser and the second tab.
2. Turn "Send with Enter" on and check that "Break reminder" is "Off".

## Flow SET-WIN-02: Find a setting with the search box

Covers: `dialog:web/settings`, `dialog:web/web-settings`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat#settings/general`, signed in as `free`, window 1280 by 800, gate on Normal.
- State: the window is open on "General".
- Anchors: the box with the grey word "Search" (read aloud as "Search settings") under the title "Settings"; the list below it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the box "Search" | The cursor is in it | 1 s |
| 2 | Type `security` | "Account" stays, with "Security" under its name, and "Notifications", with "Security alerts" | 2 s |
| 3 | Click "Account" | The right side scrolls to the heading "Security"; the title "Settings" and the x stay in place at the top | 5 s |
| 4 | Clear the box "Search" | The whole list is back | 2 s |
| 5 | Type `dark` | "General" stays, with "Theme" under it | 2 s |
| 6 | Click "General" | The window scrolls to "Theme" and it is marked as the current control | 5 s |
| 7 | Clear the box "Search" | The whole list is back | 2 s |
| 8 | Type `mcp` | "Plugins" stays, with "Connectors" under it | 2 s |
| 9 | Click "Plugins" | The part "Plugins" opens on connectors | 5 s |
| 10 | Clear the box "Search" | The whole list is back | 2 s |
| 11 | Type `delete account` | "Account" stays, with "Delete account" under it | 2 s |
| 12 | Click "Account" | The window scrolls to the row "Delete account" | 5 s |
| 13 | Clear the box "Search" | The whole list is back | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 14 | Empty | Type `zzzz` | "No matches." and no entry. "Help" stays under the list | 2 s |
| 15 | Input limits | Clear the box "Search" | The list is back | 2 s |
| 16 | Input limits | Type one space | The whole list stays | 2 s |
| 17 | Input limits | Type `<b>😀 سلام` | The text stands as typed and "No matches." shows | 2 s |
| 18 | Input limits | Clear the box "Search" | The list is back | 2 s |
| 19 | Input limits | Paste 500 letters `a` | The box takes all of them, the window does not grow and "No matches." shows | 3 s |
| 20 | Repeated press | Clear the box "Search" | The list is back | 2 s |
| 21 | Repeated press | Type `voice` | "General" with "Read-aloud voice", "Capabilities" with "Voice" and "Privacy" with "Use my voice" | 2 s |
| 22 | Repeated press | Rapid-click "Capabilities" | The part "Capabilities" shows once, scrolled to "Voice" | 5 s |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Type `x` in the box "Search" | The list answers at once, without waiting for the server | 2 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 27 | Error | Clear the box "Search" | The list is back; searching needs no server | 2 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The window stays | 2 s |
| 30 | Offline | Type `usage` | "Usage", and "Notifications" with "Usage" under it | 2 s |
| 31 | Offline | Set up BROWSER-ONLINE | The window stays | 2 s |
| 32 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 33 | Session ends while idle | Click "Usage" | "Usage" opens in the window; the page does not go to sign-in by itself | 15 s |
| 34 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 35 | Session ends mid-action | Open `http://localhost:3000/chat#settings/general` | The window with an empty search box | 10 s |
| 36 | Refresh | Type `dark` in the box "Search" | "General" with "Theme" | 2 s |
| 37 | Refresh | Reload | The window with an empty search box and the whole list | 15 s |

### Pass

Every search word found the entry that holds it, choosing a result brought the named thing into view, and a word with no match said "No matches.".

### Fail

Take a screenshot of the whole window, and write the step number, the words you saw, the words you typed, the account and the window size.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, and close the window with Escape.

## Flow SET-WIN-03: Addresses that open one part

Covers: `web:/settings`, `web:/settings/[section]`, `web:/settings/general`, `web:/settings/privacy`, `web:/settings/billing`, `web:/settings/usage`, `web:/settings/capabilities`, `web:/settings/notifications`, `web:/settings/voice`, `web:/settings/safety`, `web:/settings/reflect`, `web:/settings/time-focus`, `web:/settings/referrals`, `web:/settings/archived`, `web:/settings/deleted-chats`, `web:/settings/shared-links`, `panel:web/stacked-settings-pane`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `free` on `http://localhost:3000/chat`, window 1280 by 800, gate on Normal.
- State: no settings window is open.
- Anchors: for every address the chat page with the "Settings" window over it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings` | The window on "General" | 10 s |
| 2 | Open `http://localhost:3000/settings/general` | The window on "General" | 10 s |
| 3 | Open `http://localhost:3000/settings/privacy` | "Privacy" and "Safety", at the top | 10 s |
| 4 | Open `http://localhost:3000/settings/safety` | The same two parts, scrolled to "Safety" | 10 s |
| 5 | Open `http://localhost:3000/settings/billing` | "Billing" | 10 s |
| 6 | Open `http://localhost:3000/settings/referrals` | "Billing", scrolled to "Referrals", which is already shown | 10 s |
| 7 | Open `http://localhost:3000/settings/usage` | The window on "Usage" | 10 s |
| 8 | Open `http://localhost:3000/settings/capabilities` | "Capabilities" | 10 s |
| 9 | Open `http://localhost:3000/settings/voice` | "Capabilities", scrolled to "Voice" | 10 s |
| 10 | Open `http://localhost:3000/settings/notifications` | "Notifications" | 10 s |
| 11 | Open `http://localhost:3000/settings/time-focus` | "Wellbeing", at "Time and focus" | 10 s |
| 12 | Open `http://localhost:3000/settings/reflect` | "Wellbeing", at "Reflect", which is already shown | 10 s |
| 13 | Open `http://localhost:3000/settings/archived` | The part with archived chats; no entry of the list is marked | 10 s |
| 14 | Open `http://localhost:3000/settings/deleted-chats` | The part with recently deleted chats | 10 s |
| 15 | Open `http://localhost:3000/settings/shared-links` | The part with shared links | 10 s |
| 16 | Open `http://localhost:3000/settings/memory` | The window on "Personalization" | 10 s |
| 17 | Open `http://localhost:3000/settings/developer` | The window on "General", because that part is only in AGI Desktop | 10 s |
| 18 | Open `http://localhost:3000/settings/nonsense` | A page headed "That page is not here.", no window | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 19 | Input limits | Open `http://localhost:3000/chat#settings/zzz` | The chat page and no window | 10 s |
| 20 | Input limits | Open `http://localhost:3000/chat?settings=%3Cb%3E` | The chat page and no window, no error | 10 s |
| 21 | Refresh | Open `http://localhost:3000/settings/usage` | The window on "Usage" | 10 s |
| 22 | Refresh | Reload | The window on "Usage" again | 15 s |
| 23 | Repeated press | Press Escape | The window closes | 3 s |
| 24 | Repeated press | Go back | The page before, with no second copy of the window | 10 s |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Open `http://localhost:3000/settings/billing` | The chat page or its loading state, then the window on "Billing"; never an error page | 40 s |
| 27 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 29 | Error | Open `http://localhost:3000/settings/billing` | The window opens on "Billing", not an error page; what needs the server says that it could not load | 30 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The page stays | 2 s |
| 32 | Offline | Click "Privacy" | "Privacy" opens in the window | 15 s |
| 33 | Offline | Set up BROWSER-ONLINE | The page stays | 2 s |
| 34 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows the window | 5 s |
| 35 | Session ends while idle | Open `http://localhost:3000/settings/privacy` | The sign-in page | 15 s |
| 36 | Session ends mid-action | Set up SIGN-IN free | A signed-in chat page | 20 s |
| 37 | Session ends mid-action | Open `http://localhost:3000/settings/privacy` | "Privacy" | 10 s |
| 38 | Empty | Set up SIGN-IN new | The chat page of an account that never did anything | 30 s |
| 39 | Empty | Open `http://localhost:3000/settings/archived` | The part says that there is nothing archived | 10 s |

### Pass

Each address opened the named part, an address of a part that is only in Desktop opened "General", and a name that is nothing opened no window.

### Fail

Take a screenshot of the whole window, and write the step number, the address, the words you saw and the account.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Sign out of `new`.

## Needs more than this Mac

| What | Why it cannot run here |
| --- | --- |
| The window's own forms for connectors: "Connect your first tool", "Add custom connector", "Connect remote MCP server", "Name" with grey words "My connector", "Token is encrypted before storage", "https://example.com/mcp", "MCP server JSON config" with `{ "url": "https://example.com/mcp" }`, "Parse & fill in fields below", "Advanced settings", "Cancel", "Add", "Adding…", "Back", "Learn more", "documentation" links | Connectors are not released, so no button opens the form. BLOCKED |
| Lists of connectors the shared window can draw: "Search connectors", "Search connectors…", "All", "Connected", "Not connected", "Connect", "Connecting…", "Reconnect", "Disconnect", "Disconnecting…", "Browse connectors", the badge "9+", "Try again" | In the browser "Plugins" draws its own list; `plugins/` and `connectors/` files test it. A connected account is needed for the rest. BLOCKED |
| Lists of skills and plugins the shared window can draw: "Search skills", "Search skills…", "New skill", "Edit", "Delete", "Search plugins", "Search plugins…", "Retry", "Enable", "Disable", "Remove", "Add marketplace", "Upload plugin" | The browser draws the "Plugins" part itself. BLOCKED here |
| "Memory", "Security", "Connectors", "Skills" as separate entries of the list | The browser folds them into "Personalization", "Account" and "Plugins"; a list with them shows in no surface of this file |
| "Desktop app" group, "Computer use", "Browser", "Developer", "Storage" | Only in AGI Desktop; see the desktop files |
