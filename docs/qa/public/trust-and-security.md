# Trust, security, data use and service levels

Status: Current

Owner: Repository maintainers

Last updated: 2027-01-01

The pages that state what the company does with data and what is and is not in place. The claim search and the header check are worked in `public/company-and-organisations.md`; this file reads the pages.

## Covers

- `web:/security`, `web:/agent-permissions`, `web:/data-use`, `web:/sla`, `web:/subprocessors`
- `web:/accessibility`, `web:/trust`

## Flow PUBLIC-TRUST-01: Read the security and data pages

Covers: `web:/security`, `web:/agent-permissions`, `web:/data-use`, `web:/sla`, `web:/subprocessors`, `web:/accessibility`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Do not press a button that starts with "Email" or "Report a vulnerability": they open the mail app.
- Anchors: A large heading under the header on each page, and "Contents", "Print" and "Copy link" on the long ones.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/security` | "Three boundaries, three different answers.", "Report a vulnerability", "Read what we have not done", "/subprocessors", "/dpa", "contact@agiworkforce.com" | 20 s |
| 2 | Look | Links "Trust and compliance status", "Live status", "Privacy policy", "Subprocessors", "Data processing addendum", "Service levels" | 5 s |
| 3 | Open `http://localhost:3000/agent-permissions` | "What the agent may do, and what it must ask.", "/acceptable-use", "Read the acceptable use policy", "Security posture", "Privacy policy", "Approvals" | 20 s |
| 4 | Open `http://localhost:3000/data-use` | "How we use your data.", links "section 01 of the privacy policy", "section 02 of the privacy policy", "section 00 of the privacy policy", "Section 01", "section 05", "Section 05 of the privacy policy", "section 08 of the privacy policy", "section 06 of the DPA", "privacy policy", "DPA", "/subprocessors", "/privacy/requests", "the refund policy", "/trust", "/privacy/india", "/security" | 20 s |
| 5 | Look | Buttons "Privacy policy", "Exercise your rights", "Who receives data", "Compliance status" | 5 s |
| 6 | Click "Exercise your rights" | The data rights page | 10 s |
| 7 | Go back | The data use page | 10 s |
| 8 | Open `http://localhost:3000/sla` | "Support commitments that hold today, and no uptime promise.", "/status", "/pricing", "/support", "Live status", "Security mechanisms", "Trust and compliance status", "Get support" | 20 s |
| 9 | Open `http://localhost:3000/subprocessors` | "Subprocessors.", a table of companies and what each does, "data processing addendum", "/changelog", "/security", "DPA", the word "BYOK" where the text names your own key | 20 s |
| 10 | Open `http://localhost:3000/accessibility` | "Accessibility.", "Report from Settings, Help", "Email contact@agiworkforce.com", "Security posture" | 20 s |
| 11 | Press Tab | "Skip to main content" appears | 2 s |
| 12 | Press Return | The page moves to the text | 3 s |
| 13 | Click a line in "Contents" | The page scrolls there | 3 s |
| 14 | Click "Copy link" | "Copied", then "Copy link" | 3 s |
| 15 | Resize the window to 390 by 844 | Text and tables fit; a wide table scrolls inside itself, not the whole page | 5 s |
| 16 | Resize the window to 1280 by 800 | The wide layout returns | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 18 | Loading | Open `http://localhost:3000/subprocessors` | Heading and table arrive; never an empty table shown as complete | 60 s |
| 19 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 20 | Repeated press | Rapid-click "Copy link" | "Copied" once | 4 s |
| 21 | Session ends while idle | Look | These pages need no account | 2 s |
| 22 | Session ends mid-action | Look | They hold no typed work | 2 s |
| 23 | Input limits | Look | No field on these pages | 2 s |
| 24 | Empty | Look | No section heading is without text | 3 s |
| 25 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 26 | Error | Open `http://localhost:3000/sla` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 27 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 29 | Offline | Open `http://localhost:3000/security` | The browser's own page saying there is no internet | 10 s |
| 30 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 31 | Refresh | Reload | The page is back | 15 s |

