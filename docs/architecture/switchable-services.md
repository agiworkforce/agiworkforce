# Services chosen in the console

Status: Current
Owner: Engineering
Last updated: 2026-12-31

Who does each paid job for us, how the founder changes it without a deploy, and what stays the same
for a person when it changes. The decisions are in
[`2026-12-31-services-chosen-in-the-console.md`](../decisions/2026-12-31-services-chosen-in-the-console.md).

## What can be changed

The console shows them under Models and routing, Services. Each choice shows what one use costs us.

| Job                                                                                                                        | Setting                                                                                                                                   | Choices                                                          |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Web search in chat                                                                                                         | `service_web_search`                                                                                                                      | the modes in `apps/web/lib/web-search/web-search-providers.json` |
| Web search in Deep Research                                                                                                | `service_research_search`                                                                                                                 | the same modes, or the model company's own search                |
| Everyday answers, hard questions, coding, tasks with many steps, pictures and long files, research answers (paid, on Auto) | `service_chat_everyday`, `service_chat_hard`, `service_chat_coding`, `service_chat_agents`, `service_chat_files`, `service_chat_research` | the model families Auto may already use on every paid plan       |
| Making pictures, making videos, speech to text                                                                             | `service_image_model`, `service_video_model`, `service_transcription_model`                                                               | the catalog's live models the app can run                        |

`apps/web/features/admin/lib/platform-service-options.ts` builds every list from the model catalog and
the search providers file, so no model name is written by hand and a promoted model appears by itself.

## How a change travels

1. The console sends the change to `POST /api/admin/settings`. Only the CEO may change a service; the
   change needs a fresh proof, is written to the audit log and can be rolled back one step.
2. A choice this server has no key for is refused, so a job is never switched off by accident.
3. `apps/web/lib/server/platform-services.ts` is the only reader. A running server sees the new value
   within `SETTINGS_CACHE_TTL_MS`. When the settings cannot be read, the catalog's own choice stands.

For chat the choice becomes `preferSlots`: Auto considers that model first, and every other gate
(plan, capability, region, no-training, workspace rules, switched-off models) still runs. If the model
cannot take a request, Auto uses its usual order. A model a person picked by name is never replaced,
and Free keeps the model its public pages name.

## What a person pays does not change

A search counts as one search, at the standard rate, whichever way we buy it
(`perplexitySearchChargeMicrousd`). What we pay is recorded at the rate of the mode that ran
(`searchModeMicrousdPerCall`), so the ledger shows the saving. Plan limits count every mode
(`SEARCH_RATE_CARD_FEATURES`). The credits shown before a research run are still worked out with the
model company's own search price, so they can only be too high, never too low.

## What cannot be changed here yet

- A company the code does not know. It needs one adapter first; then it is a line in the list.
- Live voice, the code sandbox, places, embeddings, sign-in, payments, the database and hosting. Each
  has one provider built in.
- An app that names the catalog's own picture or video model in its request counts as a pick, so the
  choice does not reach it: SERVICE-CHOICE-NAMED-BY-CLIENT-01 in `audit/registers/known-flaws.md`.
