# Forms for data rights, consent, copyright notices and appeals

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The public forms a person uses to ask for their data, to give or withdraw consent, to report content and to appeal a suspension. They write to the local database. Use made-up addresses only.

## Covers

- `web:/privacy/requests`, `panel:web/rights-request-form`, `panel:web/consent-centre`, `web:/copyright`, `web:/copyright/report`
- `web:/appeal`, `panel:web/copyright-notice-form`, `panel:web/report-content-link`, `panel:web/suspension-appeal`

## Flow PUBLIC-REQUESTS-01: Ask to use a data right, and see consent

Covers: `web:/privacy/requests`, `panel:web/rights-request-form`, `panel:web/consent-centre`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/privacy/requests` in a private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: The local stack has no mail service. Use only `qa-rights+clerk_test@example.com`.
- Anchors: Heading "Exercise your rights.", links "/cookies", "/privacy/india", "/privacy", "contact@agiworkforce.com".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | At the foot "India: DPDP notice", "Privacy policy", "Cookies" | 5 s |
| 2 | Scroll to "Which right are you exercising?" | A list "Choose one…", "Email address we should reply to", "Details (optional)", "Record my request" | 3 s |
| 3 | Click "Record my request" | "Choose which right you are exercising." | 3 s |
| 4 | Click the list "Choose one…" | "Access: send me a summary of the personal data you hold about me", "Correction: something you hold about me is wrong or incomplete", "Erasure: delete personal data you hold about me", "Withdraw consent: stop processing that depends on my consent", "Nomination: record someone who may act for me if I cannot", "Grievance: I am dissatisfied with how my data has been handled" | 3 s |
| 5 | Choose "Access: send me a summary of the personal data you hold about me" | A hint about the export in account settings shows | 3 s |
| 6 | Click "Record my request" | "Enter an email address we can reply to." | 3 s |
| 7 | Type `qa-rights+clerk_test@example.com` | The address is in the field | 2 s |
| 8 | Click "Record my request" | "Recording…", then words that the request was recorded, with a reference | 20 s |
| 9 | Set up SIGN-IN free | Signed in | 30 s |
| 10 | Open `http://localhost:3000/privacy/requests` | The consent part lists purposes, each "Never asked. No decision is on record, which is not the same as a refusal." or "Consent given on " or "Withdrawn on " a time | 20 s |
| 11 | Click the first "Give consent" | "Recording…", then "Consent recorded." and the button "Withdraw consent" | 10 s |
| 12 | Click "Withdraw consent" | "Withdrawal recorded." and "Give consent" | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 13 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 14 | Loading | Reload | The consent part shows that it is loading, never a wrong "Never asked" before the record arrives | 60 s |
| 15 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 16 | Repeated press | Click the first "Give consent" | "Consent recorded." | 10 s |
| 17 | Repeated press | Rapid-click "Withdraw consent" | One "Withdrawal recorded." and one request on the gate's page | 10 s |
| 18 | Session ends while idle | Set up SESSION-REVOKED | The page still shows the consent part | 5 s |
| 19 | Session ends while idle | Click "Give consent" | "That change was not recorded. Nothing was altered." or the sign-in page | 10 s |
| 20 | Session ends mid-action | Type `Half typed` in "Details (optional)" | The words are in the box | 2 s |
| 21 | Session ends mid-action | Set up SIGN-IN free | Signed in again; write whether the words stayed | 30 s |
| 22 | Input limits | Open `http://localhost:3000/privacy/requests` | The page | 15 s |
| 23 | Input limits | Choose "Grievance: I am dissatisfied with how my data has been handled" | Its hint shows | 3 s |
| 24 | Input limits | Type `a@b` in "Email address we should reply to" | "Enter an email address we can reply to." after sending | 3 s |
| 25 | Input limits | Paste `<b>😀 سلام` in "Details (optional)" | The characters stand as typed | 2 s |
| 26 | Empty | Look | Signed out, the consent part says to sign in or shows none; write which | 5 s |
| 27 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 28 | Error | Reload | "Could not read your consent record." or "Could not reach the server." in the consent part; the rest of the page is shown | 20 s |
| 29 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Offline | Reload | The page is back | 15 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 32 | Offline | Click "Record my request" with the form filled | "We could not confirm whether your request was recorded. Submit again: the same submission is never recorded twice." and more | 10 s |
| 33 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 34 | Refresh | Reload | The form is empty; the consent state is as last recorded | 20 s |

### Pass

A request is recorded once with a right and an address, and consent changes say what was recorded.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, log out, close the private window.
2. Run `pnpm dev:accounts reset free`.

## Flow PUBLIC-REQUESTS-02: Report content or appeal a suspension

