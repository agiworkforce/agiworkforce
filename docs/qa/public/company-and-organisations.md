# Company and organisation pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

About, founder, press, careers, partners, teams, enterprise, contact and contact sales. The drawn examples of the organisation pages are worked in public/organisation-examples.md. Nothing is sent to anyone: a button that opens the mail app is read, not pressed.

## Covers

- `web:/about`, `web:/founder`, `web:/press`, `web:/careers`, `web:/partners`, `web:/teams`, `web:/enterprise`, `web:/contact`, `web:/contact-sales`, `panel:web/maker-board`, `panel:web/write-to`, `panel:web/organisations-contents`, `panel:web/side-index`, `panel:web/article-contents`, `panel:web/rules`, `panel:web/boilerplate`, `panel:web/copy-text`, `panel:web/release-log`, `panel:web/savings-sum`, `panel:web/lost-window`, `panel:web/tell-us`, `panel:web/partner-application-form`, `panel:web/contact-draft`, `panel:web/sales-letter`

## Flow PUBLIC-COMPANY-01: Open every company page

Covers: `web:/about`, `web:/founder`, `web:/press`, `web:/careers`, `web:/partners`, `web:/teams`, `web:/enterprise`, `web:/contact`, `web:/contact-sales`, `panel:web/maker-board`, `panel:web/write-to`, `panel:web/organisations-contents`, `panel:web/side-index`, `panel:web/article-contents`, `panel:web/rules`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: One large heading under the header on each page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/about` | "About AGI Workforce", "See the full trust posture", "Siddhartha Nagula", "Try chat", "See the trust posture", "All release notes" | 20 s |
| 2 | Scroll through the page | A facts list with "Company", "Registered agent", "Ownership", "License", "Built with", "Surfaces", "Model catalog", "Trust modes", "Data policy", "Set in", "Compliance", and a board of model makers with "See every model and its price" | 10 s |
| 3 | Open `http://localhost:3000/founder` | "Siddhartha Nagula.", "contact@agiworkforce.com", links "About", "Press", "Trust" | 15 s |
| 4 | Open `http://localhost:3000/press` | "Company facts and press resources.", "Email the press contact", "See the trust posture", downloads "AGI mark: PNG, (width) &times; (height)" with a size in numbers and "Social card: PNG", "the pricing page", "Read about AGI" | 15 s |
| 5 | Look | Facts named "What it is", "Where inference runs", "Managed cloud status", "Model catalog", "Model access by plan", "Pricing posture", "Legal entity", "Registered agent", "Governing law", "Founder", "Ownership", "Press contact", and app states "Available now" or "Coming soon" | 5 s |
| 6 | Open `http://localhost:3000/careers` | "Founder-led, no open roles.", "Email us about working here", "Follow the release notes", and examples such as "Build an MCP server that reads our release calendar." with "Auto" | 15 s |
| 7 | Open `http://localhost:3000/partners` | "Partners", "Apply to partner", "Browse the plugin catalogue", a drawn terminal "agi mcp add tickets --url https://mcp.example.com", "Tool Approval", "Allow mcp__tickets__create_issue?", "[ y Yes ]", "[ n No ] [ s Allow Session ]", "Tell us about yours" | 15 s |
| 8 | Look | Choices "Email partnerships", "Contact sales", "Reseller pricing", "OEM / white label", "Partner directory" | 5 s |
| 9 | Open `http://localhost:3000/teams` | "An AI workspace your whole team can share", "Enterprise sales", "Start with " a number " seats", "Open the workspace console", a contents list at the side | 20 s |
| 10 | Click the last line of that list | The page scrolls to that part and marks it | 3 s |
| 11 | Open `http://localhost:3000/enterprise` | "Enterprise AI under your own controls", "Contact sales", "Read the dated trust ledger", "See what’s live" | 20 s |
| 12 | Open `http://localhost:3000/contact` | "Settings, Help", "Email contact@agiworkforce.com", "Contact sales", a choice of what it is about and "Write to contact@agiworkforce.com", and the headset button | 15 s |
| 13 | Open `http://localhost:3000/contact-sales` | "Talk to sales.", "contact@agiworkforce.com", "Email contact@agiworkforce.com", "See what Enterprise includes", "enterprise page" | 15 s |
| 14 | Open `http://localhost:3000/no-such-page` | A lost page with "Find a page or ask a question", "Ask in chat", "Go to the home page" and links "Features", "AI models", "Pricing", "Docs", "Help", "Contact us" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/press` | Heading first, then the facts; no error | 60 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Reload | One page | 15 s |
| 19 | Session ends while idle | Look | No account is needed: all pages opened signed out | 2 s |
| 20 | Session ends mid-action | Look | No page here holds unsaved work on a server | 2 s |
| 21 | Input limits | Open `http://localhost:3000/%3Cb%3E%F0%9F%98%80` | The lost page; no tag runs | 10 s |
| 22 | Empty | Look | Every heading has text under it | 3 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Open `http://localhost:3000/about` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 27 | Offline | Open `http://localhost:3000/teams` | The browser's own page saying there is no internet | 10 s |
| 28 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 29 | Refresh | Reload | The page is back | 15 s |

