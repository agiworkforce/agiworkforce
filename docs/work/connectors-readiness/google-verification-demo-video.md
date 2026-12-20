# Google verification demo video: shooting script

Status: In progress (temporary operational work; delete once Google has verified the app)
Owner: the session the founder started on 2026-12-19
Last updated: 2026-12-20

The video Google's OAuth verification team asks for before it verifies the data access of the
Google Cloud project `agi-workforce-connectors`. The script lists every shot in order: what must be
on screen, what to do, and the words to speak. The same words work as on-screen captions if the
video has no voice. State of the submission and what is still open:
[README.md](README.md). Setup of the Google project: `docs/development/connectors-setup.md`.

**Recorded on 2026-12-19.** The video exists: 8 minutes 31 seconds, 1920 by 1424, narrated and
captioned, cut from screen recordings of the real flows in the local test build with the founder's
Google account. It follows this script except shot 7, which was not recorded (see "Decided before
recording"). It is not in the repository: it is on the founder's Mac at
`tmp/google-verification-demo/agiworkforce-google-oauth-demo.mp4` in the main checkout, with the
edit list (`edit.json`) beside it. What is left is under "After recording", from step 3.

**Uploaded on 2026-12-19.** The founder asked for the upload: a compact copy of the same video
(`agiworkforce-google-oauth-demo-upload.mp4`, HEVC, 9 MB, because the in-app browser's upload
takes at most 10 MB) is on the `agiworkforce` YouTube channel as Unlisted, titled
`AGIWORKFORCE: Google OAuth verification demo`. The link is in YouTube Studio and is not written
here, because an unlisted link is its only protection. The channel's picture is the current mark.
The founder also asked the same day for every bug found while recording to be fixed and allowed
a new recording; the link that goes to Google is the one for the recording made on the fixed
build, so nothing has been pasted into Data Access yet.

**Second recording, made on 2026-12-20.** It was made on the build that carries the fixes found
while recording: reasoning effort on (the account default, set in Settings, General), a question
about the person's own mail, calendar or files running no web search, and Send on the email card
moving the saved draft to Sent instead of leaving a copy in Drafts. It is 8 minutes 42 seconds,
`agiworkforce-google-oauth-demo-v2.mp4` beside the first, and its compact copy is on the channel
as Unlisted, titled `AGIWORKFORCE Google OAuth verification demo (second recording)`.

**Third cut, made on 2026-12-20, and the one to submit.** After the second recording every Google
connector began asking for the sign-in scopes, Gmail included, so the app can name the connected
Google account (`be47e8e377`). That changed what Gmail's connect shows: Google's sign-in page now
comes before the Gmail consent screen, and the Gmail page in Settings names the account. The four
connects and the controls page (shots 3, 8, 11, 14 and 17) were recorded again in one pass, in
the order the video shows them, after disconnecting all four connectors; the use shots (4 to 6,
9, 10, 12, 13, 15, 16) and shots 1, 2 and 18 are the second recording's and still match the
build. The cut is 8 minutes 57 seconds, 1920 by 1386, 69 beats:
`agiworkforce-google-oauth-demo-v3.mp4`, with its edit list and cut points in `v3-edit/` beside
it. Its compact copy (`agiworkforce-google-oauth-demo-v3-upload.mp4`, 9 MB) is on the channel as
Unlisted, titled `AGIWORKFORCE Google OAuth verification demo (third recording)`. The link is in
YouTube Studio and is not written here. Nothing has been pasted into Data Access: the founder
watches the video first. The two earlier uploads are still on the channel, Unlisted.

Setup that was checked and is ready to reuse:

- The tools and the edit list are beside the video: `make_edit.py` writes `edit.json`, one beat
  per caption with its raw recording, start, end and speed; a beat is stretched to its narration.
- Capture: set the in-app browser tab to a 1440 by 900 page size and record the screen region
  `720,44,1440,940` (points, on the 2560 by 1440 display), which is the address bar plus the page.
  The page size is cleared when a turn ends, so set it again before each recording. System
  notification banners appear to the right of that region and stay out of the picture; check each
  raw recording for anything else that drifted in.
- Before recording, disconnect all four Google connectors in the app so each connect shows the
  full consent screen. Disconnecting only one is not enough: on 2026-12-20, with Gmail alone
  disconnected, Google showed "AGIWORKFORCE already has some access" and no checkboxes. With all
  four disconnected Google treated the next connect as a first sign-in, which also shows that
  disconnecting the last Google connector revokes the app's access at Google.
- Each recording leaves its own items in the Google account and nothing there is deleted. The
  first left a "Budget review" event on 2026-12-20 at 3 pm, an "AGI demo summary" document and a
  reply draft in the sample thread; the second left an "AGI demo budget review" event on
  2026-12-21 at 3 pm, a "Drive demo summary" document and a sent email "Budget sheet for
  Thursday". Ask for a new subject, document name and event name each time so the Google tabs
  show one new item, and open Gmail, Drive and Calendar by searching for the sample item's exact
  name, never on a folder view.
- Nothing is pasted into Data Access until the founder has watched the new video.

## What Google checks

Read on 2026-12-19 from Google's own pages
([Demo video](https://support.google.com/cloud/answer/13804565),
[Verification requirements](https://support.google.com/cloud/answer/13464321),
[Verification FAQ](https://support.google.com/cloud/answer/9110914)):

1. The whole flow of the app, including every OAuth consent flow it has. We have four, one per
   connector, so all four are shown.
2. The complete consent screen, in English (language control at its bottom left), listing exactly
   the scopes in the submission.
3. The browser address bar on the consent screen showing the app's OAuth client ID.
4. The app's name and logo as submitted: AGIWORKFORCE and the ribbon mark.
5. One real use of every sensitive and restricted scope.
6. Narration, spoken or as text, that calls out where each of these is met.
7. The video on YouTube with visibility Unlisted, its link pasted into Data Access in the Google
   Auth Platform.

The Cloud console adds one rule for an app that is already public: do not turn unverified scopes
on for production traffic to record the video; record on a staging build instead. The page Google
shows an unverified app ("Google hasn't verified this app") is expected and must stay in the video.

## Scopes and where each is shown

| Scope                | Google's wording on the consent screen                                                   | Kind          | Shots  |
| -------------------- | ---------------------------------------------------------------------------------------- | ------------- | ------ |
| `gmail.readonly`     | View your email messages and settings                                                    | Restricted    | 3, 4   |
| `gmail.compose`      | Manage drafts and send emails                                                            | Restricted    | 3, 5-6 |
| `drive.readonly`     | See and download all your Google Drive files                                             | Restricted    | 8, 9   |
| `drive.file`         | See, edit, create, and delete only the specific Google Drive files you use with this app | Not sensitive | 8, 10  |
| `calendar.readonly`  | See and download any calendar you can access using your Google Calendar                  | Sensitive     | 11, 12 |
| `calendar.events`    | View and edit events on all your calendars                                               | Sensitive     | 11, 13 |
| `contacts.readonly`  | See and download your contacts                                                           | Sensitive     | 14, 15 |
| `directory.readonly` | See and download your organization's Google Workspace directory                          | Sensitive     | 14, 16 |

Every connector also asks for the sign-in scopes `openid` and `userinfo.email`, and the app uses
the email address to name the connected account. Contacts alone also asks for `userinfo.profile`,
which its own-profile tool reads. The class Google gives these scopes is the console's to say;
the compliance record marks it unknown. The cuts were recorded before the request was narrowed
on 2026-12-20: Drive and Calendar asked for `profile` and `userinfo.profile` in all three, and
Gmail asked for them in the third cut only (it asked for no sign-in scope in the first two). So
the third cut's Gmail, Drive and Calendar consent screens list one permission more than a consent
screen does now, which matters because the video must show the consent screen as users meet it.

## Decided before recording

- **`gmail.send` left the submission.** The Gmail connect flow asks for `gmail.compose`, which
  already covers sending, and no flow in the app asks for `gmail.send`: the connect dialog and the
  reconnect link both send `gmail.readonly` and `gmail.compose` (authorize URLs read on
  2026-12-19). The send-only consent flow shot 7 describes does not exist, and trying it found an
  email card with no way to reconnect (fixed in `35b20d4cd8`) and
  `WEB-CONNECTOR-STEPUP-SCOPE-LIST-WRONG-01`. Google
  rejects a scope the video does not show, so `gmail.send` was removed from Data Access on
  2026-12-19 and its sentence taken out of the sensitive-scope justification. The submission now
  lists eleven scopes. The code no longer admits `gmail.send` either: the Gmail ceiling is
  `gmail.readonly` and `gmail.compose`, and a send refused for want of a scope asks to reconnect
  for compose.
- **The scopes requested equal the scopes submitted.** `drive.metadata.readonly` was taken out of
  the local Drive scope list before recording; the Drive consent screen in the video shows
  `drive.readonly` and `drive.file` only.
- **The account in the video.** Everything on screen goes to Google's reviewers. Use a Google
  account whose inbox, Drive, calendar and contacts you are content to show, and keep every
  request in the video narrow enough to return only the sample items below.

## Prepare

In the Google account used for the video:

1. An email in the inbox, sent from the account to itself. Subject: `AGI connector demo`. Body:
   `The quarterly planning meeting moves to Thursday at 3 pm. Please bring the budget sheet.`
2. A Google Doc in Drive named `AGI Drive connector demo`. Body:
   `Q3 budget summary. Marketing 12,000. Engineering 30,000. Total 42,000.`
3. A contact named `Dana Demo` with the email address `dana.demo@example.com`.
4. A calendar event tomorrow from 10:00 to 10:30 named `AGI demo standup`.

In the app (the staging build, signed in to a test account on a paid plan):

5. Disconnect Gmail, Google Drive, Google Calendar and Google Contacts, and remove AGIWORKFORCE at
   `https://myaccount.google.com/permissions`, so each connect in the video shows the full consent
   screen.
6. Tool approvals at their default, a managed Claude model selected, dark or light theme left as
   it is, browser zoom at 100 percent.

Recording:

7. One browser window, in English, with the address bar visible. Close other tabs and hide the
   bookmarks bar.
8. Record at 1080p or higher. On macOS press Shift-Command-5, choose the browser window and start.
9. Never show a password, a verification code, a client secret or a token. Pause the recording for
   any password prompt.
10. Aim for six to eight minutes. Cut waiting time, never cut a consent screen.

## Script

Each shot gives the screen, the action and the narration. Narration in quotation marks is spoken
or shown as a caption, word for word.

### Shot 1. Who we are

- **Screen:** `https://agiworkforce.com`, the public home page, scrolled to the top, then to the
  footer where the Privacy and Terms links are.
- **Action:** Scroll once from the top to the footer and stop on the two links.
- **Say:** "This is AGIWORKFORCE, an AI assistant for chat, code and research. This video shows
  how it uses Google account data, for the OAuth verification of the Google Cloud project A G I
  workforce connectors. Our home page links to the privacy policy and the terms of service."

### Shot 2. The app and its connectors

- **Screen:** The staging build, signed in, on a new chat. Then Settings, open on the connectors
  list, with Gmail, Google Drive, Google Calendar and Google Contacts each showing Connect.
- **Action:** Open Settings from the account menu. Open the connectors list. Stop with the four
  Google connectors in view.
- **Say:** "This is our staging build. Google data is reached only through connectors, and a
  connector does nothing until the user connects it here. None of the four Google connectors is
  connected yet. The app has one OAuth client, a web application, and one consent flow for each
  connector. We show all four."

### Shot 3. Connect Gmail: consent for `gmail.readonly` and `gmail.compose`

- **Screen, in order:**
  1. Our own dialog titled "Connect Gmail?" with the heading "Before you connect" and the buttons
     Allow and Deny.
  2. Google's account chooser.
  3. Google's page "Google hasn't verified this app". A short Google page follows it for every
     connector, because each also asks for the sign-in scopes: "Sign in to AGIWORKFORCE", listing
     the name, email address and profile picture, on the first connect (Gmail's, in the video),
     and "You're signing back in to AGIWORKFORCE" after that.
  4. Google's consent screen: the AGIWORKFORCE name and logo at the top, the two permissions
     "View your email messages and settings" and "Manage drafts and send emails" with their
     checkboxes, English in the language control at the bottom left.
  5. The address bar with the part that starts `client_id=` readable. The video shows it on the
     account chooser, enlarged, where the address begins with it.
  6. The app again, with Gmail showing Connected and the account's address.
- **Action:** Press Connect on Gmail. Press Allow in our dialog. Choose the account. On the
  unverified page press "Go to AGIWORKFORCE (unsafe)" (on 2026-12-20 the page showed that link
  without an Advanced step). On the consent screen hold
  still for three seconds, click the address bar, hold for three seconds, then tick both
  permissions and press Continue.
- **Say, on our dialog:** "Before Google is involved, the app explains what connecting means and
  the user chooses Allow or Deny."
- **Say, on the unverified page:** "Google shows this page because the app is not verified yet."
- **Say, on Google's sign-in page:** "Google confirms the sign-in details the app receives: name,
  email address and profile picture. The email address labels the connection, so the user can
  see which Google account is connected."
- **Say, on the consent screen:** "This is the Google consent screen for the Gmail connector. It
  names AGIWORKFORCE and shows our logo. The language is English. It asks for two Gmail
  permissions: View your email messages and settings, which is the scope gmail dot readonly, and
  Manage drafts and send emails, which is gmail dot compose. The address bar shows our OAuth client
  ID."
- **Say, back in the app:** "Gmail is connected. Nothing has been read yet."

### Shot 4. Use of `gmail.readonly`: find and read one message

- **Screen:** A new chat. The request typed in full. The assistant's answer with the Gmail tool
  calls shown above it (search threads, get thread). The answer quotes the sample message.
- **Action:** Send: `Find the email with the subject "AGI connector demo" in my Gmail and tell me
what it says.` Wait for the answer. Open the tool call so its name and the connector are visible.
- **Say:** "The user asks a question about their mail. The assistant searches Gmail for that one
  message and reads it. This is the only reason we ask for gmail dot readonly: to search and read
  mail when the user asks. Reading a message body needs this scope; the metadata scope cannot read
  it. There is no background sync and no index of the mailbox."

### Shot 5. Use of `gmail.compose`: write a draft

- **Screen:** The same chat. The approval card for creating a draft, with Allow once. Then the
  email card with To, Subject and the body, each editable, and its Send button. Then Gmail itself,
  in a second tab, open on Drafts with the same draft at the top.
- **Action:** Send: `Draft an email from me to my own address with the subject "Budget sheet for
Thursday", saying I will bring the budget sheet to the meeting.` Use a subject no earlier
  recording used, so Gmail's Drafts and Sent searches show one item. Press Allow once on the
  approval card. When the email card appears, switch to
  the Gmail tab, open Drafts and open the draft.
- **Say:** "The user asks for a draft. Writing to the mailbox needs approval, so the app asks
  first. The assistant then creates a draft in the user's Gmail, shown here as a card the user can
  edit. This is the same draft in Gmail's Drafts folder. Creating drafts is why we ask for gmail
  dot compose. Nothing has been sent."

### Shot 6. Use of `gmail.compose`: send, only when the user presses Send

- **Screen:** The email card. The confirmation that names the recipient and says a sent email
  cannot be recalled. Then the card reading "Sent to" with the address and time. Then Gmail's Sent
  folder with the message.
- **Action:** Press Send on the card. Read the confirmation. Press Send in the confirmation.
  Switch to the Gmail tab and open Sent.
- **Say:** "A message is sent only when the user presses Send on the card and confirms the
  recipient. The app never sends on its own. The message is now in Gmail's Sent folder."

### Shot 7. Not recorded

`gmail.send` is not in the submission (see "Decided before recording"), so there is no send-only
consent flow to show. The number is kept so the later shots keep theirs.

### Shot 8. Connect Google Drive: consent for `drive.readonly` and `drive.file`

- **Screen:** As in shot 3: our dialog "Connect Google Drive?", the account chooser, the
  unverified page, then the consent screen with "See and download all your Google Drive files" and
  "See, edit, create, and delete only the specific Google Drive files you use with this app", the
  language control on English, and the address bar with `client_id=`. Then Google Drive showing
  Connected.
- **Action:** Settings, connectors, Connect on Google Drive, Allow, choose the account, "Go to
  AGIWORKFORCE (unsafe)", Continue on Google's sign-in page, hold on the consent screen, click the
  address bar, tick both permissions, Continue.
- **Say:** "This is the consent screen for the Google Drive connector, with the same app name
  and logo. It lists only the new permissions: See and download all your Google Drive files,
  which is drive dot readonly, and access to the specific files used with this app, which is
  drive dot file."

### Shot 9. Use of `drive.readonly`: find and read a file the user already has

- **Screen:** A new chat. The request. The Drive tool calls (search files, then read the file).
  The answer with the three figures from the sample document. Then Google Drive in a second tab
  showing the same document.
- **Action:** Send: `Find the document called "AGI Drive connector demo" in my Drive and
summarise it.` Open the tool calls. Switch to the Drive tab and open the document.
- **Say:** "The user asks for a document they already have, by name. The assistant searches the
  user's Drive, finds it and reads it to answer. The user did not pick this file in advance and
  the app did not create it, so drive dot file is not enough for this: finding and reading
  existing files across Drive needs drive dot readonly. The file is read only for this request
  and is not synced or indexed."

### Shot 10. Use of `drive.file`: a file the app creates

Optional. `drive.file` is not a sensitive scope.

- **Screen:** The same chat. The approval card for creating a file. Then Drive with the new
  document.
- **Action:** Send: `Save that summary as a new Google Doc called "Drive demo summary".` (a name
  no earlier recording used). Press Allow once. Open the Drive tab and show the new document.
- **Say:** "When the user asks the assistant to save something, it creates a new file and can
  later change only files it created. That is drive dot file."

### Shot 11. Connect Google Calendar: consent for `calendar.readonly` and `calendar.events`

- **Screen:** As in shot 3 for "Connect Google Calendar?": the consent screen with "See and
  download any calendar you can access using your Google Calendar" and "View and edit events on
  all your calendars", English, the address bar with `client_id=`. Then Google Calendar showing
  Connected.
- **Action:** Connect on Google Calendar, Allow, choose the account, "Go to AGIWORKFORCE
  (unsafe)", Continue on Google's sign-in page, hold, click the address bar, tick both
  permissions, Continue.
- **Say:** "This is the consent screen for the Google Calendar connector. It asks to see the
  user's calendars, which is calendar dot readonly, and to view and edit events, which is calendar
  dot events."

### Shot 12. Use of `calendar.readonly`: read the schedule

- **Screen:** A new chat. The request. The Calendar tool call (list events). The answer listing
  "AGI demo standup" at 10:00.
- **Action:** Send: `What is on my calendar tomorrow?`
- **Say:** "The user asks about their schedule and the assistant reads tomorrow's events to
  answer. The free and busy scope returns no titles, so it could not answer this."

### Shot 13. Use of `calendar.events`: create an event the user asked for

- **Screen:** The same chat. The approval card for creating an event, with Allow once. The
  assistant's confirmation. Then Google Calendar in a second tab showing the new event tomorrow
  at 3 pm.
- **Action:** Send: `Add a 30 minute event called "AGI demo budget review" tomorrow at 3 pm.` (a
  name no earlier recording used). Press Allow once. Switch to the Calendar tab and show the event.
- **Say:** "The user asks for a new event. Changing the calendar needs approval, so the app asks
  first, then creates the event. Here it is in Google Calendar. The read-only scope cannot do
  this, which is why we ask for calendar dot events."

### Shot 14. Connect Google Contacts: consent for `contacts.readonly` and `directory.readonly`

- **Screen:** As in shot 3 for "Connect Google Contacts?": the consent screen with "See and
  download your contacts" and "See and download your organization's Google Workspace directory",
  English, the address bar with `client_id=`. Then Google Contacts showing Connected.
- **Action:** Connect on Google Contacts, Allow, choose the account, "Go to AGIWORKFORCE
  (unsafe)", Continue on Google's sign-in page, hold, click the address bar, tick both
  permissions, Continue.
- **Say:** "This is the consent screen for the Google Contacts connector. It asks to see the
  user's contacts, which is contacts dot readonly, and their organisation's directory, which is
  directory dot readonly. Both are read only."

### Shot 15. Use of `contacts.readonly`: look up a contact

- **Screen:** A new chat. The request. The Contacts tool call (search contacts). The answer with
  Dana Demo's address.
- **Action:** Send: `What is Dana Demo's email address?`
- **Say:** "The user asks for a contact's address, for example to address a draft or an
  invitation, and the assistant looks it up in their contacts."

### Shot 16. Use of `directory.readonly`: look up a colleague

Needs a Google Workspace account. On a personal account say the sentence without the lookup.

- **Screen:** The same chat. The request. The directory tool call. The answer with the colleague's
  name and work address.
- **Action:** Send: `Find` followed by a colleague's first name and `in my organisation's
directory.`
- **Say:** "For a Google Workspace account the same lookup also searches the organisation's
  directory, so the assistant can find a colleague who is not in the user's personal contacts.
  That is directory dot readonly."

### Shot 17. The user's controls

- **Screen:** Settings, the Gmail connector's detail: the connected account, the list of granted
  permissions, Tool permissions with Allow, Ask and Deny for each tool, and Disconnect.
- **Action:** Open Gmail's detail. Show Disconnect without pressing it. Scroll to the connected
  account, then to the granted permissions, open Tool permissions, set one tool to Deny and back
  to what it was.
- **Say:** "The user stays in control. Each tool of a connector can be allowed, asked about every
  time, or denied, and a denial is enforced on our server. Disconnecting removes the connection
  and asks Google to revoke the tokens."

### Shot 18. How the data is handled

- **Screen:** `https://agiworkforce.com/privacy`, the section "Google user data", with the table
  "How we handle Google user data" in view.
- **Action:** Open the privacy policy and scroll to the section. Hold for five seconds.
- **Say:** "Our use of Google user data follows the Google API Services User Data Policy,
  including the Limited Use requirements. Google data is used only for the feature the user asked
  for. It is not used to train AI models, it is not sold and it is not used for advertising.
  Tokens are encrypted and are revoked when the user disconnects. Thank you for reviewing
  AGIWORKFORCE."

## After recording

1. Watch the whole video once against "What Google checks". Every consent screen must be complete
   and every scope in the table must have its shot. Checked on 2026-12-19 from frames of each cut:
   four consent screens complete and in English, the OAuth client ID readable in the address bar,
   one use shown for each of the nine scopes, no mail, file or event on screen other than the
   sample items. Checked again on 2026-12-20 for the third cut: one frame from each of the 38
   re-shot beats against its caption, the four consent screens complete with their two
   permissions each, the client ID readable in the enlarged address bar. The founder watches it
   before anything goes to Google.
2. Upload it to YouTube with visibility Unlisted. Done for all three cuts; the one to submit is
   titled `AGIWORKFORCE Google OAuth verification demo (third recording)`.
3. In the Google Auth Platform open Data Access, paste the link into "YouTube link" and press
   Save. The scope justifications and the feature choices (Drive productivity, Email productivity)
   were saved there on 2026-12-19.
4. Open Verification Center, "Prepare for verification", read the summary and press Confirm. That
   submits the app. Google answers by email to the developer contact address.
5. For the restricted Gmail and Drive scopes Google then asks for a security assessment by an
   assessor it has authorised. Google itself charges nothing; the assessor's price is agreed with
   the assessor, and Google assigns the tier after it reviews the submission
   ([security assessment FAQ](https://support.google.com/cloud/answer/13463817)). The assessment
   is repeated every year.
