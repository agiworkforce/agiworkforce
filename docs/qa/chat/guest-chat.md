# Chat without an account

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The chat a visitor gets without signing in: the age question, sending, the daily limit and the way to sign up.

## Covers

- `panel:web/guest-chat`
- `panel:web/guest-age-step`

## Set up for this file

Do these once. Without them the page asks to sign in, or every message is refused.

1. In `apps/web/.env.local` add the line `AGI_KV_PROVIDER=memory`, unless the file already names an Upstash or Redis store.
2. Switch the guest chat on. From the repository folder run this as one line: `psql "$(grep -E '^DATABASE_URL=' apps/web/.env.local | tail -1 | cut -d= -f2- | tr -d '"')" -c "insert into feature_flag_definitions (key, default_variant) values ('guest.chat','on') on conflict (key) do update set default_variant='on', kill_switch=false, archived_at=null"`
3. Restart the web server (Terminal 2). The switch is read again within 30 seconds.
4. To switch it off after the run, run the same line with `default_variant='off'` in place of `default_variant='on'`.

The page says 20 messages a day. `AGI_RATE_LIMIT_SCALE` does not change that count.

## Flow CHAT-GUEST-01: Ask a question without an account

Covers: `panel:web/guest-chat`, `panel:web/guest-age-step`

First run: to confirm

### Preconditions and visual anchors

- Start: a new private window at `http://localhost:3000/chat`, account `none`, window 1280 by 800, gate on Normal. If a cookie notice shows, click "Necessary only".
- State: "Set up for this file" is done.
- Anchors: the AGI mark and "AGI" at the top left; "Log in" and "Sign up for free" at the top right; "What do you want to get done?" in the middle; under it a box with "Your age" and "Continue".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look | "Your age", "This service is for adults. You must be at least 18 years old to use it.", a short field and "Continue"; no message box | 10 s |
| 2 | Click "Continue" | "Enter your age in years to continue." in red under the field, and the cursor in the field | 3 s |
| 3 | Type `17` | The field holds "17" | 2 s |
| 4 | Click "Continue" | "You must be at least 18 years old to continue." | 3 s |
| 5 | Clear the field | It is empty | 2 s |
| 6 | Type `30` | The field holds "30" | 2 s |
| 7 | Click "Continue" | A message box ("Message input") with the grey words "Ask AGI", "Without an account you can send 20 messages a day." and "By messaging AGI, you agree to our Terms of Use and have read our Privacy Policy." | 5 s |
| 8 | Click "Terms of Use" | The terms page | 10 s |
| 9 | Go back | The guest chat with the message box; the age is not asked again | 10 s |
| 10 | Click "Privacy Policy" | The privacy page | 10 s |
| 11 | Go back | The guest chat with the message box | 10 s |
| 12 | Type `QA short` | The words are in the box and the round arrow button at its right turns dark ("Send message") | 2 s |
| 13 | Press Return | "QA short" at the right, "Short answer from the test model." under it, the box moved to the bottom, and "19 messages left today without an account. Sign up for free" (a lower number on a later run) | 30 s |
| 14 | Type `QA long` | The words are in the box | 2 s |
| 15 | Press Return | Numbered lines appear one after the other and the round button is a square ("Stop generation") | 10 s |
| 16 | Type `Next question` | The words are in the box; the button stays a square | 2 s |
| 17 | Press Return | Nothing is sent and the words stay in the box | 2 s |
| 18 | Click the square | The lines stop, the text so far stays and the button is the arrow again. The count of messages left is one lower than at step 13 | 3 s |
| 19 | Clear the message box | The grey words "Ask AGI" are back | 2 s |
| 20 | Click "Sign up for free", top right | The sign-up page | 10 s |
| 21 | Go back | The guest chat, empty: the greeting, the box and "Without an account you can send 20 messages a day." | 10 s |
| 22 | Click "Log in" | The sign-in page | 10 s |
| 23 | Go back | The guest chat | 10 s |
| 24 | Click the AGI mark ("AGI") | The home page | 10 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Open `http://localhost:3000/chat` | The top row and the policy line can show over an empty space where the box goes; then the box. The age question and the box never follow one another | 60 s |
| 27 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Repeated press | Reload | The empty guest chat | 10 s |
| 29 | Repeated press | Type `QA echo once` | The words are in the box | 2 s |
| 30 | Repeated press | Press Return | "once" is answered | 30 s |
| 31 | Repeated press | Type `QA echo twice` | The words are in the box | 2 s |
| 32 | Repeated press | Double-click the arrow ("Send message") | "QA echo twice" stands once and Terminal 1 prints at most one numbered line for it. The second press lands on the square, so the answer can be missing or cut | 30 s |
| 33 | Session ends while idle | Wait | A visitor has no session: the page stays as it is and no sign-in page comes | 10 s |
| 34 | Session ends mid-action | Type `Half a question` | The words are in the box | 2 s |
| 35 | Session ends mid-action | Set up SIGN-IN free | The signed-in chat with a sidebar, in place of the guest page | 15 s |
| 36 | Session ends mid-action | Open `http://localhost:3000/chat` in a new private window | The age question; "Half a question" is nowhere, a guest's words are never kept | 10 s |
| 37 | Input limits | Type `abc` | The field holds "abc" | 2 s |
| 38 | Input limits | Click "Continue" | "Enter your age in years to continue." | 3 s |
| 39 | Input limits | Clear the field | It is empty | 2 s |
| 40 | Input limits | Type `1210` | The field holds "121": it takes three characters | 2 s |
| 41 | Input limits | Click "Continue" | "Enter your age in years to continue." | 3 s |
| 42 | Input limits | Clear the field | It is empty | 2 s |
| 43 | Input limits | Type `18` | The field holds "18" | 2 s |
| 44 | Input limits | Click "Continue" | The message box | 5 s |
| 45 | Input limits | Type one space | The arrow stays greyed out | 2 s |
| 46 | Input limits | Press Return | Nothing is sent | 2 s |
| 47 | Input limits | Clear the message box | The grey words are back | 2 s |
| 48 | Input limits | Type `QA echo <b>😀 سلام` | The words are in the box | 2 s |
| 49 | Input limits | Press Return | Your bubble and the answer both show "<b>😀 سلام" with the tag as typed, nothing bold | 30 s |
| 50 | Input limits | Run `head -c 8001 /dev/zero \| tr '\0' a \| pbcopy` | Terminal is ready for the next command | 3 s |
| 51 | Input limits | Press Command V in the message box | The box grows to a few lines of "a" and scrolls; there is no character counter | 3 s |
| 52 | Input limits | Press Return | "Chat without an account takes text only: up to 40 messages of 8000 characters. Sign in to attach files or use tools." above the box, and the long text is back in the box | 15 s |
| 53 | Empty | Reload | The greeting, no messages, the empty box and "Without an account you can send 20 messages a day."; the age is not asked again | 10 s |
| 54 | Empty | Type `QA empty` | The words are in the box | 2 s |
| 55 | Empty | Press Return | Your message, then a warning line "The model returned no response for this turn. Retry, or rephrase your message." with "Retry" | 60 s |
| 56 | Error | Type `QA error` | The words are in the box | 2 s |
| 57 | Error | Press Return | Under your message a line with a warning sign, "The model failed to produce a response. Try again in a moment." and "Retry"; no words of the test model's own | 60 s |
| 58 | Error | Rapid-click "Retry" | The line leaves while one new try runs, then comes back. "QA error" still stands once | 60 s |
| 59 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 60 | Error | Type `QA short` | The words are in the box | 2 s |
| 61 | Error | Press Return | "Your message could not be sent. Try again." above the box, "QA short" back in the box and gone from the transcript | 30 s |
| 62 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 63 | Offline | Press Return | "Could not reach the server." above the box and "QA short" still in the box | 15 s |
| 64 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 65 | Offline | Press Return | The warning line leaves and "Short answer from the test model." comes | 30 s |
| 66 | Refresh | Reload | The messages are gone: a guest chat is not saved | 10 s |

