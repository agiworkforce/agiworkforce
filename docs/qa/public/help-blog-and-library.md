# Help center, support, blog and library pages

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Help, support and blog pages, the FAQ filter, the sitemap filter, the skills and plugin helpers, and the contents and print tools on long pages. The support conversation itself is in `support/messenger.md`.

## Covers

- `web:/help`, `web:/help/[slug]`, `web:/help/collections/[id]`, `panel:web/search-desk`, `panel:web/help-unavailable-on-phone`
- `web:/support`, `panel:web/support-panel`, `panel:web/bug-draft`, `web:/blog`, `web:/blog/[slug]`
- `web:/blog/multi-model-ai-vs-separate-subscriptions`, `panel:web/frame-blog-error`, `panel:web/question-desk`, `panel:web/page-index`, `panel:web/skills-desk`
- `panel:web/copy-command`, `panel:web/paper-contents`, `panel:web/paper-tools`

## Flow PUBLIC-HELP-01: Find an answer in the Help center

Covers: `web:/help`, `web:/help/[slug]`, `web:/help/collections/[id]`, `panel:web/search-desk`, `panel:web/help-unavailable-on-phone`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/help` in a private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: Heading "Help center", a search field "Search help articles" labelled "Search the help center", "Browse every collection." with cards, "Still stuck? Contact support.", and a round headset button ("Open product support") at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Under the heading: "Search every help article, or browse the help center by collection." with the links "message support" and "service level page"; a line "articles across" a number of "collections" | 5 s |
| 2 | Type `billing` in the search field | A list of matching articles with a heading and a short piece of text each, no page reload | 5 s |
| 3 | Click the first result | The article opens with its title, a date and a contents list | 10 s |
| 4 | Press Command K | On an article the window that opens is the manual's own search, titled "Search " and the manual's name, not the site's search; Escape closes it (on Windows the keys are Control K) | 3 s |
| 5 | Press Escape | The window closes | 2 s |
| 6 | Look | At the end: "Back to help", and "Previous" or "Next" where there are neighbours | 3 s |
| 7 | Click "Back to help" | The Help center | 10 s |
| 8 | Click the title of the first collection card | A page with "All collections", the collection's name, a count of articles and a list | 10 s |
| 9 | Click the second collection in the side list | That collection shows and is marked | 10 s |
| 10 | Click "All collections" | Back at the collections on the Help center | 10 s |
| 11 | Scroll to "Still stuck? Contact support." | "Message support", "Read the FAQ", "Get support" or "Email us" buttons | 3 s |
| 12 | Click "Read the FAQ" | The FAQ page | 10 s |
| 13 | Go back | The Help center | 10 s |
| 14 | Open `http://localhost:3000/help/collections/no-such` | A not-found page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/help` | The heading first, then the cards; never "not loading" just because it is slow | 60 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Rapid-click the headset button ("Open product support") | The support panel is open or closed once, never two panels | 5 s |
| 19 | Session ends while idle | Look | Help needs no account: the page opened signed out | 2 s |
| 20 | Session ends mid-action | Type `refund` in the search field | Results show without any account; nothing is stored | 5 s |
| 21 | Input limits | Clear the search field | The results go and the page is as before | 3 s |
| 22 | Input limits | Type `zzqxv` in the search field | "Searching", then "Nothing here covers that yet. Ask about it: message support." | 5 s |
| 23 | Input limits | Paste `<b>😀 سلام` in the search field | The characters stand as text; no broken page | 5 s |
| 24 | Input limits | Open `http://localhost:3000/help?q=%3Cb%3Ex` | The field holds `<b>x` as text | 10 s |
| 25 | Empty | Clear the search field | All collections are there with their articles | 3 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 27 | Error | Type `plan` in the search field | "Search is not answering right now. The links below still work, or message support." | 10 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 30 | Offline | Type ` credits` in the search field | The words stay and the line under the field reads "That search did not go through. Try again, or message support." | 10 s |
| 31 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 32 | Refresh | Open `http://localhost:3000/help?embed=mobile` | The phone view; an article that sells a plan is not listed, and opening such an address says "Not available in the app" with "Back to help" | 15 s |

### Pass

Search, collections and articles lead to each other and back, and an unknown address gives a not-found page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-SUPPORT-01: Reach support and draft a bug report

