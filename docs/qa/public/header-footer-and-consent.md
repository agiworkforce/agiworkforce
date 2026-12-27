# Public header, footer and cookie choices

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

What every public page shares: the header and its menus, search, the light and dark switch, the phone menu, the cookie bar, the footer and the old addresses that move you on. Nobody is signed in unless a step says so. The pages themselves are in the other files of `public/`; the contact band and the Enterprise dialog in public/contact-band-and-enterprise.md, and every address of the sitemap in public/every-page.md.

## Covers

- `panel:web/site-header`, `panel:web/site-nav`, `panel:web/action`, `panel:web/theme-switch`, `panel:web/site-find`, `menu:web/site`, `dialog:web/cookie-consent`, `panel:web/cookie-preferences-trigger`, `panel:web/site-footer`, `web:/cookies`, `panel:web/marketing-landing`, `panel:web/fold`, `panel:web/box`, `panel:web/copy-line`
- `panel:web/signed-out-surface`, `panel:web/policy-versions-link`, `panel:web/archived-policy-body`, `redirect:web/cowork`, `redirect:web/chats`, `redirect:web/chat-multi`, `redirect:web/projects`, `redirect:web/projects/:id`, `redirect:web/library`, `redirect:web/schedules`, `redirect:web/sites`, `redirect:web/sites/:token`, `redirect:web/customize`, `redirect:web/terms-of-service`
- `redirect:web/privacy-policy`, `redirect:web/cookie-policy`, `redirect:web/aup`, `redirect:web/acceptable-use-policy`, `redirect:web/register`, `redirect:web/sign-up`, `redirect:web/sign-in`, `redirect:web/auth/login`, `redirect:web/forgot-password`, `redirect:web/downloads`, `redirect:web/documentation`, `redirect:web/api-reference`, `redirect:web/marketplace`, `redirect:web/features/ai-skills`
- `redirect:web/use-cases/consulting-businesses`, `redirect:web/use-cases/it-service-providers`, `redirect:web/user`, `redirect:web/settings/skills`, `redirect:web/connectors/new`, `redirect:web/resources`, `redirect:web/ai-skills`, `redirect:web/changelog`, `redirect:web/solutions`, `redirect:web/business`, `redirect:web/features/plugins`, `redirect:web/community`

## Flow PUBLIC-HEADER-01: Use the menus at the top

