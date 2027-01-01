# Download, status, release notes and the pages that say something is wrong

Status: Current

Owner: Repository maintainers

Last updated: 2027-01-01

The download, status, release notes, sitemap, countries, compare and documentation pages that sit with them, the application forms, and the pages a visitor meets when offline, refused or connecting a device. Operator emails are in messages/emails.md.

## Covers

- `web:/download`, `web:/status`, `web:/release-notes`, `web:/release-notes/[slug]`, `web:/sitemap-page`
- `web:/supported-countries`, `web:/compare/[slug]`, `web:/docs/[...slug]`, `web:/docs/byok-env`, `panel:web/release-notes-page`
- `panel:web/download-surfaces`, `panel:web/desktop-download-availability`, `panel:web/frame-download-error`, `web:/beta`, `web:/waitlist`
- `panel:web/beta-application-form`, `web:/offline`, `web:/403`, `web:/maintenance`, `web:/region-unavailable`
- `web:/connect/[deviceType]`, `web:/github/connect`, `web:/github/installed`, `web:/open/[target]/[id]`, `panel:web/offline-status`

## Flow PUBLIC-STATUS-01: Open each information page

Covers: `web:/download`, `web:/status`, `web:/release-notes`, `web:/release-notes/[slug]`, `web:/sitemap-page`, `web:/supported-countries`, `web:/compare/[slug]`, `web:/docs/[...slug]`, `web:/docs/byok-env`, `panel:web/release-notes-page`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: A large heading on each page under the header.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/download` | "Use AGI today, in your browser" and the app list "Every way to use AGI" | 20 s |
| 2 | Open `http://localhost:3000/status` | "Service status", a state for each part, then "How these checks work." and more sections | 30 s |
| 3 | Look | The link "Report a problem"; "Status mirror" says "Not configured. This page is the only place status is published." or a link "Open the status mirror". Write which | 3 s |
| 4 | Scroll to "Something looks wrong?" | "Email an incident report", "Security details", "Read the release notes", "Service levels", "Get support"; the service levels part links "/sla" | 3 s |
| 5 | Click "Service levels" | The service level page opens | 10 s |
| 6 | Open `http://localhost:3000/release-notes` | "What shipped, and when.", "Releases, newest first." and "Subscribe with the Atom feed" | 20 s |
| 7 | Look | Entries are dated, newest first; a count says "change" or "changes"; the text links "section 05 of our data processing addendum" or "/subprocessors" where it applies | 5 s |
| 8 | Click the newest release's headline | Its own page: the headline, its date, links "Earlier, " or "Later, " with a date, and "All release notes" | 10 s |
| 9 | Click "All release notes" | The list is back | 10 s |
| 10 | Open `http://localhost:3000/release-notes` | The list | 10 s |
| 11 | Click "Subscribe with the Atom feed" | A page of feed text or a download. Write which | 10 s |
| 12 | Open `http://localhost:3000/sitemap-page` | "Sitemap" and grouped lists of links such as apps, help, company, legal | 15 s |
| 13 | Open `http://localhost:3000/supported-countries` | "Supported countries and regions.", "Where it is offered.", "Where it is not offered." with a table | 15 s |
| 14 | Look | Links "terms", "EU representative page", "/privacy/india", "data processing addendum" and the address "contact@agiworkforce.com" | 5 s |
| 15 | Open `http://localhost:3000/compare/chatgpt` | A side by side comparison with "Try it free", "See plans", questions and the link "LLM API cost calculator" | 15 s |
| 16 | Open `http://localhost:3000/compare/claude`, then `/compare/gemini` at the same address | The same kind of page about Claude, and one about Gemini | 15 s |
| 17 | Open `http://localhost:3000/docs/byok-env` | "Provider-key configuration", a table of "Provider" and "Environment variable", and "See which apps take your own key" | 15 s |
| 18 | Open `http://localhost:3000/docs` | The documentation home | 15 s |
| 19 | Click the first guide in its list | A guide page with its own heading | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Open `http://localhost:3000/status` | Placeholder shapes, then the page; a part that cannot be read says it is unknown, never "healthy" by default | 60 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Double-click "Sitemap" in the footer | One page; one Back leaves it | 10 s |
| 24 | Session ends while idle | Look | These pages need no account and opened signed out | 2 s |
| 25 | Session ends mid-action | Look | None of them holds typed work | 2 s |
| 26 | Input limits | Open `http://localhost:3000/compare/%3Cb%3E` | A not-found page; the tag is not run | 10 s |
| 27 | Empty | Open `http://localhost:3000/release-notes/no-such-release` | A not-found page with a way back | 10 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 29 | Error | Open `http://localhost:3000/release-notes` | The page loads as usual: the gate refuses only requests for data, not pages | 15 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 32 | Offline | Open `http://localhost:3000/status` | The browser's own page saying there is no internet | 10 s |
| 33 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 34 | Refresh | Reload | The status page shows with a new check time | 30 s |