Covers: `web:/support`, `panel:web/support-panel`, `panel:web/bug-draft`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/support` in a private window, cookie bar answered.
- State: Send no email: never press a button that starts with "Email".
- Anchors: Heading "Get help now, or ask for a person.", buttons "Message support", "Email contact@agiworkforce.com", "Browse the help index", and the headset button at the bottom right.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | A drawn panel "How can we help?" with "Search help articles", "Send us a message", "Describe the problem in your own words" and example questions | 5 s |
| 2 | Type `invoice` in the drawn panel's "Search help articles" | The words are in the field | 2 s |
| 3 | Press Return | The Help center with "invoice" searched | 10 s |
| 4 | Go back | The support page | 10 s |
| 5 | Click the first example question | The Help center searching that question | 10 s |
| 6 | Go back | The support page | 10 s |
| 7 | Scroll to "What you can count on, by tier." | A row for each tier and a link "/sla" | 3 s |
| 8 | Scroll to "Found something broken?" | "Message support", "Check service status", "Open the contact page" and three boxes "What you did", "What you expected", "What happened instead" with "Email a bug report" | 3 s |
| 9 | Type `Clicked a button` in "What you did" | The words are in the box | 2 s |
| 10 | Look | The "Email a bug report" link would open the mail app with those words; do not press it | 2 s |
| 11 | Click "Check service status" | The status page | 10 s |
| 12 | Go back | The support page | 10 s |
| 13 | Click the headset button ("Open product support") | The support panel opens and the button shows a down arrow ("Close product support") | 10 s |
| 14 | Press Escape | The panel closes | 2 s |
| 15 | Open `http://localhost:3000/pricing` | No headset button | 10 s |
| 16 | Open `http://localhost:3000/contact` | The headset button is there | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Open `http://localhost:3000/support` | The page shows; the headset button may come a little later, without moving text | 60 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click the headset button | One panel, or closed | 5 s |
| 21 | Session ends while idle | Look | The page and the draft need no account | 2 s |
| 22 | Session ends mid-action | Type `Half a report` in "What you did" | The words live only in the page; no session is involved | 2 s |
| 23 | Input limits | Paste `<b>😀 سلام` in "What happened instead" | The characters stand as typed | 2 s |
| 24 | Empty | Look | With all three boxes empty the draft button still stands; do not press it | 2 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Click the headset button | The panel opens with an error sentence, or says it cannot reach support. Write it | 15 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 29 | Offline | Type `offline` in "What you did" | Typing still works | 2 s |
| 30 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 31 | Refresh | Reload | The three boxes are empty again | 10 s |

### Pass

Each way to get help leads somewhere, and the headset button shows only on Help center, Support and Contact.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-BLOG-01: Read the blog

Covers: `web:/blog`, `web:/blog/[slug]`, `web:/blog/multi-model-ai-vs-separate-subscriptions`, `panel:web/frame-blog-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/blog` in a private window, cookie bar answered.
- State: Nothing else.
- Anchors: Heading "Guides to AI models, plans and workflows", "Read the release notes", "Buying guides".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | The guide "One AI subscription or separate apps in 2027?" with "Facts checked" and a date, "Compare what you pay for", then "The latest announcements." with links "release notes", "about page", "security page" | 5 s |
| 2 | Click "Read the release notes" | The release notes | 10 s |
| 3 | Go back | The blog | 10 s |
| 4 | Click "One AI subscription or separate apps in 2027?" | The article "Model access and an app subscription buy different things" | 10 s |
| 5 | Scroll through the article | Links "OpenAI’s current guidance", "Poe’s official FAQ", "TypingMind pricing", "OpenAI on shared limits", "Claude pricing", "Google on Gemini limits", "web product", "research workflow", "Compare current plans", "How the catalog is counted", "current application availability", "where your own key works", "Local scope", "the pricing table", "usage limits and credits", "try AGI Chat", "current plans", "compare five AI apps side by side", "every model and the plan that includes it", "LLM API cost calculator" | 20 s |
| 6 | Click "the pricing table" | The pricing page | 10 s |
| 7 | Go back | The article | 10 s |
| 8 | Open `http://localhost:3000/blog/no-such-post` | A not-found page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 10 | Loading | Open `http://localhost:3000/blog` | The heading then the list, no error | 60 s |
| 11 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Double-click "Read the release notes" | One page; one Back returns | 10 s |
| 13 | Session ends while idle | Look | The blog needs no account | 2 s |
| 14 | Session ends mid-action | Look | It holds no typed work | 2 s |
| 15 | Input limits | Open `http://localhost:3000/blog/%3Cb%3E` | A not-found page; no tag runs | 10 s |
| 16 | Empty | Look | No section is empty; "Engineering" shows only if an article exists | 3 s |
| 17 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 18 | Error | Reload | The blog loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 19 | Error | Look | BLOCKED here: a blog page that fails to draw cannot be made. It would say "This page didn't load. Try again." with "Try Again", "Go Home" and "contact our support team" | 2 s |
| 20 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 22 | Offline | Click the first announcement | The browser's own page saying there is no internet, or the page if it was loaded ahead. Write which | 10 s |
| 23 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 24 | Refresh | Reload | The page loads | 15 s |