Covers: `panel:web/site-header`, `panel:web/site-nav`, `panel:web/action`, `panel:web/theme-switch`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/` in a new private window (account `none`), 1280 by 800, gate on Normal.
- State: The cookie bar was answered with "Necessary only".
- Anchors: At the top: the AGI mark (read aloud "AGIWORKFORCE") at the left; "Products", "Solutions", "Resources", "Pricing"; at the right "Search" with "⌘K", a moon or sun button, "Contact sales", "Sign in" and a dark button "Try chat".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Hover "Products" | A panel drops, where "AGI Desktop" reads "The macOS app, coming soon" and "AGI Mobile" "The iPhone and Android app, coming soon". It lists "AGI Chat", "AGI CLI", "AGI Code for VS Code", "AGI Extension", "AGI Desktop", "AGI Mobile", "Features", "AGI Code", "AI models" and "Downloads", each with one grey line | 2 s |
| 2 | Hover "Solutions" | The same panel now shows "Teams", "Enterprise", "Bring your own key", "Local models", "Compare AI apps" and at the foot "All use cases" with an arrow | 2 s |
| 3 | Hover "Resources" | The panel shows "Documentation", "Help center", "API", "Integrations", "MCP directory", "API cost calculator", "Blog", "Release notes", "About", "Trust center", "Security", "Contact" | 2 s |
| 4 | Press Escape | The panel closes | 1 s |
| 5 | Click "Resources" | The panel opens again | 2 s |
| 6 | Click "Help center" | The help page opens, the panel closes and "Resources" is marked as the current group | 8 s |
| 7 | Click "Pricing" | The pricing page opens and "Pricing" is marked | 8 s |
| 8 | Scroll down one screen | The header stays at the top and gets a line or ground under it | 2 s |
| 9 | Click the AGI mark, top left | The home page opens | 8 s |
| 10 | Click "Contact sales" | The contact sales page opens | 8 s |
| 11 | Click "Try chat" | The sign-in page opens, with an address that holds "redirectTo" | 8 s |
| 12 | Go back | The home page is shown again | 8 s |
| 13 | Click the moon button ("Switch to dark mode") | The whole page turns dark and the button becomes a sun ("Switch to light mode") | 2 s |
| 14 | Reload | Still dark, with no white flash longer than a blink | 10 s |
| 15 | Click the sun button ("Switch to light mode") | The page turns light and the button is a moon | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 16 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 17 | Loading | Open `http://localhost:3000/pricing` | The page arrives slowly but never shows an error; the header words do not jump once drawn | 40 s |
| 18 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Repeated press | Rapid-click "Products" | The panel is either open or closed, drawn once, never two panels | 2 s |
| 20 | Session ends while idle | Set up SIGN-IN free | The account is signed in | 30 s |
| 21 | Session ends while idle | Open `http://localhost:3000/pricing` | The header shows "Open chat" and no "Sign in" or "Try chat" | 10 s |
| 22 | Session ends while idle | Set up SESSION-REVOKED | This window still shows "Open chat" | 5 s |
| 23 | Session ends while idle | Reload | The header shows "Sign in" and "Try chat", or still "Open chat" whose press leads to sign-in. Write which | 10 s |
| 24 | Session ends mid-action | Look | The header holds no typed words or unsaved work, so a session that ends while a menu is open can lose nothing; the menu links keep working | 2 s |
| 25 | Input limits | Look | The menus take no text; every name in the three panels is whole and none runs over the next | 2 s |
| 26 | Empty | Look | No panel is ever empty: each of the three groups lists its links as above | 2 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 28 | Error | Click "Pricing" | The pricing page opens as usual: the gate refuses only requests for data, not pages | 15 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 31 | Offline | Set up BROWSER-ONLINE | The tab is online again and the page is unchanged | 3 s |
| 32 | Refresh | Reload | Same page, header as before, all panels closed | 10 s |

### Pass

Every name in the three panels and every button at the right leads where its words say, and a signed-out visitor never sees "Open chat".

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Close the private window.

## Flow PUBLIC-HEADER-02: Search the site