### Pass

Every page opens with its heading and its own links work.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-DOWNLOAD-01: Look for something to install

Covers: `web:/download`, `panel:web/download-surfaces`, `panel:web/desktop-download-availability`, `panel:web/frame-download-error`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/download` in a private window, 1280 by 800, cookie bar answered.
- State: The local stack has no published release, so most download buttons cannot show. Install nothing.
- Anchors: Heading "Use AGI today, in your browser", the link "Get notified about the apps" and a button "Open AGI Chat".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | A list of apps, each with "Available now" or "Coming soon" | 10 s |
| 2 | Click the row of each app once | Its words open with a picture and a link "More about" and the app's name; a second link may read with "about" and the app name | 20 s |
| 3 | Scroll to the Mac section | "AGI Desktop for Mac" with "Download for Mac", or words that no installer is published. Write which | 5 s |
| 4 | Look | "Checking the release channel…" first, then either "Download for " with "Apple silicon" or "Intel" (one marked "(this Mac)"), "Download the " other version, "Version " and "Retry release check", or "Use AGI Chat" and "See CLI availability" | 20 s |
| 5 | Click "Retry release check" | Checking again, then the same answer; if the button is absent, write BLOCKED | 20 s |
| 6 | Scroll to "Verify your download" | The line "Checksums, signature and notarization" and, if a command-line release exists, "Install command" with downloads named "Download " and the system | 5 s |
| 7 | Click "Get notified about the apps" | The page jumps to a form with "Email address" | 3 s |
| 8 | Type `qa-app+clerk_test@example.com` | The address is in the field | 2 s |
| 9 | Click the box "Store my email address so we can tell you when this platform ships." | It is ticked | 2 s |
| 10 | Click "Get notified" | "Sending…", then "You're on the list. We'll email you when a platform has a verified installer to download." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 12 | Loading | Reload | The page shows and the release check says "Checking the release channel…" before an answer | 60 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Type `qa-app2+clerk_test@example.com` | The address is in the field; reload first if the thank-you shows | 3 s |
| 15 | Repeated press | Click the box "Store my email address so we can tell you when this platform ships." | The box is ticked | 2 s |
| 16 | Repeated press | Rapid-click "Get notified" | One thank-you, and the gate counts one request | 15 s |
| 17 | Session ends while idle | Look | The page and the form work signed out | 2 s |
| 18 | Session ends mid-action | Look | No session is used; nothing typed is kept after leaving | 2 s |
| 19 | Input limits | Reload | An empty field | 15 s |
| 20 | Input limits | Click "Get notified" | "Enter a valid email address." | 3 s |
| 21 | Input limits | Type `<b>😀 سلام` | The characters stand as text | 3 s |
| 22 | Empty | Clear the "Email address" field | The grey words "you@company.com…" | 2 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Reload | The page loads; where the installer is offered it says "We could not verify the AGI Desktop installer." with "Retry release check", and no download button. Write the words | 20 s |
| 25 | Error | Look | BLOCKED here: a download page that fails to draw cannot be made. It would offer "Try again", "Use AGI Chat" and "See CLI availability" | 2 s |
| 26 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 27 | Error | Reload | The page loads; where the installer is offered it says "We could not verify the AGI Desktop installer." with "Retry release check", and no download button. Write the words | 20 s |
| 28 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 29 | Offline | Click "Retry release check" | If shown, words that the check failed, never a download button; otherwise write BLOCKED | 10 s |
| 30 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 31 | Refresh | Reload | The release check runs again and the form is empty | 20 s |

### Pass

The page offers only downloads it can verify, and the notify form stores one address once.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-APPLY-01: Apply to test, and ask about Enterprise access

Covers: `web:/beta`, `web:/waitlist`, `panel:web/beta-application-form`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/beta` in a private window, cookie bar answered.
- State: Use only `qa-beta+clerk_test@example.com`. It stays in the local database.
- Anchors: Heading "Apply to test." and a form: "Your name", "Email", "What best describes your work?", "Company" "(optional)", "What would you use it for?", "Discord handle", boxes "Web", "Desktop app", "Mobile app", "Chrome extension", "VS Code extension", "CLI", button "Apply to test".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click "Apply to test" | "Tell us what to call you." | 3 s |
| 2 | Type `QA Tester` in "Your name" | The name is in the field | 2 s |
| 3 | Click "Apply to test" | "Enter an email address we can reply to." | 3 s |
| 4 | Type `qa-beta+clerk_test@example.com` in "Email" | The address is in the field | 2 s |
| 5 | Click "Apply to test" | "Choose the closest description of your work." | 3 s |
| 6 | Click the list "Select…" | A list of kinds of work | 2 s |
| 7 | Choose the first kind after "Select…" | It shows in the list | 2 s |
| 8 | Click "Apply to test" | "Pick at least one surface you would test." | 3 s |
| 9 | Click the box "Web" | It is ticked | 2 s |
| 10 | Click "Apply to test" | "Sending…", then "Application received." and "One application per email address" | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 11 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 12 | Loading | Reload | The form arrives empty | 40 s |
| 13 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 14 | Repeated press | Type `QA Tester` in "Your name" | The field is filled | 2 s |
| 15 | Repeated press | Type `qa-beta+clerk_test@example.com` in "Email" | The field is filled | 2 s |
| 16 | Repeated press | Choose a kind of work | The kind is shown | 3 s |
| 17 | Repeated press | Click the box "CLI" | The box is ticked | 1 s |
| 18 | Repeated press | Rapid-click "Apply to test" | One answer only, "Application updated." or "Application received."; the gate counts one request | 20 s |
| 19 | Session ends while idle | Look | The form needs no account | 2 s |
| 20 | Session ends mid-action | Look | No session is used; a reload loses what was typed | 2 s |
| 21 | Input limits | Reload | Empty form | 15 s |
| 22 | Input limits | Paste `<b>😀 سلام` in "Your name" | The characters stand as typed; the field stops at 120 characters | 3 s |
| 23 | Input limits | Run `head -c 2000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready | 3 s |
| 24 | Input limits | Switch to the browser | The form is there | 2 s |
| 25 | Input limits | Press Command V in "What would you use it for?" | It holds at most 1,500 characters | 3 s |
| 26 | Empty | Reload | Every field is empty and no error shows | 15 s |
| 27 | Error | Reload | The empty form | 15 s |
| 28 | Error | Type `QA Tester` in "Your name" | The field is filled | 2 s |
| 29 | Error | Type `qa-beta+clerk_test@example.com` in "Email" | The field is filled | 2 s |
| 30 | Error | Choose "Software engineering" in "What best describes your work?" | It shows in the list | 2 s |
| 31 | Error | Click the box "Web" | It is ticked | 2 s |
| 32 | Error | Set up GATE-FAIL-ONCE | The gate is set to fail once | 2 s |
| 33 | Error | Click "Apply to test" | "The network gate answered instead of the server." above the button; every field keeps its words | 15 s |
| 34 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 35 | Offline | Click "Apply to test" | "Your application was not recorded, so nothing was stored." | 10 s |
| 36 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 37 | Offline | Click "Apply to test" | "Application updated." or "Application received." | 20 s |
| 38 | Refresh | Open `http://localhost:3000/waitlist` | "Enterprise access, by contract.", a letter with "sign in and start", "pricing", "apply to the beta program", "/privacy/requests", an email form and "Available routes and release status." | 20 s |

