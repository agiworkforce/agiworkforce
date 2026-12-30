# Legal pages, the policy archive and open source notices

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Terms, privacy and the other policies, their earlier versions and the licences of what the product is built on. Read the pages; do not send anything.

## Covers

- `web:/legal`, `web:/terms`, `web:/privacy`, `web:/privacy/india`, `web:/acceptable-use`
- `web:/disclaimer`, `web:/dpa`, `web:/referral-terms`, `web:/legal/eu-representative`, `web:/legal/government-requests`
- `web:/legal/archive/[policy]`, `web:/legal/archive/[policy]/[date]`, `web:/legal/open-source`, `panel:web/open-source-notices`

## Flow PUBLIC-LEGAL-01: Open every policy from the legal index

Covers: `web:/legal`, `web:/terms`, `web:/privacy`, `web:/privacy/india`, `web:/acceptable-use`, `web:/disclaimer`, `web:/dpa`, `web:/referral-terms`, `web:/legal/eu-representative`, `web:/legal/government-requests`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/legal` in a private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: Heading "Legal." and a list of documents.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Listed: "Terms of service", "Privacy policy", "Acceptable use policy", "Disclaimer", "Approvals", "Data processing agreement", "Service level agreement", "Subprocessors", "Cookie policy", "Copyright and IP complaints", "Model licences", "Refund policy" | 10 s |
| 2 | Look | Also listed: "Referral program terms", "Accessibility", "Trust posture", "Security", "EU representative", "Supported countries and regions", "Government and law-enforcement requests", "Mobile app terms and privacy", "How we use your data", "India: DPDP notice", "Data rights and consent" | 10 s |
| 3 | Click "Terms of service" | "Terms of service." with "Contents", a date and numbered clauses | 10 s |
| 4 | Look | Clause headings include "Definitions", "Order of precedence", "Changes", "Notices", "Assignment", "Force majeure", "Severability and waiver", "Entire agreement", "No third-party beneficiaries", "Data principals in India", "Consent, and withdrawing it" | 10 s |
| 5 | Look | Also "Data you submit about other people", "Security and breach", "Where your data is processed", "Complaints", and terms "AGI", "You", "Local", "BYOK", "Cloud", "Content", "Output", "Provider" | 10 s |
| 6 | Look | Links "/changelog", "contact@agiworkforce.com", "/privacy/india", "/privacy/requests", "/security", "acceptable use policy", "privacy policy", "data processing addendum", "press page", "BYOK posture", "/subprocessors", "/sla", "/pricing", "cancel", "/refund-policy", "supported countries page", "DPA" | 10 s |
| 7 | Look | At the end "Acceptable use", "Privacy", "India: DPDP notice", "Refunds" | 3 s |
| 8 | Open `http://localhost:3000/privacy` | "Privacy policy." with "Contents" | 15 s |
| 9 | Look | Links "/subprocessors", "download page", "DPA", "/agent-permissions", "Chrome Web Store User Data Policy", "Limited Use requirements", "data rights page", "/privacy/requests", "/cookies", "myaccount.google.com/permissions", "terms", "/privacy/india" | 10 s |
| 10 | Look | Also "government requests page", "acceptable use policy", "/security", "Google API Services User Data Policy", "Google Workspace API User Data and Developer Policy", "India notice", "contact@agiworkforce.com", "/legal/eu-representative", "/changelog", and at the end "Terms", "Cookies", "Subprocessors" | 10 s |
| 11 | Open `http://localhost:3000/privacy/india` | "Notice to Data Principals in India.", links "/subprocessors", "/privacy/requests", "main privacy policy", "terms", "/security", "/changelog", buttons "Exercise your rights", "Full privacy policy", "Subprocessors", "Security" | 15 s |
| 12 | Open `http://localhost:3000/acceptable-use` | "Acceptable use.", links "crisis resources article", "terms of service", "/agent-permissions", "terms", "appeal form", "/security", "/changelog", "Approvals" | 15 s |
| 13 | Open `http://localhost:3000/disclaimer` | "Disclaimer.", links "privacy policy", "the status page", "terms of service", "acceptable use policy" | 15 s |
| 14 | Open `http://localhost:3000/dpa` | "Data Processing Addendum.", "Terms of Service", "/legal/eu-representative", "/trust", "/sla", "/privacy/india", "Request a countersigned copy", "Annex III: subprocessors" | 15 s |
| 15 | Open `http://localhost:3000/referral-terms` | "Referral program terms.", "terms of service", "refund policy", "Invite friends" | 15 s |
| 16 | Open `http://localhost:3000/legal/eu-representative` | "EU representative.", links "section 07 of the privacy policy", "section 06" and "section 06 of the data processing addendum", "Send a privacy request", "DPA" | 15 s |
| 17 | Open `http://localhost:3000/legal/government-requests` | "Government and law-enforcement requests.", "data rights page", "privacy policy" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 18 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 19 | Loading | Open `http://localhost:3000/terms` | Heading first, the long text follows; no error | 60 s |
| 20 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 21 | Repeated press | Double-click a line in "Contents" | One jump to that clause | 3 s |
| 22 | Session ends while idle | Look | Policies need no account | 2 s |
| 23 | Session ends mid-action | Look | They hold no typed work | 2 s |
| 24 | Input limits | Open `http://localhost:3000/terms#%3Cb%3E` | The terms from the top; no tag runs | 10 s |
| 25 | Empty | Look | No clause heading is without text | 3 s |
| 26 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 27 | Error | Open `http://localhost:3000/dpa` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 28 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 30 | Offline | Open `http://localhost:3000/privacy` | The browser's own page saying there is no internet | 10 s |
| 31 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 32 | Refresh | Reload | The page is back | 15 s |

