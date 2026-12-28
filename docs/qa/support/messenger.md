# Support messenger

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-27

The headset "Support" button and the panel it opens: help search, a question to the support assistant, asking for a person, ratings and account actions. The button shows only on the Help center, Support and Contact pages. The staff side is in `support/desk.md`.

## Covers

- `panel:web/support-launcher`
- `dialog:web/support-messenger`
- `panel:web/messenger-home`
- `panel:web/messenger-composer`
- `panel:web/messenger-conversation`
- `panel:web/messenger-message`
- `panel:web/help-search`
- `panel:web/support-conversations-panel`
- `panel:web/reported-problems`
- `panel:web/messenger-human-request`
- `panel:web/messenger-resolution`
- `panel:web/messenger-action-card`
- `panel:web/messenger-claimable`
- `panel:web/messenger-missing`

## Flow SUPPORT-CHAT-01: Ask the assistant a question

Covers: `panel:web/support-launcher`, `dialog:web/support-messenger`, `panel:web/messenger-home`, `panel:web/messenger-composer`, `panel:web/messenger-conversation`, `panel:web/messenger-message`, `panel:web/help-search`, `panel:web/support-conversations-panel`, `panel:web/reported-problems`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/help` in a new private window, window 1280 by 800, gate on Normal.
- State: the assistant answers with the test model. Type only made-up questions.
- Anchors: at the bottom right a round button with a headset and "Support" ("Open product support"); on the page a search box "Search the help center".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/chat` while signed out | A chat page for visitors or the sign-in page | 20 s |
| 2 | Look at the bottom right | No headset button "Support" on this page | 5 s |
| 3 | Open `http://localhost:3000/help` | The headset button "Support" at the bottom right | 20 s |
| 4 | Type `cancel` in "Search the help center" near the top of the page | "Searching", then a line such as "3 pages match." with the pages listed, or "Nothing here covers that yet. Ask about it: message support." | 10 s |
| 5 | Click the headset button ("Open product support") | A panel headed "AGI Workforce Support" with "Assistant and support team", "How can we help?", "The AGI Workforce Support assistant answers right away, and you can ask for a person from the support team at any point.", the field "Search help articles", "Send us a message" ("Describe the problem in your own words") and "Talk to a person" ("A specialist from the support team replies here"). At the foot "Support conversations are stored and read by the AGI Workforce support team." and "Privacy". The button now shows a down arrow and "Close". The button is read aloud as "Close product support" and the link "Privacy (opens in a new tab)" | 10 s |
| 6 | Look | Four common questions: "I cannot sign in to my account", "How do I cancel my subscription?", "I was charged and want a refund", "Something is not working as expected"; and "Report an accessibility barrier" | 3 s |
| 7 | Type `subscription` in "Search help articles" | "Searching help articles", then article titles with their section and a few words, and "Ask the assistant instead" under them | 15 s |
| 8 | Clear the field | The first view is back | 3 s |
| 9 | Click "How do I cancel my subscription?" | The header reads "Support assistant". Your question shows with "Sending", then three moving dots, then an answer under "AGI Workforce Support assistant" | 60 s |
| 10 | Look under the answer | Two thumbs, "This answer helped" and "This answer did not help". There may be sources that open in a new tab, and "Did that solve it?" with "Yes, it is resolved" and "No, talk to a person". Sources are read aloud with "(opens in a new tab)". If the assistant could not answer, a line with "Ask again" and "Talk to a person" shows instead. The test model gives no answer in the form support needs, so there it is such a line every time, for example "I drafted an answer but couldn't tie everything in it to a verified source, so I'm not showing it. A person on the support team can help." | 3 s |
| 11 | Click the thumb "This answer helped" | "Thanks for telling us." and the thumb stays marked | 10 s |
| 12 | Type `QA short` in the box with the grey words "Ask a question" | The arrow "Send message" is active | 3 s |
| 13 | Click "Send message" | Your words show once, then one answer | 60 s |
| 14 | Click the arrow at the top left ("Back to support home") | The first view; under "Your conversations" the conversation with "With the assistant", its last words and how long ago. A finished one reads "Closed", and a reply you have not seen puts a dot there, read aloud "New activity" | 5 s |
| 15 | Click the cross ("Close support") | The panel closes and the headset button stays | 3 s |
| 16 | Click the headset button | The panel opens again where you left it, the first view | 10 s |
| 17 | Click that conversation | The conversation with its messages | 10 s |
| 18 | Scroll the conversation to the top | A button "Latest messages" shows, if there are more messages than the panel holds | 5 s |
| 19 | Click "Latest messages" | The end of the conversation | 3 s |
| 20 | Set up SIGN-IN free | The chat page | 60 s |
| 21 | Click your account button at the bottom of the sidebar | A menu with your address, "Settings" and "Get help" | 5 s |
| 22 | Click "Settings" | "Help" is on screen | 2 s |
| 23 | Choose "Help" | "Support conversations" with "Ask the support assistant, or reach a person from the support team. Replies stay in the conversation.", "Message support", "Report an accessibility barrier" and "No support conversations yet." or your conversations. A conversation with no title reads "Support conversation", with "Closed" or "With the assistant" and a dot read aloud "New activity" when there is an unseen reply | 30 s |
| 24 | Look under the conversations | An account that never reported a problem has no part "Problems you reported". An account that has sees it here | 10 s |
| 25 | Click "Report a bug" | "Share feedback" with "Something is broken" marked | 5 s |
| 26 | Type `QA reported problem` in "Details" | "Send feedback" is dark | 3 s |
| 27 | Click "Send feedback" | "Thanks, your feedback was sent." and "Done" | 30 s |
| 28 | Click "Done" | "Help" is shown again | 3 s |
| 29 | Click "Usage" in the list at the left | The part "Usage" | 5 s |
| 30 | Choose "Help" | "Problems you reported" with the words of the report, "QA reported problem", and under them "Received, reported today" | 20 s |
| 31 | Look | A problem the team works on reads "Being investigated", "Fix in progress", "Fix waiting for a release", "Fix released", "Fixed" or "Not planned", with "in version" and a number once released. A released or fixed one has "It still happens", which answers "Thank you. The team now knows it still happens." or "That was not sent. Try again.". BLOCKED: needs a released fix. A list that cannot load says "Your reports could not be loaded." with "Try again" | 5 s |
| 32 | Click "Message support" | Settings closes and the support panel opens on an empty conversation, with no headset button on this page | 10 s |
| 33 | Click the cross ("Close support") | The panel closes | 3 s |
| 34 | Click your account button at the bottom of the sidebar | The account menu is open | 5 s |
| 35 | Choose "Get help" | "Get help" is on screen | 2 s |
| 36 | Choose "Get help" in the list beside it | The support panel opens in the chat page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 37 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 38 | Loading | Open the panel again | The panel opens on the view you left | 40 s |
| 39 | Loading | Click the headset button on `/help` | "Loading your conversations" may show, or the conversation says "Loading the conversation"; never an empty chat that then fills | 40 s |
| 40 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 41 | Repeated press | Type `QA echo support` | The words stand in the field | 2 s |
| 42 | Repeated press | Rapid-click "Send message" | One message, one answer; Terminal 1 prints one line for it | 60 s |
| 43 | Repeated press | Triple-click the headset button while the panel is closed | One panel, open | 5 s |
| 44 | Session ends while idle | Set up SESSION-REVOKED with the panel open on `/help`, signed in as `free` (Set up SIGN-IN free) | The panel stays | 60 s |
| 45 | Session ends while idle | Type `QA short` | The words stand in the field | 2 s |
| 46 | Session ends while idle | Wait 90 seconds | The panel is on screen | 95 s |
| 47 | Session ends while idle | Click "Send message" | Either "Not sent" words such as "This conversation is no longer available." or "Your session has ended. Sign in again to see your conversations." with "Retry" and "Delete", or the panel starts over; never the account's earlier messages to a signed-out window. Write which | 30 s |
| 48 | Session ends mid-action | Type `Half question` signed in | The words stand in the field | 2 s |
| 49 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 50 | Session ends mid-action | Reload | The help page, signed out | 40 s |
| 51 | Session ends mid-action | Click the headset button if the panel is closed | None of the signed-in conversations are listed; a panel left open before the reload said "You are logged out. Sign in again to see your conversations."; one that opens on a conversation after it says "This conversation is no longer available.", with "Sign in to see your conversations" and "Go to support home" | 40 s |
| 52 | Input limits | Type only spaces in "Message support" | "Send message" stays greyed out | 3 s |
| 53 | Input limits | Paste 4100 letters | The box keeps 4,000 and "0 characters left" shows under it | 5 s |
| 54 | Input limits | Type `QA echo <b>سلام😀` | The words stand in the field | 2 s |
| 55 | Input limits | Click "Send message" | Your message shows the characters as typed; nothing is bold | 60 s |
| 56 | Empty | Open `http://localhost:3000/help` in a fresh private window | The help page | 20 s |
| 57 | Empty | Click the headset button | No "Your conversations" list once it has loaded | 10 s |
| 58 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 30 s |
| 59 | Error | Type `QA short` in the message box of an open conversation | The words are in the box | 2 s |
| 60 | Error | Click "Send message" | "Support could not be reached just now. Try again in a moment." with "Retry", "Delete" and "Or email contact@agiworkforce.com". Do not write to it | 30 s |
| 61 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 60 s |
| 62 | Error | Click "Retry" | The help page, with the panel open again on the same view | 60 s |
| 63 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 64 | Error | Click "Back to support home" | The first view | 5 s |
| 65 | Error | Type `refund` in "Search help articles" | "Article search is not answering right now." with "Ask the assistant instead" | 20 s |
| 66 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 67 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 30 s |
| 68 | Offline | Type `QA offline` in an open conversation | The words are in the box | 2 s |
| 69 | Offline | Click "Send message" | "You appear to be offline. Check your connection and try again." under your words, with "Retry" and "Delete". A help search typed now says "That search did not go through." with "Search again" | 30 s |
| 70 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 60 s |
| 71 | Offline | Click "Retry" | One message, one answer | 60 s |
| 72 | Refresh | Reload | The page loads and the panel opens again by itself on the same view | 30 s |
| 73 | Refresh | Look | The conversation is still there with each message once | 30 s |
| 74 | Session ends while idle | Set up SIGN-IN free | The chat page | 60 s |
| 75 | Session ends while idle | Open `http://localhost:3000/support` | The Support page | 20 s |
| 76 | Session ends while idle | Click the headset button if the panel is closed | The panel is open | 10 s |
| 77 | Session ends while idle | Click a conversation under "Your conversations" | The conversation with its messages | 20 s |
| 78 | Session ends while idle | Wait 4 minutes | The conversation is still there. It never says "This conversation is no longer available." | 250 s |
| 79 | Session ends while idle | Reload | The panel opens again on the same conversation with its messages | 40 s |
| 80 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 81 | Session ends mid-action | Look at the first tab | The panel is still open. The messages and anything half written are gone, with "You are logged out. Sign in again to see your conversations.", "Sign in to see your conversations" and "Go to support home" | 40 s |
| 82 | Session ends mid-action | Click "Sign in to see your conversations" | The sign-in page | 20 s |
| 83 | Session ends mid-action | Set up SIGN-IN free | The Support page again, with the panel open on that conversation and its messages. An account that did not start it reads "This conversation is no longer available." and none of its words | 60 s |
| 84 | Session ends mid-action | Set up GATE-FAILING with the conversation open | The gate's page says "Network gate: Server errors" | 3 s |
| 85 | Session ends mid-action | Type `QA left behind` in the message box | The words are in the box | 2 s |
| 86 | Session ends mid-action | Click "Send message" | "Support could not be reached just now. Try again in a moment." with "Retry" and "Delete" | 30 s |
| 87 | Session ends mid-action | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 88 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 89 | Session ends mid-action | Set up SIGN-IN premium in the second tab | The chat page | 60 s |
| 90 | Session ends mid-action | Look at the first tab, without a reload | "This conversation is no longer available." Neither `QA left behind` nor "Retry" shows, and no other words of `free` | 40 s |
| 91 | Session ends mid-action | Set up SIGN-IN free | The chat page | 60 s |
| 92 | Session ends mid-action | Open `http://localhost:3000/support` | The Support page | 20 s |
| 93 | Session ends mid-action | Click the headset button if the panel is closed | The panel is open | 10 s |
| 94 | Session ends mid-action | Click "Back to support home" if a conversation is open | The first view | 5 s |
| 95 | Session ends mid-action | Click "Send us a message" | An empty conversation | 10 s |
| 96 | Session ends mid-action | Type `QA never sent` | The words are in the box | 2 s |
| 97 | Session ends mid-action | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 3 s |
| 98 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 99 | Session ends mid-action | Look at the first tab as soon as the second one says "Logging you out" or is signed out | The panel is still open. Within 5 seconds of the log out the words are gone, on Slow too, with "You are logged out. Sign in again to see your conversations.", "Sign in to see your conversations" and "Go to support home", all three starting at the same edge. It never goes back to "No conversations yet" | 60 s |
| 100 | Session ends mid-action | Look at the top of the page | "Sign in" and "Try chat", no "Open chat" | 5 s |
| 101 | Session ends mid-action | Click "Go to support home" in the panel, then "Send us a message" | An empty conversation with an empty message box | 10 s |
| 102 | Session ends mid-action | Type `QA after the log out` | The words are in the box | 2 s |
| 103 | Session ends mid-action | Wait 60 seconds | The panel is still open on that conversation with `QA after the log out` in the box | 65 s |
| 104 | Session ends mid-action | Clear the message box | The box is empty | 2 s |
| 105 | Session ends mid-action | Click "Back to support home" | The first view | 5 s |
| 106 | Session ends mid-action | Click "Close support" | The panel is closed | 5 s |
| 107 | Session ends mid-action | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 108 | Session ends mid-action | Set up SIGN-IN premium in the first tab | The chat page | 60 s |
| 109 | Session ends mid-action | Open `http://localhost:3000/support` in the first tab | The Support page with the panel closed | 20 s |
| 110 | Session ends mid-action | Click the headset button, then "Send us a message" | An empty conversation with an empty message box; `QA never sent` is nowhere | 10 s |
| 111 | Session ends mid-action | Type `QA second` | The words are in the box | 2 s |
| 112 | Session ends mid-action | Set up SESSION-END | The second tab is signed out | 40 s |
| 113 | Session ends mid-action | Click "Sign in to see your conversations" | The sign-in page | 20 s |
| 114 | Session ends mid-action | Set up SIGN-IN free | The Support page again, with the panel open on an empty conversation | 60 s |
| 115 | Session ends mid-action | Click "Back to support home" | The first view | 5 s |
| 116 | Session ends mid-action | Click "See all conversations" | "Your conversations". The button needs more than three conversations; with fewer, mark this and the next two steps BLOCKED | 10 s |
| 117 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 60 s |
| 118 | Session ends while idle | Wait 90 seconds | The list is gone, with "Your session has ended. Sign in again to see your conversations." and "Sign in to see your conversations", which leads back to the list | 95 s |