### Pass

The application is taken only with a name, address, kind of work and one app, and every refusal says which is missing.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-EDGE-01: The pages for offline, refused, maintenance and device connecting

Covers: `web:/offline`, `web:/403`, `web:/maintenance`, `web:/region-unavailable`, `web:/connect/[deviceType]`, `web:/github/connect`, `web:/github/installed`, `web:/open/[target]/[id]`, `panel:web/offline-status`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered.
- State: Nobody is signed in. No maintenance window is set in the server's settings.
- Anchors: One short heading in the middle of each page.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/offline` | "You’re back online." with "Retry" and "Your connection is back. Retry to pick up where you left off." | 15 s |
| 2 | Set up BROWSER-OFFLINE | The heading becomes "You’re offline.", "Chat cannot reach the network. Nothing you had open was lost, and unsent messages stay in the composer." and words about a captive portal | 5 s |
| 3 | Look | Under "Retry": "Still no connection. This page updates on its own when the network returns." | 3 s |
| 4 | Set up BROWSER-ONLINE | Without reload the heading says "You’re back online." | 5 s |
| 5 | Click "Retry" | The page loads again | 10 s |
| 6 | Open `http://localhost:3000/403` | "You don’t have access to this.", "You are not signed in. Sign in to see whether your account has access to this page.", "Sign in", "contact@agiworkforce.com" | 15 s |
| 7 | Open `http://localhost:3000/maintenance` | "No maintenance is scheduled." with "Check live status" | 15 s |
| 8 | Click "Check live status" | The status page | 20 s |
| 9 | Open `http://localhost:3000/region-unavailable` | "Not available in your region" or a like heading, "Supported countries", "Email contact@agiworkforce.com" | 15 s |
| 10 | Open `http://localhost:3000/connect/cli` | "Finish signing in from " the app's name, and a button "Enter the code from " the same name | 15 s |
| 11 | Open `http://localhost:3000/connect/toaster` | "Unrecognised device." with "Back to home" | 15 s |
| 12 | Open `http://localhost:3000/github/connect?state=bad` | "This GitHub link has expired" with words to start again from AGI; no "Continue to GitHub" | 15 s |
| 13 | Open `http://localhost:3000/github/installed` | "Finish in Mobile" and "Nothing was linked here." | 15 s |
| 14 | Open `http://localhost:3000/open/chat/abc123` | The sign-in page, with an address that holds "redirectTo" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/connect/desktop` | The card arrives; no other device's name flashes first | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Open `http://localhost:3000/offline` | "Retry" is there | 15 s |
| 19 | Repeated press | Rapid-click "Retry" | One reload, one page | 15 s |
| 20 | Session ends while idle | Set up SIGN-IN free | Signed in | 30 s |
| 21 | Session ends while idle | Open `http://localhost:3000/403` | "You are signed in, but this account is not permitted to open this page. Signing in again with this account will not change that." and "Back to your workspace" | 15 s |
| 22 | Session ends mid-action | Set up SESSION-REVOKED | The page stays as it was | 5 s |
| 23 | Session ends mid-action | Click "Back to your workspace" | The sign-in page | 15 s |
| 24 | Input limits | Open `http://localhost:3000/connect/%3Cb%3E%F0%9F%98%80` | "Unrecognised device."; no tag is run | 10 s |
| 25 | Empty | Open `http://localhost:3000/github/connect` | The same "This GitHub link has expired" | 10 s |
| 26 | Error | Open `http://localhost:3000/open/nonsense/1` | A not-found page | 10 s |
| 27 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 28 | Offline | Open `http://localhost:3000/maintenance` | The browser's own page saying there is no internet | 10 s |
| 29 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 30 | Refresh | Reload | "No maintenance is scheduled." | 15 s |

### Pass

Each page says what happened and offers a working way out, and no expired or unknown link connects anything.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up BROWSER-ONLINE, log out, close the private window.