Covers: `panel:web/site-find`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/` in a new private window, 1280 by 800, gate on Normal.
- State: The cookie bar was answered.
- Anchors: "Search" with a magnifier and "⌘K" near the top right. Its cross reads "Esc, close search" aloud.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Search" | A window titled for screen readers "Search this site" opens over the page; a field with the grey words "Find a page or ask a question" has the cursor; "Esc" at its right | 2 s |
| 2 | Look | Seven lines: "Features", "Pricing", "AI models", "AGI CLI", "Enterprise", "Documentation", "Help center", each with one sentence and a group name such as "Product"; the first line is highlighted; at the foot "opens the highlighted line" | 2 s |
| 3 | Press Down arrow | The highlight moves to "Pricing" | 1 s |
| 4 | Type `price` | The list narrows; its last line is "Ask in chat" with "price" under it | 2 s |
| 5 | Press Return | The window closes and the highlighted page opens | 8 s |
| 6 | Press Command K | The search window opens again with an empty field | 2 s |
| 7 | Press Command K | The search window closes | 2 s |
| 8 | Type `zzqxv` | The only line is "Ask in chat" with "zzqxv" | 2 s |
| 9 | Click "Ask in chat" | The window closes and the sign-in page or the chat opens. Write which; in the chat the message box holds "zzqxv" and nothing is sent | 10 s |
| 10 | Go back | The page you searched from is shown | 10 s |
| 11 | Click "Search" | The window opens with an empty field | 2 s |
| 12 | Click "Esc" | The window closes | 1 s |
| 13 | Click "Search" | The window opens | 2 s |
| 14 | Click the dark area outside the window | The window closes | 1 s |
| 15 | Look | The key label beside "Search" reads "⌘K" on this Mac; on Windows or Linux the same place reads "Ctrl K" | 2 s |
| 16 | Open `http://localhost:3000/docs` | The documentation home | 15 s |
| 17 | Press Command K | The window "Search documentation" opens, not "Search this site" | 3 s |
| 18 | Press Escape | The window closes | 2 s |
| 19 | Open `http://localhost:3000/` | The home page | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Click "Search" | The field opens at once; the lines may come a moment later, never an error | 20 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Press Escape | The search window is closed | 1 s |
| 24 | Repeated press | Rapid-click "Search" | One search window, one dimmed layer; one Escape closes it | 2 s |
| 25 | Session ends mid-action | Look | Search uses no account, so a session that ends while you type changes nothing | 2 s |
| 26 | Session ends while idle | Look | Search needs no account, so no session can end it: it lists the same pages signed out | 2 s |
| 27 | Input limits | Type `   ` | Spaces alone keep the seven starting lines and add no "Ask in chat" | 1 s |
| 28 | Input limits | Paste `<b>7 😀 سلام` | The characters stand as typed under "Ask in chat"; nothing is bold | 2 s |
| 29 | Empty | Look | With a word nothing matches there is still the "Ask in chat" line, never an empty box | 2 s |
| 30 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 31 | Error | Press Return | The highlighted page opens as usual: search and pages ask for no data | 15 s |
| 32 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 34 | Offline | Type `docs` | The list still narrows: the lines are worked out in the page | 2 s |
| 35 | Offline | Set up BROWSER-ONLINE | The tab is online again | 3 s |
| 36 | Refresh | Reload | The search window is closed; opening it again shows an empty field | 10 s |
| 37 | Offline | Close the private window | The window is gone | 2 s |
| 38 | Offline | Open `http://localhost:3000/` in a new private window | The home page; search has not been opened yet | 15 s |
| 39 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 40 | Offline | Click "Search" | The window opens with no page lines and "The list of pages did not load. Check your connection and open search again." | 10 s |
| 41 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 42 | Offline | Press Escape | The window closes | 2 s |
| 43 | Offline | Click "Search" | The seven starting lines show and the sentence is gone; if they do not, reload, and write that you had to | 10 s |

### Pass

The list answers what is typed, Return and a press open the highlighted line, and Escape, "Esc", ⌘K and a press outside all close it.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, then close the private window.

## Flow PUBLIC-HEADER-04: The menu on a narrow screen

