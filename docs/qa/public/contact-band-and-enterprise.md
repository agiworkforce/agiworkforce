# Contact band above the footer and the Enterprise dialog

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The two places a visitor leaves an address without opening a page of its own: the dark band above the footer and the Enterprise dialog. Use only made-up addresses. Nothing is mailed.

## Covers

- `panel:web/contact-field`, `dialog:web/web-marketing-waitlist`, `dialog:web/web-marketing-waitlist-dialog-tsx`, `panel:web/consent-checkboxes`, `panel:web/public-waitlist-form`

## Flow PUBLIC-BAND-01: Leave an email in the band above the footer

Covers: `panel:web/contact-field`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/pricing` in a private window, cookie bar answered, gate on Normal.
- State: Use only the made-up address `qa-band+clerk_test@example.com`. Nothing is mailed.
- Anchors: A dark band near the end headed "One AI workspace for your whole company" with a field "Enter your email" and a button "Contact sales".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Scroll to "One AI workspace for your whole company" | The heading, one paragraph, the field and the button | 5 s |
| 2 | Click "Contact sales" in the band | Under the field "Enter a valid email address." and the cursor is in the field | 2 s |
| 3 | Type `qa-band+clerk_test@example.com` | Two tick boxes open: "Store my email address so AGI can discuss contract-scoped Enterprise access with me. (required for this request)" and "Also email me product updates and launch news. (optional)", and "What this covers" | 2 s |
| 4 | Click "What this covers" | Two explanations and the links "privacy notice", "notice for India", "privacy requests page" | 2 s |
| 5 | Click "Contact sales" in the band | "Tick the first box so we can write back." and the first box has focus | 2 s |
| 6 | Click the first tick box | It is ticked and the red words go | 1 s |
| 7 | Click "Contact sales" in the band | The button says "Sending", then the form is replaced by "Thank you. A person will write to qa-band+clerk_test@example.com." | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 9 | Loading | Reload | The empty field | 40 s |
| 10 | Loading | Type `qa-band+clerk_test@example.com` | The boxes open | 3 s |
| 11 | Loading | Click the first tick box | It is ticked | 2 s |
| 12 | Loading | Click "Contact sales" in the band | "Sending" stays, the button cannot be pressed again and the field cannot be edited | 3 s |
| 13 | Loading | Wait 60 s | The thank-you words, or "Failed to join waitlist. Please try again." under the field when the server took too long; never "Sending" for ever | 60 s |
| 14 | Repeated press | Reload | The empty field | 10 s |
| 15 | Repeated press | Type `qa-band+clerk_test@example.com` | The boxes open | 3 s |
| 16 | Repeated press | Click the first tick box | It is ticked | 2 s |
| 17 | Repeated press | Rapid-click "Contact sales" in the band | One thank-you, and the gate counts one request that changed something | 15 s |
| 18 | Session ends while idle | Look | The form needs no account: it works in this private window | 2 s |
| 19 | Session ends mid-action | Look | No session is used; the typed address lives only in the page | 2 s |
| 20 | Input limits | Reload | The empty field | 10 s |
| 21 | Input limits | Paste `<b>😀 سلام@example.com` | The characters stand as typed | 2 s |
| 22 | Input limits | Press Return | A plain sentence about the address or the first box, no broken page | 3 s |
| 23 | Empty | Clear the field | Only the field and the button; no boxes | 2 s |
| 24 | Error | Reload | The empty field | 10 s |
| 25 | Error | Type `qa-band2+clerk_test@example.com` | The boxes open | 3 s |
| 26 | Error | Click the first tick box | It is ticked | 1 s |
| 27 | Error | Set up GATE-FAIL-ONCE | The gate is set to fail once | 2 s |
| 28 | Error | Press Return | "The network gate answered instead of the server." under the field; the address and the tick stay | 15 s |
| 29 | Error | Press Return | The highlighted page opens as usual: search and pages ask for no data | 15 s |
| 30 | Offline | Reload | The empty field | 10 s |
| 31 | Offline | Type `qa-band3+clerk_test@example.com` | The boxes open | 3 s |
| 32 | Offline | Click the first tick box | It is ticked | 2 s |
| 33 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 34 | Offline | Press Return | "Failed to join waitlist. Please try again." under the field; the address and the tick stay | 10 s |
| 35 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 36 | Offline | Press Return | The thank-you words | 15 s |
| 37 | Refresh | Reload | The empty form is back and nothing was sent again | 10 s |

### Pass

An address is stored only after the first box is ticked, one press stores it once, and every refusal says why under the field.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. The made-up addresses stay in the local database; note them in the run.

## Flow PUBLIC-WAITLIST-01: Ask about Enterprise access in a dialog

Covers: `dialog:web/web-marketing-waitlist`, `dialog:web/web-marketing-waitlist-dialog-tsx`, `panel:web/consent-checkboxes`, `panel:web/public-waitlist-form`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/desktop` in a private window, cookie bar answered.
- State: Use only `qa-ent+clerk_test@example.com`.
- Anchors: A quiet button about Enterprise access next to the first buttons of the page ("Discuss Enterprise access" or the words the page gives it. Write which).

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click that button | Dialog "Discuss Enterprise access": "Cloud is open by default." and more, a field "Email address" with grey "you@company.com…", the list "What you are agreeing to", button "Request a follow-up", cross ("Close Enterprise enquiry dialog") | 5 s |
| 2 | Look | One box is marked "(required for this request)", one "(optional)"; under them "Read what we collect and why in the privacy notice (revision …)" with "/privacy/india" and "/privacy/requests" | 3 s |
| 3 | Click "Request a follow-up" | "Enter a valid email address." | 2 s |
| 4 | Type `qa-ent+clerk_test@example.com` | The red words go | 2 s |
| 5 | Click "Request a follow-up" | "Tick the box agreeing to your email being stored before joining." | 2 s |
| 6 | Click the required box | It is ticked | 1 s |
| 7 | Click "Request a follow-up" | "Sending…", then "You’re on the list." with a tick and a sentence about a person contacting you | 15 s |
| 8 | Click the cross | The dialog closes | 2 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 9 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 10 | Loading | Click that button | The dialog opens; if it takes a moment nothing else is pressed by itself | 30 s |
| 11 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 12 | Repeated press | Type `qa-ent+clerk_test@example.com` | The address is in the field | 2 s |
| 13 | Repeated press | Click the required box | It is ticked | 1 s |
| 14 | Repeated press | Rapid-click "Request a follow-up" | One success message; the gate counts one request | 15 s |
| 15 | Session ends while idle | Look | The dialog says no account is required and works signed out | 2 s |
| 16 | Session ends mid-action | Press Escape | The dialog closes; no session is involved and nothing typed is kept | 2 s |
| 17 | Input limits | Press Escape | The dialog closes | 2 s |
| 18 | Input limits | Click that button | The dialog opens empty, no box ticked | 3 s |
| 19 | Input limits | Paste `<b>😀 سلام@example.com` | The characters stand as text | 2 s |
| 20 | Empty | Clear the "Email address" field | The grey words are back | 1 s |
| 21 | Error | Type `qa-ent+clerk_test@example.com` | The address is in the field | 2 s |
| 22 | Error | Click the required box | It is ticked | 1 s |
| 23 | Error | Set up GATE-FAIL-ONCE | The gate is set to fail once | 2 s |
| 24 | Error | Click "Request a follow-up" | "The network gate answered instead of the server."; the address and the tick stay | 15 s |
| 25 | Error | Click "Request a follow-up" | "You’re on the list." | 15 s |
| 26 | Offline | Press Escape | The dialog closes | 2 s |
| 27 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 28 | Offline | Click that button | The dialog opens, or nothing shows because it was not loaded yet. Write which | 5 s |
| 29 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 30 | Refresh | Reload | No dialog is open | 10 s |

### Pass

A request is stored once, only with a valid address and the required box, and closing the dialog forgets what was typed.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.