### Pass

Every question was sent once and answered once, a failure kept the words with a way to retry, and the button showed only on help pages.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the question, the page and the conversation's state.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private windows, run `pnpm dev:accounts reset free`.

## Flow SUPPORT-CHAT-02: Ask for a person, rate and close

Covers: `panel:web/messenger-human-request`, `panel:web/messenger-resolution`, `panel:web/messenger-action-card`, `panel:web/messenger-claimable`, `panel:web/messenger-missing`, `panel:web/messenger-home`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/support` signed in as `free` (Set up SIGN-IN free), window 1280 by 800, gate on Normal.
- State: handovers land in the local desk. Write only test words.
- Anchors: the headset button "Support" at the bottom right; in the panel "Talk to a person". The panel is headed "AGI Workforce Support".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the headset button | "Talk to a person" is offered | 10 s |
| 2 | Click "Talk to a person" | A form "Talk to a person", "A support specialist reads this conversation and replies here. The assistant stops answering while a person has it.", "What is it about?", "Choose a topic (optional)", "Anything the specialist should know (optional)", a ticked box "Attach diagnostics: your build, platform, language, time zone, window size and the last few errors this browser recorded. On unless you turn it off." (signed in only; signed out there is "Your email" with "You are not signed in, so the team needs an address to reach you." instead), "Review what is sent", "Cancel" and "Request a person" | 10 s |
| 3 | Click "Choose a topic (optional)" | "Account access", "Billing", "Refund", "Subscription", "Usage and limits", "Technical problem", "Models", "Integrations", "Privacy", "Accessibility barrier", "Feedback", "Something else" | 3 s |
| 4 | Choose "Technical problem" | It is shown | 3 s |
| 5 | Type `QA handover` in "Anything the specialist should know (optional)" | The words are in the box | 3 s |
| 6 | Click "Review what is sent" | "Preparing", then a block of text with the diagnostics, and the link reads "Refresh what is sent" | 20 s |
| 7 | Click "Request a person" | "Sending request", then the form closes, "QA handover" is in the conversation as your message and a banner at the top says "Waiting for a person from the support team." | 30 s |
| 8 | Look | The box has the grey words "Add anything else for the specialist" and there is no "Talk to a person" under it. After staff reply they read "Reply to the support team" | 5 s |
| 9 | Type `QA more` | The words stand in the field | 2 s |
| 10 | Click "Send message" | It appears once | 20 s |
| 11 | Wait for staff to reply and resolve (see `support/desk.md`) | The reply shows under the staff name with "Support team" and "Person"; then "Did the support team resolve this?" with "Yes, it is resolved" and "No". "No" answers "Tell us what is still wrong and your case opens again." with the cursor in the message box | 120 s |
| 12 | Click "Yes, it is resolved" | "How was your support?" with five buttons 1 to 5 and "1 is very poor, 5 is excellent.". The buttons are read aloud "1 of 5, Very poor", "2 of 5, Poor", "3 of 5, Okay", "4 of 5, Good" and "5 of 5, Excellent" | 10 s |
| 13 | Click "4" | "Thanks. Your rating helps the support team." | 10 s |
| 14 | Click "Back to support home" | "I cannot sign in to my account" is under "Common questions" | 5 s |
| 15 | Click "I cannot sign in to my account" | An answer, then "Did that solve it?" with "Yes, it is resolved" and "No, talk to a person". If the assistant only asks a question back, or runs on the test model, this line does not show; write that | 60 s |
| 16 | Type `Please cancel my subscription` | The words stand in the field | 2 s |
| 17 | Click "Send message" | An answer. It may hold a card with "Review and confirm"; with no card, as always with the test model, mark the next two steps BLOCKED | 60 s |
| 18 | Click "Review and confirm" | "Checking it against your account", then a button starting "Confirm:" and "Not now". After a real confirm the button would read "Working on it"; a refused offer says why with "Ask again" | 30 s |
| 19 | Click "Not now" | The card shows "Review and confirm" again and nothing was changed | 5 s |
| 20 | Open `http://localhost:3000/support` in a new private window | The page with the headset button | 20 s |
| 21 | Click the headset button, then "Send us a message" | An empty conversation | 10 s |
| 22 | Type `QA signed out` | The words stand in the box | 2 s |
| 23 | Click "Send message" | Your words and one answer | 60 s |
| 24 | Set up SIGN-IN free in that window | The chat page | 90 s |
| 25 | Open `http://localhost:3000/support` | The support page | 20 s |
| 26 | Look at the panel, which opens on your conversation (the headset button opens it if it is closed) | "You started this conversation in this browser before you signed in. Add it to your account to read it and go on with it." with "Add to my account" and "Go to support home". Behind "Go to support home" the same conversation is under "Conversations from this browser while signed out". A panel left open on the conversation in another tab of that window says the same a few seconds after returning to it, with no reload | 20 s |
| 27 | Click "Add to my account" | A dialog "Add this conversation to your account?" that says it will be attached to the account and cannot be undone from here, with "Add to my account" and "Cancel" | 5 s |
| 28 | Click "Add to my account" in the dialog | The conversation opens in place with "QA signed out", and is in your list | 20 s |
| 29 | Look | With more than three conversations the first view shows "See all conversations"; behind it "Your conversations", "New conversation" and, after a long list, "Show older conversations". A conversation opened from an email link says "Opened from an email link: you can read and reply here." with "Sign in to do more"; that needs test mail: BLOCKED | 5 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 40 s |
| 31 | Loading | Click "Request a person" on a new form | "Sending request" with a ring and the button greyed out for at least 5 seconds | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 3 s |
| 33 | Repeated press | Rapid-click "Request a person" on a new form | One handover; the desk shows one case | 40 s |
| 34 | Session ends while idle | Open the form | The form "Talk to a person" | 30 s |
| 35 | Session ends while idle | Set up SESSION-REVOKED | The first browser still shows its page | 30 s |
| 36 | Session ends while idle | Click "Request a person" | The form asks for "Your email", or a red line that the conversation is gone or the session ended, or the panel starts over; no case is filed under the account. Write which | 30 s |
| 37 | Session ends mid-action | Type in the details | The words stand in the field | 2 s |
| 38 | Session ends mid-action | Set up SESSION-END in another tab | The second tab is signed out | 30 s |
| 39 | Session ends mid-action | Look at the panel | The panel is still open and says "You are logged out. Sign in again to see your conversations." The details are gone, and "Go to support home" shows none of the account's conversations | 30 s |
| 40 | Input limits | Click "Request a person" signed out with "Your email" empty | "Enter the email address the team should reply to." | 5 s |
| 41 | Input limits | Paste 2100 letters into the details | 2,000 stay | 5 s |
| 42 | Input limits | Type `not-an-address` in "Your email" | The words stand in the field | 2 s |
| 43 | Input limits | Click "Request a person" | "Enter the email address the team should reply to." and nothing is sent | 10 s |
| 44 | Empty | Click "Cancel" on the form | The form closes and the message box is back; nothing was sent | 5 s |
| 45 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 3 s |
| 46 | Error | Click "Request a person" on a filled form | A red line under the form: "Support could not be reached just now. Try again in a moment." with "Email contact@agiworkforce.com instead". The typed details stay | 30 s |
| 47 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 30 s |
| 48 | Error | Click "Request a person" | One handover: the waiting banner | 30 s |
| 49 | Error | Look | An action card can say "This can no longer be done from here.", "Sign in to do this from your account.", "Too many attempts just now. Try again shortly." or "Please set up" the action "again."; an old mail link says "This link has expired. Sign in, or start a new conversation.", or signed in "This link has expired. Your conversations are on the support home.", with "Go to support home". Each needs that state: write what you saw | 5 s |
| 50 | Offline | Set up BROWSER-OFFLINE | Chrome's Network panel says "Offline" | 20 s |
| 51 | Offline | Click "Yes, it is resolved" on a case staff resolved | A red line "You appear to be offline. Check your connection and try again."; the question stays | 20 s |
| 52 | Offline | Set up BROWSER-ONLINE | Chrome's Network panel says "No throttling" | 20 s |
| 53 | Offline | Click "Yes, it is resolved" | "How was your support?" with the buttons 1 to 5 | 20 s |
| 54 | Refresh | Reload | The same page, loaded again | 30 s |
| 55 | Refresh | Look | The same conversation: waiting, answered or closed; a question you already answered is not asked again | 30 s |
| 56 | Session ends mid-action | Open `http://localhost:3000/support` in a new private window | The page with the headset button | 20 s |
| 57 | Session ends mid-action | Click the headset button, then "Send us a message" | An empty conversation | 10 s |
| 58 | Session ends mid-action | Type `QA second visitor` | The words stand in the box | 2 s |
| 59 | Session ends mid-action | Click "Send message" | Your words and one answer | 60 s |
| 60 | Session ends mid-action | Set up SIGN-IN free in a second tab of that window | The chat page | 90 s |
| 61 | Session ends mid-action | Click "Add to my account" in the first tab, behind "Go to support home" if it is not on screen | "Add this conversation to your account?" | 20 s |
| 62 | Session ends mid-action | Set up SESSION-END in the second tab | The second tab is signed out | 40 s |
| 63 | Session ends mid-action | Set up SIGN-IN premium in the second tab | The chat page | 90 s |
| 64 | Session ends mid-action | Look at the first tab, without a reload | The question is gone, and `QA second visitor` is not in the list of `premium` under "Your conversations" | 10 s |

### Pass

A person was asked once, the customer saw each state in words, and nothing was done to the account without a confirmation.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the case reference.

### Reset

1. Ask staff to close the cases, set up GATE-NORMAL and BROWSER-ONLINE, and run `pnpm dev:accounts reset free`.