### Pass

Every address shows its heading and its own buttons, and an unknown address helps the visitor on.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-COMPANY-02: Work the press text, the release filter, the sum and the lost page

Covers: `panel:web/boilerplate`, `panel:web/copy-text`, `panel:web/release-log`, `panel:web/savings-sum`, `panel:web/lost-window`, `panel:web/tell-us`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/press` in a private window, 1280 by 800, cookie bar answered with "Necessary only", light theme, gate on Normal.
- State: Nothing is sent from these pages. Do not press a button that opens the mail app.
- Anchors: "Boilerplate in two lengths." with the choices "Short" and "Long" and a "Copy" button.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "Boilerplate in two lengths." | "Short" is picked and one paragraph beginning "AGI is an AI assistant designed to work across the web" shows | 15 s |
| 2 | Click "Long" | A longer paragraph beginning "AGI is an AI assistant and agent platform" replaces it | 2 s |
| 3 | Click "Copy" beside the choices | "Copied" for under two seconds, then "Copy"; "Blocked" means the browser refused | 3 s |
| 4 | Click "Short" | The short paragraph is back | 2 s |
| 5 | Open `http://localhost:3000/release-notes` | "Show changes to" with "Every app" picked and app names, and releases under month headings | 15 s |
| 6 | Click each app name in that row in turn | Only releases that touch that app stay, with their lines for it; month headings with none may remain. Write them | 30 s |
| 7 | Click a line that reads a number and "changes" | The release opens its lines by app | 3 s |
| 8 | Click "Every app" | Every release is back | 3 s |
| 9 | Open `http://localhost:3000/blog/multi-model-ai-vs-separate-subscriptions` | A box "Your own numbers" with four number fields | 15 s |
| 10 | Clear "Subscriptions you can cancel" | The field is empty and the sum counts it as zero | 3 s |
| 11 | Type `3` | The field reads 3 | 2 s |
| 12 | Clear "Each costs a month" | The field is empty | 2 s |
| 13 | Type `20` | The field reads 20 | 2 s |
| 14 | Clear "The plan that replaces them" | The field is empty | 2 s |
| 15 | Type `20` | "$40.00" with "less a month, or $480.00 over twelve months, before tax." | 3 s |
| 16 | Clear "Extra usage and storage" | The field is empty | 2 s |
| 17 | Type `100` | "$60.00" with "more a month, or $720.00 over twelve months, before tax." | 3 s |
| 18 | Open `http://localhost:3000/careers` | A drawn letter with "To" contact@agiworkforce.com, a "Subject" line and a box "What you are building" | 15 s |
| 19 | Type `QA building` in "What you are building" | The words are in the box; "Open in your mail app" is below and is not pressed | 3 s |
| 20 | Open `http://localhost:3000/pricing-old-page` | A drawn window with the address, a box "Find a page or ask a question", "Closest to that address" offering "Pricing", "Go to the home page" and "Features", "AI models", "Pricing", "Docs", "Help", "Contact us" | 15 s |
| 21 | Type `docs` | A list under the box with matching pages and a last line "Ask in chat" with "docs" | 3 s |
| 22 | Press Down | The highlight moves to the second line | 2 s |
| 23 | Press Up | The highlight moves back | 2 s |
| 24 | Press Return | The highlighted page opens | 10 s |
| 25 | Go back | The lost page with an empty box | 10 s |
| 26 | Click the round arrow button ("Ask in chat") | The browser asks for the box to be filled in; nothing opens | 3 s |
| 27 | Click the moon button ("Switch to dark mode") | The page turns dark and stays readable | 3 s |
| 28 | Set up PHONE-WIDTH | At 390 wide the drawn window and its links fit without sideways scrolling | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 29 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 30 | Loading | Open `http://localhost:3000/press` | Words first; the choices answer once the page has finished | 60 s |
| 31 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 32 | Repeated press | Rapid-click "Copy" beside the choices | "Copied" once, then "Copy" | 4 s |
| 33 | Session ends while idle | Look | No account is used | 2 s |
| 34 | Session ends mid-action | Look | What is typed stays in the page, so a session that ends changes nothing | 2 s |
| 35 | Input limits | Open `http://localhost:3000/blog/multi-model-ai-vs-separate-subscriptions` | The article with its sum | 20 s |
| 36 | Input limits | Clear "Subscriptions you can cancel" | The field is empty | 2 s |
| 37 | Input limits | Type `-5` | The sum treats a number below zero as nothing | 3 s |
| 38 | Input limits | Open `http://localhost:3000/careers` | The drawn letter | 15 s |
| 39 | Input limits | Paste `<b>😀 سلام` in "What you are building" | The characters stand as text | 3 s |
| 40 | Empty | Clear "What you are building" | The grey words "What you are building" are back | 2 s |
| 41 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 42 | Error | Open `http://localhost:3000/press` | The page loads as usual: the gate refuses only requests for data | 15 s |
| 43 | Error | Click "Long" | The long paragraph shows | 3 s |
| 44 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 45 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 46 | Offline | Click "Short" | The short paragraph shows, offline too | 3 s |
| 47 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 48 | Refresh | Reload | "Short" is picked again | 15 s |