Covers: `menu:web/site`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/` in a new private window, 390 by 844 (Set up PHONE-WIDTH).
- State: The cookie bar was answered.
- Anchors: The AGI mark at the left; at the right "Search" (magnifier), the moon or sun, "Sign in" may be hidden, "Try chat", and a button with two lines ("Menu").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the two-line button ("Menu") | A sheet slides in from the right, titled "Menu", with "Products", "Solutions", "Resources" (each with a plus), "Pricing", "Contact sales"; at the foot "Try chat", "Sign in" and the theme button | 3 s |
| 2 | Click "Products" | It opens in place and lists the ten product links | 2 s |
| 3 | Click "Solutions" | "Products" closes; "Solutions" lists five links and "All use cases" | 2 s |
| 4 | Click "Resources" | Twelve links show, and the sheet scrolls if they do not fit | 2 s |
| 5 | Click the theme button at the foot | The sheet and the page change colour together | 2 s |
| 6 | Press Escape | The sheet closes | 2 s |
| 7 | Click the two-line button ("Menu") | The sheet opens again | 3 s |
| 8 | Click "Pricing" | The pricing page opens; note whether the sheet closes by itself | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 10 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 11 | Repeated press | Rapid-click the two-line button | One sheet, or closed again; never two sheets or a page left dimmed with no sheet | 3 s |
| 12 | Session ends while idle | Set up SIGN-IN free | The account is signed in | 30 s |
| 13 | Session ends mid-action | Look | The menu holds no typed work, so a session ending while it is open loses nothing | 2 s |
| 14 | Input limits | Look | No field in the menu; long names such as "Bring your own key" stay on screen | 2 s |
| 15 | Empty | Look | Every group opens to a list; none is empty | 2 s |
| 16 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 17 | Error | Click a link in the menu | That page opens as usual | 15 s |
| 18 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 19 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 20 | Offline | Click the two-line button ("Menu") | The sheet opens | 3 s |
| 21 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 22 | Refresh | Reload | The sheet is closed | 10 s |

### Pass

Everything the wide header offers is reachable from the sheet, and it closes by Escape.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set the window back to 1280 by 800 and close the private window.

## Flow PUBLIC-CONSENT-01: Answer the cookie bar and change the choice later

Covers: `dialog:web/cookie-consent`, `panel:web/cookie-preferences-trigger`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, `http://localhost:3000/pricing`.
- State: No cookie choice is stored (a new private window has none). Global Privacy Control is off.
- Anchors: The dialog's analytics switch is read aloud "Analytics cookies". About a second after load, a small card at the bottom: "Analytics is opt-in. We set no advertising cookies.", the link "Cookie policy", buttons "Necessary only" and "Allow analytics", a sliders button ("Customise") and a cross ("Close and reject non-essential cookies").

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The card is at the bottom and covers no words: the page can scroll past it | 5 s |
| 2 | Click "Cookie policy" | The cookie policy opens in a new tab; the card stays in the first tab | 8 s |
| 3 | Close the new tab | The pricing page with the card | 3 s |
| 4 | Click "Necessary only" | The card slides away | 2 s |
| 5 | Reload | No card comes back after five seconds | 10 s |
| 6 | Open `http://localhost:3000/pricing` in a new private window | The card shows again | 10 s |
| 7 | Click "Allow analytics" | The card goes and does not return | 2 s |
| 8 | Open `http://localhost:3000/pricing` in another new private window | The card shows | 10 s |
| 9 | Click the cross at the right of the card | The card goes; this counts as "Necessary only" | 2 s |
| 10 | Click "Cookie preferences" | Dialog "Cookie preferences": "These are the only cookie categories this site uses." with the link "cookie policy"; "Necessary" with a switch on and greyed; "Analytics" with a switch off; "Cancel" and "Save preferences" | 3 s |
| 11 | Click the greyed "Necessary" switch | It stays on | 1 s |
| 12 | Click the "Analytics" switch | It turns on | 1 s |
| 13 | Click "Cancel" | The dialog closes | 2 s |
| 14 | Click "Cookie preferences" | The "Analytics" switch is off again: nothing was saved | 3 s |
| 15 | Click the "Analytics" switch | It turns on | 1 s |
| 16 | Click "Save preferences" | The dialog closes | 2 s |
| 17 | Reload | The page returns with no card | 10 s |
| 18 | Click "Cookie preferences" | "Analytics" is on | 3 s |
| 19 | Click the "Analytics" switch | It turns off | 1 s |
| 20 | Click "Save preferences" | The dialog closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Reload | The page is drawn first and no card comes after five seconds | 10 s |
| 22 | Repeated press | Open `http://localhost:3000/pricing` in a second new private window | The card shows | 10 s |
| 23 | Repeated press | Rapid-click "Allow analytics" | The card goes once; no error, no second card | 3 s |
| 24 | Session ends while idle | Set up SIGN-IN free | The account signs in; a choice saved to the account may hide the card. A choice made before signing in is saved to an account that had none: "Product analytics" in Settings, Privacy says the same. "Allow analytics" pressed while signed out never turns on an account that had it off | 30 s |
| 25 | Session ends while idle | Set up SESSION-REVOKED | This window is unchanged: the choice stays in the browser | 5 s |
| 26 | Session ends mid-action | Look | The choice is written in the browser on the press, so a session ending cannot undo it | 2 s |
| 27 | Input limits | Look | The card takes no text: four buttons and one link | 2 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 29 | Error | Click "Necessary only" | The card goes; the choice does not depend on the server | 3 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Error | Click "Cookie preferences" | The dialog opens | 3 s |
| 32 | Error | Click "Save preferences" | It closes. If a bar says "Your cookie choice applies to this page but could not be saved on this device." with "Retry saving", write it | 3 s |
| 33 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 34 | Offline | Click "Cookie preferences" | The dialog opens | 3 s |
| 35 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 36 | Refresh | Reload | The card does not return | 10 s |
| 37 | Session ends mid-action | Click "Cookie preferences" | The dialog opens | 3 s |
| 38 | Empty | Press Escape | The dialog closes and, reopened, shows the last saved choice, never an empty one | 2 s |