### Pass

No message left before an age of 18 or more was given, one press sent one message, refused words came back to the box, and nothing was saved.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word and the number of messages left.

### Reset

1. Set up GATE-NORMAL and close the private windows. A guest chat leaves nothing to delete.
2. As `free` log out.

## Flow CHAT-GUEST-02: The day's limit is reached

Covers: `panel:web/guest-chat`

First run: to confirm

### Preconditions and visual anchors

- Start: "Set up for this file" is done. Add the line `GUEST_CHAT_DEVICE_SPEND_MICROUSD_PER_DAY=0` to `apps/web/.env.local` and restart the web server. Then a new private window at `http://localhost:3000/chat`, account `none`.
- State: gate on Normal. With this line no guest message is admitted, so the limit screen shows on the first send.
- Anchors: "Your age" with "Continue".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Type `30` in the field | The field holds "30" | 5 s |
| 2 | Click "Continue" | The message box | 5 s |
| 3 | Type `QA short` | The words are in the box | 2 s |
| 4 | Press Return | "You have reached today’s limit for chatting without an account. Sign in to keep going." with "Log in" and "Sign up for free"; under it the message box still holds "QA short" and its arrow is greyed out; no answer | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Look | No ring and no empty space is left over under the box | 2 s |
| 6 | Repeated press | Rapid-click the greyed out arrow | Nothing is sent | 3 s |
| 7 | Session ends while idle | Wait | A visitor has no session: the page stays | 10 s |
| 8 | Session ends mid-action | Click "Log in" under the sentence | The sign-in page | 10 s |
| 9 | Refresh | Go back | The guest chat with an ordinary message box again: the limit shows only after the next send | 10 s |
| 10 | Input limits | Type `QA short` | The words are in the box | 2 s |
| 11 | Empty | Press Return | The same limit sentence, with no messages above it | 15 s |
| 12 | Error | Click "Sign up for free" under the sentence | The sign-up page | 10 s |
| 13 | Offline | Set up BROWSER-OFFLINE | The list in Chrome's Network tab says "Offline" | 2 s |
| 14 | Offline | Go back | The guest chat or the browser's offline page. Write which | 10 s |
| 15 | Offline | Set up BROWSER-ONLINE | The list says "No throttling" | 2 s |
| 16 | Refresh | Reload | The guest chat with the message box, without the age question | 10 s |

### Pass

The limit was said in words with both ways to go on, and no model was asked: Terminal 1 printed no numbered line.

### Fail

Take a screenshot of the whole window, and write the step number and what you saw word for word.

### Reset

1. Set up BROWSER-ONLINE and close the private window.
2. Remove the line `GUEST_CHAT_DEVICE_SPEND_MICROUSD_PER_DAY=0` and restart the web server.