### Pass

The article and its links open, and an unknown post is a not-found page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-LIBRARY-01: Filter questions and pages, try a skill, copy and print

Covers: `panel:web/question-desk`, `panel:web/page-index`, `panel:web/skills-desk`, `panel:web/copy-command`, `panel:web/paper-contents`, `panel:web/paper-tools`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/faq` in a private window, cookie bar answered.
- State: Printing only opens the print window; cancel it.
- Anchors: A field "Filter the questions", topic buttons with a count of "questions", and folded questions.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `refund` in "Filter the questions" | Only questions with that word stay | 3 s |
| 2 | Type `zz` | "No question here covers that." | 3 s |
| 3 | Clear the field | All questions are back | 3 s |
| 4 | Click the first topic button | Only its questions; the button is marked | 2 s |
| 5 | Click the same topic button | All questions again | 2 s |
| 6 | Click the first question | It opens; click elsewhere is not needed to read it | 2 s |
| 7 | Open `http://localhost:3000/sitemap-page` | "Mark pages by name or address" and a count such as "150 pages" | 10 s |
| 8 | Type `help` | The count says "of" the total "pages" and matching links are marked | 3 s |
| 9 | Open `http://localhost:3000/skills` | A list of skills and a composer picture with "/" and the grey word "contract" | 15 s |
| 10 | Type `re` in "Find a skill" | The list "Matching skills" narrows | 3 s |
| 11 | Click the first matching skill | A chip with its name and "Say what it should work on in the chat" | 2 s |
| 12 | Click the cross on the chip ("Remove " and the name) | The chip goes | 2 s |
| 13 | Click a matching skill again | The chip returns, with a round arrow ("Open a chat with " and the name) | 2 s |
| 14 | Look | A field "Find a built-in skill" lower on the page narrows the full list the same way | 3 s |
| 15 | Open `http://localhost:3000/plugins` | The plugin catalogue | 15 s |
| 16 | Click the first plugin | Its page with an install command and a button "Copy the install command" | 10 s |
| 17 | Click "Copy the install command" | "Copied", then "Copy" again after about two seconds | 3 s |
| 18 | Open `http://localhost:3000/privacy` | A long page with "Contents", "Print" and "Copy link" | 15 s |
| 19 | Click a line in "Contents" | The page scrolls to that section and it is marked | 3 s |
| 20 | Click "Copy link" | "Copied", then "Copy link" again | 3 s |
| 21 | Click "Print" | The Mac's print window | 5 s |
| 22 | Press Escape | The print window closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 23 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 24 | Loading | Reload | Text first; the tools work once shown | 60 s |
| 25 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Repeated press | Rapid-click "Copy link" | "Copied" once, then back to "Copy link" | 4 s |
| 27 | Session ends while idle | Look | None of these needs an account | 2 s |
| 28 | Session ends mid-action | Look | Filters are not saved; a session ending cannot lose them from the server | 2 s |
| 29 | Input limits | Open `http://localhost:3000/faq` | The questions | 10 s |
| 30 | Input limits | Type `a` in "Filter the questions" | One letter filters nothing: all stay | 3 s |
| 31 | Input limits | Paste `<b>😀 سلام` | The characters stand as text and nothing breaks | 3 s |
| 32 | Empty | Clear the field | Every question is back | 2 s |
| 33 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 34 | Error | Type `plan` in "Filter the questions" | The filter still works without the server | 3 s |
| 35 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 36 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 37 | Offline | Clear the field | The list is back, offline too | 2 s |
| 38 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 39 | Refresh | Reload | Filters are empty | 10 s |

### Pass

Each filter narrows and restores its list, both copy buttons confirm, and Print opens the Mac's window.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
