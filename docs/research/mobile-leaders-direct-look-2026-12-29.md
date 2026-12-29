# Five chat apps on a real iPhone, 29 December 2026

Status: Historical
Owner: UX researcher role
Last updated: 2026-12-29

Looked at on 2026-12-29 by tapping through the apps on the founder's own iPhone, with nothing bought and
no setting changed: ChatGPT Free, Claude Ultra, Merlin Go, Gemini Free and Perplexity Free. Each app got the
same question once: which of two mountains is higher, in a small table with sources. Times are read from
still pictures a few seconds apart, so they are rough. No private chat, title or account detail is kept here.

It completes [mobile-leaders-2026-12-27.md](mobile-leaders-2026-12-27.md), which nobody had checked in a
running app. Not seen: the subscriber version of ChatGPT (the phone has Free;
read from OpenAI's pages in [chatgpt-subscriber-look-2026-12-29.md](chatgpt-subscriber-look-2026-12-29.md)), voice, a tablet, Android, and
anything that moves.

## 1. What each app looks like today

| App             | First row                                            | Message box                                                             | Plus opens                                                                                                         | List                                                                                                                      |
| --------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT Free    | Menu, Upgrade, temporary chat                        | One row: plus, "Ask ChatGPT", microphone, voice. No model name anywhere | Camera, Photos, Files, Plugins, Think harder. Plugins types @ and lists Create image, Deep research, Search, Study | Dot, Images, Scheduled, Library, Customize, Explore (opens to Projects, Plugins, Remote, Health); Chat button at the foot |
| Claude Ultra    | Menu; ring with the week's usage, incognito          | Two rows; model and effort in one pill                                  | Camera, Photos, Files, Project, Plugins, More (Research, Memory, Permission, Devices)                              | One list of chats and code sessions; a bar with Chat, Projects, Code, Artifacts                                           |
| Merlin Go       | Menu, account                                        | One row; a card above it says what is unlimited                         | Camera, Photos, Files, Select model                                                                                | Projects, Vault, Recents; plan name beside the account                                                                    |
| Gemini Free     | Menu, model choice, temporary chat, Upgrade, account | One row; a switch Chat or Task above it                                 | Photos, Camera, Avatar; then Create images, videos, music, Canvas, Deep research with a line each                  | Library, Images, Scheduled, Customize, Videos, Notebooks, chats; settings, Upgrade and Chat at the foot                   |
| Perplexity Free | Account, incognito, news                             | Two rows; a switch Search or Computer, and Model                        | Image, Camera, File; Plugins, Projects, Skills; modes; "3 uploads remaining today"                                 | Automations, Artifacts, Plugins, Teammates, Projects, Recent                                                              |

## 2. What several of them now agree on

- **One place for everything about the person.** ChatGPT and Gemini both call it Customize. ChatGPT puts plugins,
  memory, personality, e-mail, calendar, contacts, health, devices and location there, each with Connect or Connected.
- **A helper that keeps working.** Dot in ChatGPT, Task in Gemini (also by text message and e-mail), Teammates and
  Automations in Perplexity.
- **Usage in percent with the time of the reset, never a count of messages,** also on Free: Gemini shows a short
  window and a week. Claude shows the week as a ring in the first row and says when it will run out.
- **The first sentence is the answer, in bold,** then the table, then the sources. Sources are small chips behind the
  fact and one "n sources" button at the end.
- **The choice of a model is named by what it is for.** Gemini: Everyday help, Deeper analysis, Code and complex work,
  the model's own name small below. Perplexity: Best. Merlin: Magic. Automatic choice is always first and ticked.
- **Models that the plan does not include stay in the list,** grey and with a lock or a plan mark.
- **Light tells what the app is doing,** in three of the five. ChatGPT and Claude stay flat. See section 5.

## 3. The same question in all five

| App             | First words after  | Table on the phone                                                                             | Below the answer                                                                   |
| --------------- | ------------------ | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ChatGPT Free    | about 2 s          | Fits, three columns                                                                            | Copy, rate, read aloud, more (names the model), Sources                            |
| Claude Ultra    | between 4 and 16 s | **Drawn as stacked rows: a heading per line, then name and value. Nothing is cut or scrolled** | Copy, play, retry, 17 sources                                                      |
| Merlin Go       | more than 13 s     | Fits, two columns                                                                              | Copy, rate, what it cost, sources; **an advert with a picture, on a paid plan**    |
| Gemini Free     | about 2 s          | Cut at the right edge                                                                          | Copy, read aloud, rate, more                                                       |
| Perplexity Free | less than 2 s      | Cut at the right edge                                                                          | Share, download, rewrite, copy, 10 sources, follow-up questions; asks for a rating |

## 4. What this means for AGI

Already equal or better: tables fit the phone where they can and open full screen, model and effort in one sheet,
usage in percent, locked models shown with their plan, no adverts, connectors in the plus menu.

Worth taking over, for the founder to decide with [the native phone apps](../specs/native-mobile-apps/README.md):

1. A table too wide for the phone becomes stacked rows, as in Claude, instead of scrolling sideways.
2. The week's usage in the first row, with one sentence that says when it runs out.
3. "Recommended" on one effort level and a plain warning on the most expensive one; one to three marks for the cost
   of a model, as in Merlin.
4. One Customize page for plugins, memory, personality and connected accounts.
5. "Save this chat" for a temporary chat, as in ChatGPT (`CAP-113`).
6. How many uploads are left today, shown where files are added.
7. Light that says what the app is doing, as in section 5. AGI's rules allow no glow on product pages today
   (`.agents/skills/agiworkforce-design`), so this one needs the founder's word before anybody draws it.

Not worth taking over: adverts under answers, a question for a rating after the first answer, a start page that shows
old searches, and thinking text that stays open above the answer.

## 5. The light in Gemini, Merlin and Perplexity

Gemini was opened a second time and photographed every 0.2 to 3 seconds. The movement between the pictures is
inferred.

| Moment                     | Gemini                                                                                                                       | Merlin                      | Perplexity     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------- | -------------- |
| The start page opens       | A wave with a fine dot pattern rises from the bottom, orange-red, pink or purple, and settles to calm dark blue in about 3 s | Purple from the bottom      | None           |
| Another mode               | Task: blue turns to purple in less than a second, the voice button too                                                       | Not seen                    | Computer: teal |
| Temporary chat at rest     | Almost none, grey                                                                                                            | Has none                    | As in the mode |
| Typing                     | No change                                                                                                                    | No change                   | No change      |
| Waiting for the first word | At the **top**: dark blue, indigo with dots, turquoise, green, over about 3 s; three small turning dots below the question   | At the top, purple          | Not seen       |
| The answer is written      | Gone with the first word; the page is black                                                                                  | Gone when the answer starts | None           |
| Voice                      | Blue from the bottom; in a running talk the page is black and only the box glows along its lower edge                        | Not seen                    | Not seen       |

What makes it work: the light is never behind text that is being read, it stands where the person looks next (at the
box when it is their turn, at the top when it is the app's turn), and one colour belongs to one mode.

If AGI takes it over: only the black and the brand's own colours, still when the phone asks for less movement, never the
only sign of a state (the line that names the step stays), and nothing behind an answer. Not seen: the light in
Gemini's light appearance, on Android, and while it listens or speaks.
