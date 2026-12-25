# Feature pages, use cases, integrations, FAQ and customers

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

The pages that explain each part of the product, with their working examples. The examples run in the page and send nothing. The real features are tested in the signed-in files.

## Covers

- `web:/features`, `web:/features/agents`, `web:/features/ai-chat`, `web:/features/artifacts`, `web:/features/deep-research`
- `web:/features/images`, `web:/features/memory`, `web:/features/projects`, `web:/features/tools`, `web:/features/video`
- `web:/features/voice`, `web:/integrations`, `web:/use-cases`, `web:/use-cases/[slug]`, `web:/faq`
- `web:/customers`, `panel:web/frame-features-error`

The drawn examples on these pages are worked in public/feature-examples.md.

## Flow PUBLIC-FEATURES-01: Open every feature page

Covers: `web:/features`, `web:/features/agents`, `web:/features/ai-chat`, `web:/features/artifacts`, `web:/features/deep-research`, `web:/features/images`, `web:/features/memory`, `web:/features/projects`, `web:/features/tools`, `web:/features/video`, `web:/features/voice`, `web:/integrations`, `web:/use-cases`, `web:/use-cases/[slug]`, `web:/faq`, `web:/customers`

First run: to confirm

### Preconditions and visual anchors

- Start: A new private window, 1280 by 800, cookie bar answered with "Necessary only", gate on Normal.
- State: Nobody is signed in.
- Anchors: Each page has one large heading under the header and buttons under it.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/features` | "Everything the workspace does" and links to the parts; the text of "Video generation" ends with "You choose the video model yourself. Automatic does not choose one." | 20 s |
| 2 | Open `http://localhost:3000/features/ai-chat` | "What you can do in a chat", "Open AGI Chat", "See Desktop", and at the end of the page a link "Desktop" | 20 s |
| 3 | Open `http://localhost:3000/features/projects` | "Projects keep chats, files and instructions together", "Open Projects in Chat" | 20 s |
| 4 | Open `http://localhost:3000/features/memory` | "AI memory you can read and edit", "Open your memory list" | 20 s |
| 5 | Open `http://localhost:3000/features/artifacts` | "Artifacts open your work beside the chat", "Open a chat", "Browse the gallery" | 20 s |
| 6 | Open `http://localhost:3000/features/deep-research` | "Deep research that shows its sources", "Open chat", "See plans" | 20 s |
| 7 | Open `http://localhost:3000/features/images` | "Create and edit images in a chat", "Open chat", "See plans" | 20 s |
| 8 | Open `http://localhost:3000/features/video` | "Make a short video from a prompt"; above the first sentence a grey box "You choose the video model yourself. Automatic does not choose one."; "Open chat", "See plans". Once the catalog names a video model for Automatic the box is gone; with no video model at all it says "Not available at the moment: no video model is offered." and the first button is "Make an image instead" | 20 s |
| 9 | Open `http://localhost:3000/features/voice` | "Talk to AI, or dictate a message"; under "Voice settings sit in the chat header." the line "A written reply can be read out too. Read message aloud uses your device’s own voice." | 20 s |
| 10 | Open `http://localhost:3000/features/agents` | "Coding agents you define in a file", "See the agi CLI", "Read the permission model" | 20 s |
| 11 | Open `http://localhost:3000/features/tools` | "Decide what AI tools may do on their own", with a link "the permission reference" | 20 s |
| 12 | Open `http://localhost:3000/integrations` | "Connect AI to your apps and tools" or a like heading, and "Read API docs" | 20 s |
| 13 | Open `http://localhost:3000/use-cases` | "How teams use one AI workspace" | 20 s |
| 14 | Open `http://localhost:3000/use-cases/startups` | The startups page with its own heading and a command line or a link to begin | 15 s |
| 15 | Open `http://localhost:3000/use-cases/sales-teams` | The sales teams page | 15 s |
| 16 | Open `http://localhost:3000/use-cases/consulting` | The consulting page | 15 s |
| 17 | Open `http://localhost:3000/use-cases/it-providers` | The IT providers page | 15 s |
| 18 | Open `http://localhost:3000/faq` | "Frequently asked questions", the links "how we use your data", "privacy policy", "Browse the help index", "See pricing", "Refund policy", "Legal index", "Email us"; among the questions on models "Can AGI make images and videos, or read a reply aloud?" | 15 s |
| 19 | Open `http://localhost:3000/customers` | "Only written permission puts a name on this page.", "Try chat", "See what a plan includes", "Tell us we can use your name" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 20 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 21 | Loading | Open `http://localhost:3000/features/video` | Heading first, the example later; text does not jump | 60 s |
| 22 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 23 | Repeated press | Reload | One page, nothing doubled | 15 s |
| 24 | Session ends while idle | Look | These pages need no account and opened signed out | 2 s |
| 25 | Session ends mid-action | Look | No page keeps typed work on a server | 2 s |
| 26 | Input limits | Open `http://localhost:3000/use-cases/%3Cb%3E` | A not-found page; no tag runs | 10 s |
| 27 | Empty | Open `http://localhost:3000/use-cases/no-such` | A not-found page with a way back | 10 s |
| 28 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 29 | Error | Open `http://localhost:3000/features/images` | The page loads as usual: the gate refuses only requests for data, and this page asks for none | 15 s |
| 30 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 31 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 32 | Offline | Open `http://localhost:3000/features` | The browser's own page saying there is no internet | 10 s |
| 33 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 34 | Refresh | Reload | The page is back | 15 s |

### Pass

Every address shows its own heading and the named links.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE, close the private window.

## Flow PUBLIC-FEATURES-02: Needs more than this Mac

Covers: `panel:web/frame-features-error`

First run: to confirm

### Preconditions and visual anchors

- Start: Only for a run that can break a feature page or reach the web server by the Mac's network address.
- State: On the local stack neither can be made; mark every step BLOCKED with that reason.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open a feature page on a server where that page fails to draw | "Unable to load this page.", "This page didn't load. Try again.", an "Error ID:" when there is one, "Try again", "Go home" and "contact support" | 20 s |
| 2 | Click "Try again" | The page is drawn again, or the same words stay | 10 s |
| 3 | Open `http://` and the Mac's network address with `/use-cases/startups` on a second machine | The startups page | 20 s |
| 4 | Click the command line | A browser that gives this address no clipboard selects the command and the button says "Selected, copy it now" | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 5 | Loading | Look | This flow has no load of its own to slow | 2 s |
| 6 | Repeated press | Rapid-click "Try again" | One page, drawn once | 10 s |
| 7 | Session ends while idle | Look | No account is used | 2 s |
| 8 | Session ends mid-action | Look | Nothing typed is kept on these pages | 2 s |
| 9 | Input limits | Look | The error screen has no field | 2 s |
| 10 | Empty | Look | The error screen is never blank: it has its heading and two buttons | 2 s |
| 11 | Error | Look | This flow is the error case | 2 s |
| 12 | Offline | Click "Go home" | Offline, the browser's own page; online, the home page | 10 s |
| 13 | Refresh | Reload | The feature page, or the same error words | 20 s |

### Pass

The error screen offers both ways out and a refused copy says that the text is selected.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Close the private window; this flow stores nothing.