### Pass

The card appears only with no stored choice, each of its ways out removes it for good, and analytics is on only after "Allow analytics" or the switch.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close every private window.

## Flow PUBLIC-FOOTER-01: Footer, skip link and cookie policy

Covers: `panel:web/site-footer`, `web:/cookies`, `panel:web/marketing-landing`, `panel:web/fold`, `panel:web/box`, `panel:web/copy-line`, `panel:web/signed-out-surface`, `panel:web/policy-versions-link`, `panel:web/archived-policy-body`, `redirect:web/cowork`, `redirect:web/chats`, `redirect:web/chat-multi`, `redirect:web/projects`, `redirect:web/projects/:id`, `redirect:web/library`, `redirect:web/schedules`, `redirect:web/sites`, `redirect:web/sites/:token`, `redirect:web/customize`, `redirect:web/terms-of-service`, `redirect:web/privacy-policy`, `redirect:web/cookie-policy`, `redirect:web/aup`, `redirect:web/acceptable-use-policy`, `redirect:web/register`, `redirect:web/sign-up`, `redirect:web/sign-in`, `redirect:web/auth/login`, `redirect:web/forgot-password`, `redirect:web/downloads`, `redirect:web/documentation`, `redirect:web/api-reference`, `redirect:web/marketplace`, `redirect:web/features/ai-skills`, `redirect:web/use-cases/consulting-businesses`, `redirect:web/use-cases/it-service-providers`, `redirect:web/user`, `redirect:web/settings/skills`, `redirect:web/connectors/new`, `redirect:web/resources`, `redirect:web/ai-skills`, `redirect:web/changelog`, `redirect:web/solutions`, `redirect:web/business`, `redirect:web/features/plugins`, `redirect:web/community`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/` in a private window, 1280 by 800, cookie bar answered.
- State: The page end repeats the AGI mark, read aloud "AGIWORKFORCE".
- Anchors: At the page's end a dark footer: five columns "Product", "Apps", "Models", "Resources", "Company", then "©" with the current year and "AGI. Proprietary.", and a row of small links.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Press Tab | A button "Skip to main content" appears at the top left | 1 s |
| 2 | Press Return | The page moves past the header to its main part | 2 s |
| 3 | Scroll to the very end | Above the footer the company's name "AGI Workforce" across the full width; the AGI mark at the footer's top left | 5 s |
| 4 | Look | "Product" lists Features, Pricing, Compare AI apps, Teams, Enterprise, Use cases, Integrations; "Apps" lists Web, CLI, VS Code, Chrome, Desktop, Mobile, Download; "Models" lists AI models, API cost calculator, Bring your own key, Local models, Providers, AGI Code; "Resources" lists Docs, Help, FAQ, Blog, Skills, Release notes, Status; "Company" lists About, Press, Partners, Careers, Support, Contact | 8 s |
| 5 | Look | The bottom row: "Privacy choices", "Legal", "Privacy", "Terms", "Acceptable use", "Cookies", "Cookie preferences", "Security", "Trust centre", "Accessibility", "Sitemap"; beside it "©", the year of today in universal time, "AGI. Proprietary." | 3 s |
| 6 | Click "Cookies" | A page headed "Cookies." with "01 · Cookies we set." and a table of cookies | 8 s |
| 7 | Scroll to the last section | A link "privacy policy" in the text and the buttons "Privacy" and "Subprocessors" | 3 s |
| 8 | Click "Subprocessors" | The subprocessors page opens | 8 s |
| 9 | Open `http://localhost:3000/` | The home page | 8 s |
| 10 | Scroll to "Questions people ask first" | The first question is open and its answer links "about page" | 3 s |
| 11 | Click each other question in turn | Their answers link "AI models page", "pricing", "How to use your own key", "How local models work" and "Compare them side by side" | 10 s |
| 12 | Scroll to "You decide what it may do without asking" | Links "See tool permissions" and "Read the security model"; higher up "See every model, its limits and its price" | 3 s |
| 13 | Click "Read the security model" | The security page opens | 8 s |
| 14 | Open `http://localhost:3000/api-docs` | A box of code line with "Copy" | 10 s |
| 15 | Click that line | "Copied", then "Copy" again | 3 s |
| 16 | Open `http://localhost:3000/apps` | A signed-out page with "Create an account" | 10 s |
| 17 | Open `http://localhost:3000/terms` | A link "Previous versions" near the top, if an earlier version exists | 10 s |
| 18 | Click "Previous versions" | A list of dated versions; if there is no link, write BLOCKED | 8 s |
| 19 | Click an older date | That version's text with its own headings and lists | 8 s |
| 20 | Run `for p in cowork chats chat-multi projects projects/abc library schedules sites sites/abc customize terms-of-service privacy-policy cookie-policy aup acceptable-use-policy register sign-up sign-in auth/login forgot-password downloads documentation api-reference marketplace features/ai-skills use-cases/consulting-businesses use-cases/it-service-providers user settings/skills connectors/new resources ai-skills changelog solutions business features/plugins community; do curl -s -o /dev/null -w "$p %{http_code} %{redirect_url}\n" http://localhost:3000/$p; done` | One line for each old address, with the new one in this order: /agi-work, /chat, /chat, /chat/projects, /chat/projects/abc, /chat/library, /chat/schedules, /chat/sites, /chat/sites/abc, /chat/customize, /terms, /privacy, /cookies, /acceptable-use, /acceptable-use, /signup, /signup, /login, /login, /login, /download, /docs, /api-docs, /apps, /skills, /use-cases/consulting, /use-cases/it-providers, /settings, /skills, /connectors, /help, /skills, /release-notes, /use-cases, /teams, /plugins, /contact | 180 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 21 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 22 | Loading | Open `http://localhost:3000/cookies` | The page fills from the top with no error; the footer does not jump above the text once shown | 40 s |
| 23 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 24 | Repeated press | Double-click "Sitemap" in the footer | One sitemap page; one Back leaves it | 8 s |
| 25 | Session ends mid-action | Look | The footer holds no typed work, so a session ending loses nothing | 2 s |
| 26 | Session ends while idle | Look | Footer links need no account: they open for a visitor, as in this flow | 2 s |
| 27 | Input limits | Look | No field in the footer; at 390 wide the columns stack and nothing is cut off | 3 s |
| 28 | Empty | Look | No column and no link row is empty | 2 s |
| 29 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 30 | Error | Click "Legal" | The legal page opens as usual | 15 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 32 | Offline | Click "Terms" | The browser's own page saying there is no internet, or the terms page if it was loaded ahead. Write which | 10 s |
| 33 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 34 | Refresh | Reload | The page you asked for loads | 10 s |

### Pass

Every footer link opens a page with a heading, and the skip link jumps past the header.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Close the private window.