### Pass

Each of the six pages shows its own heading and every named link.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-TRUST-02: Check the trust page row by row

Covers: `web:/trust`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/trust` in a private window, cookie bar answered.
- State: Read only. A row's status is a claim: write any row whose status looks false.
- Anchors: Heading "Claims with dates, and the ones we cannot make.", "Read the mechanisms", "Verify us yourself".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Parts headed "What we hold, and what we do not", "Control by control, dated", "Checks you can run yourself", "The documents behind the rows", "When this page last moved", "Go deeper on any of it" | 10 s |
| 2 | Look | Rows named "Business continuity and disaster recovery", "Database backup and restore", "Production access", "Incident handling", "Personal data breach", "Audit reports", "SOC 2", "ISO 27001", "HIPAA", "Third-party penetration test", "GDPR: data subject rights", "GDPR: Article 27 EU representative", each with a status and a date | 10 s |
| 3 | Look | Rows named "CCPA / CPRA: access and deletion", "Subprocessor transparency", "DPDP (India): notice under s.5", "DPDP (India): consent under s.6", "DPDP (India): data principal rights (ss.11–14)", "DPDP (India): grievance redressal under s.13", "DPDP (India): verifiable parental consent under s.9", "DPDP (India): notice languages under s.6(4)", "DPDP (India): Significant Data Fiduciary obligations", "DPDP (India): data residency", "Local mode isolation", "Desktop credential storage", each with a status and a date | 10 s |
| 4 | Look | Rows named "CLI provider-key storage", "Transport security", "Content Security Policy", "Artifact sandboxing", "Database row-level isolation", "Authentication and CSRF", "Rate limiting", "Egress and SSRF controls", "Security event logging", "Account erasure", "Release signing", "Cloud maturity", each with a status and a date | 10 s |
| 5 | Look | Rows named "Production access governance", "Business continuity evidence", each with a status and a date | 10 s |
| 6 | Look | Dates shown in the rows and history are among "2027-01-01", "2026-12-30", "2026-12-19", "2026-11-21", "2026-11-13", "2026-10-18", "2026-10-08", "2026-09-28", "2026-09-27", "2026-09-23", "2026-09-21", "2026-09-20", "2026-09-18", "2026-09-17", "2026-09-12", "2026-09-14", "2026-09-08", "2026-09-06", "2026-09-05", "2026-09-03", "2026-09-02", "2026-08-14", "2026-08-05", "2026-07" | 5 s |
| 7 | Look | A link "Every earlier change, back to " and a date, and "/security" in the text | 5 s |
| 8 | Click "Read the mechanisms" | The security page | 10 s |
| 9 | Go back | The trust page | 10 s |
| 10 | Click "Verify us yourself" | The page scrolls to "Checks you can run yourself" | 3 s |
| 11 | Scroll to "Go deeper on any of it" | "Security mechanisms", "Live status", "Privacy policy", "Subprocessors", "Data processing addendum", "Service levels" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 12 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 13 | Loading | Reload | Heading first, then the rows | 60 s |
| 14 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 15 | Repeated press | Double-click "Read the mechanisms" | One security page; one Back returns | 10 s |
| 16 | Session ends while idle | Look | The trust page needs no account | 2 s |
| 17 | Session ends mid-action | Look | It holds no typed work apart from the claim search, which saves nothing | 2 s |
| 18 | Input limits | Type `<b>😀` in "Find a claim" | The text stands as typed and no row matches | 3 s |
| 19 | Empty | Look | With no match the page says so or shows an empty list with "Show every claim". Write which | 3 s |
| 20 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 21 | Error | Reload | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 22 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 24 | Offline | Click "Read the mechanisms" | The browser's own page saying there is no internet, or the next page if it was loaded ahead. Write which | 10 s |
| 25 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 26 | Refresh | Reload | The page shows with the search empty | 15 s |

### Pass

Every row has a status and a date and every link under the rows opens.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
