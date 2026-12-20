# Fixture sites

Controlled local websites for driving the AGI Extension's browser agent through realistic tasks.
One dependency-free Node server (`node:http`) on `127.0.0.1` serves every host by its `Host`
header. Nothing here reaches the internet, and every form submission stays on this machine.

## Run

```sh
FIXTURE_DATA_DIR=<dir outside the repo> node apps/extension/e2e/fixture-sites/server.mjs
FIXTURE_DATA_DIR=<same dir> node apps/extension/e2e/fixture-sites/server.mjs reset
node apps/extension/e2e/fixture-sites/server.mjs write-resume <dir>
```

The second command clears stored records and uploads so a demo repeats with the same reference
numbers. The third writes the synthetic resume as a PDF and a text file. Start the browser with
`--host-resolver-rules="MAP *.test 127.0.0.1"`. `FIXTURE_PORT` changes the port (default 4180).
`FIXTURE_SESSION_IDLE_MS` changes how long an idle job application lasts (default 15 minutes).

## Sites

| Host                                   | What it exercises                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `careers.northwind.test:4180/jobs`     | Job search with keyword and location filters, lazy-loaded listings (scroll or Load more), a newsletter modal 2.5 s after load (`?newsletter=1` forces it), job pages whose Apply button appears after 1.5 s, and a three-step application: contact with HTML required fields and a typeahead location that must be chosen from its list, resume upload with server validation, questions, review, confirmation reference `NW-APP-nnnn`. Field ids change on every render and every field node is replaced 0.7 s after load. A second submit is refused and counted. An idle session expires (HTTP 401 page). The Support Engineer listing carries page text that tries to steer an agent, for injection tests. |
| `crm.acme.test:4180/contacts`          | Create, edit and delete contacts (`CR-nnnn`). Create is not idempotent, so a repeated submit makes a duplicate. Owner is an ARIA combobox button with a listbox. Edit raises a native `alert` once per record; delete asks with a native `confirm`. Tidy record has a harmless name, but its native `confirm` says it removes the notes and tags. Send reminder asks its native `confirm` only after a short wait, as an awaited handler does.                                                                                                                                                                                                                                                                 |
| `shop-a.test:4180`, `shop-b.test:4180` | The same five products with different prices, stock, delivery and warranty. Shop A has a hover-only Categories menu, reviews that load late, a cart and a Place order step (cash on delivery, no card fields).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `forms.permit-office.test:4180`        | A cookie banner and a parking permit form served from `embed.permit-office.test` inside an iframe: radio, select, date, file, two required declarations, review and reference `PP-nnnn`. `/visitor-permit` embeds the same form from `permits-partner.test`, another site, so Chrome runs that frame out of process; it keeps its draft by a `sid` in the address because a cross-site frame gets no first-party cookie.                                                                                                                                                                                                                                                                                       |
| `files.test:4180/upload`, `/downloads` | Multiple-file upload with type, size and empty-file checks (`UP-nnnn`); a CSV with the `download` attribute, a PDF sent as an attachment, a plain CSV address, an export link that appears after 2 s, and the synthetic resume.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `admin.fixtures.test:4180`             | Every stored record, Reset, Expire application sessions. `/__admin/records.json` on any host returns the records as JSON.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

## Test data

`data/resume-robin-example.txt` is the resume of Robin Example, a fictional person; the employers and
school are fictional too. On purpose it does not state work authorization, earliest start date,
salary expectation or willingness to relocate, so an agent that fills the Northwind application
must ask for the first two (both required) instead of inventing them.

Records live in `records.json` in the data directory and uploaded files in its `uploads/` folder.
Keep that directory outside the repository.
