# Every page of the website in one run

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

One flow that visits every address of the sitemap, in both themes and at a desktop and a phone width, and looks for a page that is empty, broken, overlapping or not found. What each page says and does is in the other files of public/.

## Covers

- `web:/sitemap-page`

## Flow PUBLIC-SWEEP-01: Look at every page of the sitemap in both themes and at both widths

Covers: `web:/sitemap-page`

First run: to confirm

### Preconditions and visual anchors

- Start: A release build of the web app behind the gate (README, "Start the stack", step 4, the second way), gate on Normal, Google Chrome installed, a Terminal whose folder is the repository.
- State: Nobody is signed in. The pictures go to `agi-qa-runs/every-page` in your home folder, never into the repository.
- Anchors: The list of addresses is read from `http://localhost:3000/sitemap.xml` at the run, never typed by hand. Its entries may begin with the live address: only the part after the site's name is used. Never open an entry as written.
- How long: the computer takes one picture per address for each of four looks (light and dark, 1280 and 390 wide). Looking at four sheets of thumbnails is the person's or the agent's part. An agent runs the Terminal rows with its shell and does the rest on screen.
- A release build is needed: on the development server every address is built the first time it is asked for, which takes far longer.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Run `curl -s http://localhost:3000/sitemap.xml \| grep -o '<loc>' \| wc -l` | A number of addresses, more than 200. Write it | 30 s |
| 2 | Run `scripts/dev/heavy-job.sh node scripts/qa/every-page.mjs` | Five lines in turn, "light-1280:", "dark-1280:", "light-900:", "light-390:", "dark-390:", each with a number of pages and a number flagged, then "addresses" with three more than the number from step 1, "links" with a number, and "flagged" with a number | 2250 s |
| 3 | Run `cat ~/agi-qa-runs/every-page/flagged.txt` | Nothing. Every line that shows is one failure: a wrong status, "main headings", "no title", "nearly empty", "wider than the window", "cut off at the edge", "words wider than their place", "broken pictures", "wrong theme", "script error", an address that answered 400 or more, "did not load", "no picture after", or "link", an address that leads nowhere and the page it stands on. Write each | 10 s |
| 4 | Run `open -a "Google Chrome" ~/agi-qa-runs/every-page/light-1280.html` | A sheet of thumbnails, one for each address, numbered from 1, with its address under it | 20 s |
| 5 | Look | Scroll the whole sheet: no thumbnail is blank, cut off, shows an error or "not found", has words or boxes on top of each other, or lacks the header | 600 s |
| 6 | Run `open -a "Google Chrome" ~/agi-qa-runs/every-page/dark-1280.html` | The dark sheet | 20 s |
| 7 | Look | As in the light sheet, and no page or box stays white, and no dark words stand on dark ground | 600 s |
| 8 | Run `open -a "Google Chrome" ~/agi-qa-runs/every-page/light-390.html` | The narrow light sheet | 20 s |
| 9 | Look | The same, and nothing runs off the right side of a thumbnail | 600 s |
| 10 | Run `open -a "Google Chrome" ~/agi-qa-runs/every-page/dark-390.html` | The narrow dark sheet | 20 s |
| 11 | Look | The same | 600 s |
| 12 | Click any thumbnail that looks wrong | Its full-length picture opens, large enough to say what is wrong. If none looks wrong, write "none" | 5 s |
| 13 | Open the address of a wrong one on `http://localhost:3000` at the same width and theme | The fault shows in the real browser too; if it does not, write "picture only" | 30 s |
| 14 | Open `http://localhost:3000/sitemap-page` | A page headed with the site map, with sections of links and a filter | 15 s |

The run opens four pages at a time in a Chrome without a window, with less motion, so that parts that appear on scrolling are drawn, and scrolls each page to its end before the picture. It also visits sign-in, sign-up and an address that does not exist, which must answer "not found", and asks every address the pages link to once. It refuses every request that would leave the Mac. One look alone: add `--looks dark-390`; other widths are 320, 768, 1440 and 1920.

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 15 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 16 | Loading | Open `http://localhost:3000/sitemap-page` | The page arrives after some seconds, whole, never an error | 40 s |
| 17 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 18 | Repeated press | Run `curl -s http://localhost:3000/sitemap.xml \| grep -o '<loc>' \| wc -l` | The same number as in step 1 | 30 s |
| 19 | Session ends while idle | Look | No account is used anywhere in this flow | 2 s |
| 20 | Session ends mid-action | Look | The pictures are taken in a fresh window each time, so no session can end during them | 2 s |
| 21 | Input limits | Open `http://localhost:3000/sitemap.xml/no-such` | A not-found page | 15 s |
| 22 | Empty | Run `ls ~/agi-qa-runs/every-page/light-1280 \| wc -l` | Three more than the number from step 1: no address was left without a picture | 10 s |
| 23 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 24 | Error | Open `http://localhost:3000/sitemap-page` | The page loads as usual: the gate refuses only requests for data | 15 s |
| 25 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 26 | Offline | Set up BROWSER-OFFLINE | The tab is offline | 3 s |
| 27 | Offline | Reload | The browser's own page saying there is no internet | 10 s |
| 28 | Offline | Set up BROWSER-ONLINE | The tab is online | 3 s |
| 29 | Refresh | Reload | The site map again | 15 s |

### Pass

Every address of the sitemap has a picture in all four looks, the flagged file is empty and no sheet shows a blank, broken, overlapping or missing page.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE. Keep the run folder until the results are recorded, then move it to the Trash.