Covers: `web:/copyright`, `web:/copyright/report`, `web:/appeal`, `panel:web/copyright-notice-form`, `panel:web/report-content-link`, `panel:web/suspension-appeal`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/copyright` in a private window, cookie bar answered.
- State: Use only made-up names and `qa-notice+clerk_test@example.com`. No mail service on the local stack.
- Anchors: Heading "Copyright and IP complaints.".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | Links "terms of service", "acceptable use policy", "notice form", "our contact mailbox", "/subprocessors", "/model-licenses", "report form", "/changelog", "Terms", "Acceptable use", "Model licences" | 10 s |
| 2 | Click "report form" | "Report infringing or impersonating content.", "/copyright", choices "Copyright", "Trademark", "Impersonation" | 10 s |
| 3 | Look | "Link to the material", "Your full name", "Email address we should reply to", "Telephone number", "Mailing address", "Signature", three tick boxes, "Send notice" or "Send report" | 5 s |
| 4 | Click the choice "Trademark" | The words change to the mark: "I am the mark owner or authorised to act on its behalf." | 3 s |
| 5 | Click the choice "Impersonation" | "Telephone number (optional)" and "Mailing address (optional)" may show; "I am the person or organisation impersonated, or authorised to act for them." | 3 s |
| 6 | Click the choice "Copyright" | The first words return | 3 s |
| 7 | Type `https://example.com/nothing` in "Link to the material" | Filled with the link | 2 s |
| 8 | Type `QA Tester` in "Your full name" | The field is filled | 2 s |
| 9 | Type `qa-notice+clerk_test@example.com` in "Email address we should reply to" | The field is filled | 2 s |
| 10 | Type `0000000000` in "Telephone number" | The field is filled | 2 s |
| 11 | Type `1 Test Road` in "Mailing address" | The field is filled | 2 s |
| 12 | Type `A test text` in the field about the work | The field is filled | 2 s |
| 13 | Type `QA Tester` in "Signature" | The field is filled | 2 s |
| 14 | Click "Send notice" | "A notice is only actionable with all three statements affirmed." | 5 s |
| 15 | Click each of the three tick boxes | All ticked, one of them "The information in this notice is accurate." | 5 s |
| 16 | Click "Send notice" | "Recording…", then "That link is not a shared conversation or published artifact from this site." and more | 20 s |
| 17 | Look | BLOCKED without a shared link: a real shared chat page shows "Report infringement or impersonation", which opens this form with its address | 5 s |
| 18 | Open `http://localhost:3000/appeal` | "Appeal a suspension" with "Email address of the suspended account", "Why should the suspension be lifted?", "Submit appeal" | 15 s |
| 19 | Click "Submit appeal" | "Enter the email address of the suspended account." | 5 s |
| 20 | Look | BLOCKED without a suspended account: with one, "Submit appeal" records it and the page offers "Add to your appeal" and "Send" | 5 s |
| 21 | Set up SIGN-IN suspended | The account is signed in and shown that it is suspended, with the appeal form | 30 s |
| 22 | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 23 | Reload | The appeal part shows an error sentence with "Try again". Write the sentence | 20 s |
| 24 | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 25 | Click "Try again" | A turning ring ("Loading your appeal"), then the form, with any appeal already made under "Your appeal" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 26 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 27 | Loading | Open `http://localhost:3000/copyright/report` | The form arrives; typing works once shown | 60 s |
| 28 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 29 | Repeated press | Rapid-click "Send notice" | With an empty form one refusal only and nothing recorded | 5 s |
| 30 | Session ends while idle | Look | These forms work signed out | 2 s |
| 31 | Session ends mid-action | Look | No session is used; a reload loses typed words | 2 s |
| 32 | Input limits | Type `<b>😀 سلام` in "Your full name" | The characters stand as typed | 2 s |
| 33 | Input limits | Run `head -c 3000 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready | 3 s |
| 34 | Input limits | Switch to the browser | The form is there | 2 s |
| 35 | Input limits | Press Command V in "Signature" | The field stops at its limit, at most 200 characters | 3 s |
| 36 | Empty | Reload | Every field is empty, no error | 15 s |
| 37 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 38 | Error | Open `http://localhost:3000/appeal` | The form, as usual: signed out this page asks the server for nothing until you send | 15 s |
| 39 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 40 | Offline | Open `http://localhost:3000/copyright/report` | The form | 15 s |
| 41 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 42 | Offline | Click "Send notice" with the form filled | "Your notice was not recorded. Email the IP mailbox so it still reaches a person." | 10 s |
| 43 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 44 | Refresh | Reload | The form is empty | 15 s |

### Pass

Both forms refuse what is missing in words and never claim to have removed or restored anything.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
