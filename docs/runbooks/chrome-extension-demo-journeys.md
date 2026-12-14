# Chrome extension demo journeys

Status: Current
Owner: Chrome surface
Last updated: 2026-12-13

Repeatable demonstrations of AGI Extension on a local stack, for product videos and acceptance runs.
Every journey uses the real extension, the real web app and real model calls. Nothing here stubs a
result, and nothing submits to a real website: forms are filled only on the local fixture sites in
`apps/extension/e2e/fixture-sites/`.

## Before every recording

1. Local stack: Postgres with all migrations applied, the web app (`pnpm --filter @agiworkforce/web
dev`), and Stripe test mode with webhooks forwarded to `/api/stripe-webhook` (Stripe CLI `listen`
   with the test secret key). Never use a live Stripe key.
2. Fixture sites: start `apps/extension/e2e/fixture-sites/server.mjs` with `FIXTURE_DATA_DIR` set to
   a directory outside the repository, then run it once with `reset` so reference numbers start at
   `0001`. Write the synthetic resume with `write-resume <dir>`.
3. Test accounts: `pnpm dev:accounts reset <name>` for each account the journey uses (for example
   `free`, `premium`, `max`). A reset drops a link to a deleted Stripe customer, so checkout works
   again.
4. Browser: a new Chrome or Chromium profile in dark mode, with `--host-resolver-rules="MAP *.test
127.0.0.1"` so the fixture hosts resolve locally. Build the extension with
   `pnpm --filter @agiworkforce/extension build`, set `CHROME_EXTENSION_PUBLIC_KEY` so the extension
   ID matches the Clerk sync configuration, and load, unpacked, the dist folder that build writes in the extension app. Branded Chrome
   137 and later no longer accept `--load-extension`, so load it from `chrome://extensions` with
   Developer mode on.
5. Model: pick a Claude model from the composer's model menu for agent journeys. Auto sends a page
   action to the computer-use model once the site is approved.

The fixture hosts resolve to `127.0.0.1`, so the extension treats them as private-network pages and
asks once per site. Approve each one when the card appears; that card is part of the demo. Press
Continue on the panel's first-run card before the first page question (a question asked before it
waits on that card). Attaching a tab or a selection happens before any turn exists, so on these hosts
it is refused until the site was approved once with Always allow on this site (ask any question on
the page first) or in Extension settings, Permissions (EXT-ATTACH-PRIVATE-PAGE-SETTINGS-ONLY-01).
An upload card asks the person to choose the file in the card itself; a file attached to the chat
is not reused.

## Journeys

| #   | Journey               | Steps                                                                                                                                                                                                                                                                                                                                                                                                | Expected result                                                                                                                                                                                                                                                                                                |
| --- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Install and first run | Load the build in the new profile. Press Open side panel in the pop-up, then Sign in. Finish sign-in in the web tab.                                                                                                                                                                                                                                                                                 | The pop-up appears once. The panel opens docked, sign-in returns to a signed-in panel, and the Before you start note lists the data handling.                                                                                                                                                                  |
| 2   | Subscribe             | Signed in as an account on Free with no subscription of its own, open More, Upgrade plan, Continue with Premium, tick the agreement on the order page, Subscribe to Premium. On Stripe's Sandbox checkout choose Card, pay with `4242 4242 4242 4242`, any future date and CVC, a test address, leave Save my information (Stripe Link) unticked, tick the terms and Subscribe. Return to the panel. | Checkout is Stripe test mode. The success page says the plan is active only after the webhook confirms it, and the panel shows Premium within seconds of returning.                                                                                                                                            |
| 3   | First chat            | New chat, pick a Claude model, ask a short question.                                                                                                                                                                                                                                                                                                                                                 | A streamed answer with the model name and time under it.                                                                                                                                                                                                                                                       |
| 4   | Ask about a page      | Open a documentation page in dark mode. Ask what it says about a named topic. Select a sentence, then use + and Add selected text and ask about it.                                                                                                                                                                                                                                                  | The answer comes from the open page and names its title and address. The selection appears as a chip and is quoted exactly.                                                                                                                                                                                    |
| 5   | Compare tabs          | Open `shop-a.test:4180/products` and `shop-b.test:4180/products` and approve both sites once with Always allow on this site. Use + and Attach tabs, choose both, and ask which is cheaper for each product and the totals.                                                                                                                                                                           | All values match the two pages, and the answer says which tab each value came from.                                                                                                                                                                                                                            |
| 6   | Create a CRM record   | On `crm.acme.test:4180/contacts`, ask AGI to create a contact and give every field, including the owner. Approve the site once.                                                                                                                                                                                                                                                                      | Contact `CR-0001` is created with exactly the given values, matching `admin.fixtures.test:4180/__admin/records.json`. If a required choice such as the owner is missing, AGI asks instead of choosing.                                                                                                         |
| 7   | Job application       | Open `careers.northwind.test:4180/jobs`. Attach the resume PDF and ask AGI to apply to the QA Lead role from the resume without submitting, and to say what is left. Then give the two missing facts (work authorization, start date) and ask it to submit.                                                                                                                                          | AGI compares the requirements with the resume, fills step 1, uploads the resume on step 2, and asks for work authorization and start date instead of inventing them. After the second message it reviews and submits once: the confirmation page shows `NW-APP-0001`, and the record exists in the admin view. |
| 8   | Several tasks at once | In three tabs, start one task each on careers, crm and shop-a, then a fourth on shop-b.                                                                                                                                                                                                                                                                                                              | Up to the plan's limit (at most three) run at once. The fourth shows as queued with its position and starts when a slot frees. Each result matches its page, and no action lands on another task's tab.                                                                                                        |
| 9   | Recovery              | During a task, close and reopen the panel; reload the extension from `chrome://extensions`; take the network offline and back.                                                                                                                                                                                                                                                                       | A task never continues on a different tab. An interrupted task ends with an honest message such as "A browser action may already have run. No action was repeated." Offline shows "Couldn't reach AGI" with Retry, which works once back online.                                                               |

## After a recording

- Reset the fixture data and the accounts used, so the next take starts from the same state.
- Cancel any Stripe test subscription the journey created, and leave no open test invoices.
- Keep recordings free of email addresses, keys and the contents of `.env` files.