### Pass

Every listed document opens with its title, and its links lead to real pages.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Write every link that gave a not-found page.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-LEGAL-02: Read an earlier version, and the open source notices

Covers: `web:/legal/archive/[policy]`, `web:/legal/archive/[policy]/[date]`, `web:/legal/open-source`, `panel:web/open-source-notices`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/terms` in a private window, cookie bar answered.
- State: The link "Previous versions" shows only for a policy with an earlier version.
- Anchors: The link "Previous versions" under the title.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Previous versions" | A list of versions by date, one marked "Current version", others with "Read this version" | 10 s |
| 2 | Click the first "Read this version" | That older text with "Read the current version", "version history" and, if older ones exist, "Previous version, dated " a date | 10 s |
| 3 | Click "Read the current version" | The terms of today | 10 s |
| 4 | Go back | The older version | 10 s |
| 5 | Click "version history" | The list of versions | 10 s |
| 6 | Open `http://localhost:3000/legal/archive/terms/1999-01-01` | A not-found page | 10 s |
| 7 | Open `http://localhost:3000/legal/open-source` | "Open source licenses.", "Packages by license." and "License texts." | 30 s |
| 8 | Click a row "Text 1." with its name | The licence text opens | 15 s |
| 9 | Click it again | It closes | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 10 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 11 | Loading | Reload | Heading first; a text shows a loading sign while it is fetched | 60 s |
| 12 | Loading | Click a row "Text 2." | The text arrives; never an empty box for good | 60 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Rapid-click a row "Text 3." | Ends open or closed, one copy of the text | 5 s |
| 15 | Session ends while idle | Look | No account is needed | 2 s |
| 16 | Session ends mid-action | Look | Nothing typed to lose | 2 s |
| 17 | Input limits | Open `http://localhost:3000/legal/archive/%3Cb%3E` | A not-found page; no tag runs | 10 s |
| 18 | Empty | Look | No open text is empty | 3 s |
| 19 | Error | Reload | The page with all rows closed | 30 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 21 | Error | Click a row "Text 4." | The text opens: the notices are a plain file the gate does not refuse | 15 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Error | Click "Try again" | The text shows | 15 s |
| 24 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 25 | Offline | Click a row "Text 5." | "The notices could not be loaded." | 10 s |
| 26 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 27 | Refresh | Reload | All rows are closed | 30 s |

### Pass

Earlier versions open and lead back, and licence texts load or say they did not.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