### Pass

Each choice changes its text, the sum matches the two results, and an unknown address leads on.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window.

## Flow PUBLIC-COMPANY-03: Send a partner application and draft the two letters

Covers: `panel:web/partner-application-form`, `panel:web/contact-draft`, `panel:web/sales-letter`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/partners` in a private window, 1280 by 800, cookie bar answered, gate on Normal, the gate's page open in another window.
- State: Use only `qa-partner+clerk_test@example.com`. The local stack sends no mail. Do not press a button that opens the mail app unless a row says it opens nothing.
- Anchors: "What do you want to build with us?" with four choices, the fields "Your name", "Work email", "Company", "Website" "(optional)", "Tell us about it" and "Send application".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "What do you want to build with us?" | "An integration, MCP server or plugin", "Implementation or delivery for clients", "A local runtime or model ecosystem", "Something else" | 15 s |
| 2 | Click "Send application" | "Add your name, email, company and what you want to build." | 3 s |
| 3 | Click "Something else" | It is picked | 2 s |
| 4 | Type `QA Tester` in "Your name" | The field is filled | 2 s |
| 5 | Type `qa-partner+clerk_test@example.com` in "Work email" | The field is filled | 2 s |
| 6 | Type `QA Company` in "Company" | The field is filled | 2 s |
| 7 | Type `Test only` in "Tell us about it" | The field is filled | 2 s |
| 8 | Click "Send application" | "Tell us a little more: at least 20 characters." | 3 s |
| 9 | Type ` for the QA steps, no action` | The sentence is longer than 20 characters | 3 s |
| 10 | Click "Send application" | "Sending…" with the button greyed, then "Application sent." and "Your reference is" a code | 20 s |
| 11 | Open `http://localhost:3000/contact` | "Draft it here, send it from your mail app.", "Nothing you type here is sent or stored by this site.", "Name", "Email", "Subject", "Common subjects", "Message"; no round support button | 15 s |
| 12 | Click "Open email draft" | With the fields empty the browser asks for "Name"; no mail app opens | 3 s |
| 13 | Click each subject under "Common subjects" in turn, then open "Legal and privacy requests" and click each one there | "I cannot sign in", "Payment or refund", "Something does not work"; then "Security", "Privacy request", "DPA request", "Abuse report", "Suspension appeal", "Arbitration opt-out", "IP complaint", "DPDP grievance" and any further one: each fills "Subject", is marked, and the cursor moves to "Message" | 30 s |
| 14 | Type `QA message` | The words are in "Message" | 3 s |
| 15 | Look | "Open email draft" and "Or email us" are below, the empty message box has read "Your message"; "Back to your message" shows only after a draft was opened, and keeps the text | 2 s |
| 16 | Open `http://localhost:3000/contact-sales` | "Talk to sales." with questions at the left and "Your email so far" with "To" contact@agiworkforce.com and "Subject" Sales | 15 s |
| 17 | Type `25` in "Team size" | The line "Team size:" ends with 25 | 3 s |
| 18 | Click each of the five surface boxes in turn | "Desktop", "Mobile", "Web", "CLI", "Extensions" join the line "Surfaces:", in that order | 10 s |
| 19 | Type `EU only` in "Data residency requirements" | "Data residency requirements: EU only" | 3 s |
| 20 | Click each of the five control boxes in turn | "Directory provisioning", "Single sign-on (coming soon)", "Audit export", "Retention and legal holds", "No cloud compute" join "Controls that matter first:" | 10 s |
| 21 | Type `March` in "Live by" | "When we want to be live: March" | 3 s |
| 22 | Type `None` in "Blockers from procurement or compliance" | "Blockers we expect from procurement or compliance: None" | 3 s |
| 23 | Click "Desktop" | It is unticked and leaves the "Surfaces:" line | 2 s |
| 24 | Click "Copy the message" | "Copied", or "Copy was blocked" if the browser refused; "Open in your email app" (not pressed) and "Nothing is sent from this page." stand by it | 3 s |
| 25 | Click the moon button ("Switch to dark mode") | The page and the drawn letter stay readable | 3 s |
| 26 | Set up PHONE-WIDTH | The questions and the letter stand in one column, nothing cut off | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 27 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 28 | Loading | Open `http://localhost:3000/partners` | The form arrives | 40 s |
| 29 | Loading | Click "Something else" | It is picked | 5 s |
| 30 | Loading | Type `QA Tester` in "Your name" | The field is filled | 3 s |
| 31 | Loading | Type `qa-partner+clerk_test@example.com` in "Work email" | The field is filled | 3 s |
| 32 | Loading | Type `QA Company` in "Company" | The field is filled | 3 s |
| 33 | Loading | Type `Slow test of the partner form, no action` in "Tell us about it" | The field is filled | 3 s |
| 34 | Loading | Click "Send application" | "Sending…" stays for some seconds, then "Application sent." | 60 s |
| 35 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Repeated press | Reload | The empty form | 15 s |
| 37 | Repeated press | Click "Something else" | It is picked | 2 s |
| 38 | Repeated press | Type `QA Tester` in "Your name" | The field is filled | 2 s |
| 39 | Repeated press | Type `qa-partner+clerk_test@example.com` in "Work email" | The field is filled | 2 s |
| 40 | Repeated press | Type `QA Company` in "Company" | The field is filled | 2 s |
| 41 | Repeated press | Type `Double press test of the form, no action` in "Tell us about it" | The field is filled | 2 s |
| 42 | Repeated press | Rapid-click "Send application" | One "Application sent."; the gate's page lists the application request once | 20 s |
| 43 | Session ends while idle | Look | The form needs no account | 2 s |
| 44 | Session ends mid-action | Look | No session is used and a reload empties every field | 2 s |
| 45 | Input limits | Reload | The empty form | 15 s |
| 46 | Input limits | Paste `<b>😀 سلام` in "Your name" | The characters stand as text; the name takes at most 120, the company 160, the message 3,000 | 3 s |
| 47 | Input limits | Type `   ` in "Company" | Spaces are in the field | 2 s |
| 48 | Input limits | Click "Send application" | "Add your name, email, company and what you want to build." | 3 s |
| 49 | Empty | Clear "Your name" | The field is empty | 2 s |
| 50 | Empty | Click "Send application" | The same sentence, never a silent press | 3 s |
| 51 | Error | Reload | The empty form | 15 s |
| 52 | Error | Click "Something else" | It is picked | 2 s |
| 53 | Error | Type `QA Tester` in "Your name" | The field is filled | 2 s |
| 54 | Error | Type `qa-partner+clerk_test@example.com` in "Work email" | The field is filled | 2 s |
| 55 | Error | Type `QA Company` in "Company" | The field is filled | 2 s |
| 56 | Error | Type `Server error test of the form, no action` in "Tell us about it" | The field is filled | 2 s |
| 57 | Error | Set up GATE-FAIL-ONCE | The gate is set to fail once | 2 s |
| 58 | Error | Click "Send application" | "The network gate answered instead of the server." above the button; every field keeps its words | 15 s |
| 59 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 60 | Offline | Click "Send application" | "Your application was not sent, so nothing reached us. Try again." | 10 s |
| 61 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 62 | Offline | Click "Send application" | "Application sent." | 20 s |
| 63 | Refresh | Reload | The empty form, and nothing is sent again | 15 s |

### Pass

A refused application says why and keeps the words, an accepted one is sent once, and the two letters follow what you type.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, set the window to 1280 by 800, choose light and close the private window. The applications stay in the local database.
