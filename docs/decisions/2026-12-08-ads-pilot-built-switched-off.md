# Ads pilot: built, switched off

Status: Current; built and merged by pull request 681 on 2026-12-09, security review closed, every switch off
Owner: Founder
Last updated: 2026-12-26

**Note, 2026-12-26.** The text below is the decision as recorded on 2026-12-08. Since then the branch
it calls unpushed was merged (pull request 681, 2026-12-09), migration 0469 was applied to production
with the rest of the chain (`scripts/config/production-migrations-applied.json`), and the Basic plan
named under "Not decided" was removed (D-2026-12-24-05). Every switch still defaults to off
(`apps/web/lib/ads/flags.ts`). Whether and when to show ads is still undecided.

The founder's direction on advertising was given on the evening of 2026-12-07 and recorded on
2026-12-08: build the whole ads mechanism now and keep every switch off. The behaviour, the
eligibility rules and the record of what was built are owned by `docs/specs/ads-pilot/README.md`
and `docs/specs/ads-pilot/build-plan.md`, not by this record.
Nothing here changes what the product does for anyone today. Production shows no ad, and every
public statement that we run no advertising stays true while the switches are off.

## What was decided

- **D-2026-12-08-01 Build the ads mechanism now, with every switch off.** The founder asked for the
  full pilot: the ads seam, eligibility checks, the topic and sensitivity check, a provider that
  serves only our own promotions (house ads), the sponsored card with hide, report, "why this ad"
  and "ask about this ad", an Ads controls page, first-party event tables with 30-day deletion,
  the switches and a kill switch, a classifier evaluation set and a no-ads holdout for
  measurement. Every switch defaults to off, an absent switch reads off, and with everything off
  the product behaves exactly as it does today (the spec's "Off" section lists the tests).
- **D-2026-12-08-02 We serve every ad ourselves.** No ad-network script, pixel or SDK runs in any
  app, and nothing from a chat leaves our servers for ads. House ads are the only provider built,
  behind a provider interface whose input carries a topic category, a coarse region and a
  language and nothing else, so a later provider can never receive chat text, a user ID or device
  data by construction.
- **D-2026-12-08-03 Web, and the desktop app because it shows the hosted web app.** Never the CLI,
  VS Code, the Chrome extension, the API or the phone app. The allowed surfaces are fixed in the
  ads contract, so no flag setting can widen them.
- **D-2026-12-08-04 No public page, legal text, store file or policy archive changes in this
  build.** The client keeps no ads state in browser storage, so the cookies page's storage table
  stays true. The work stays on an unpushed branch until the founder says otherwise.

## Placement (architecture)

- The wire contract is one new module, `ads`, in `@agiworkforce/cloud-contracts`. Serving is one
  server module, `apps/web/lib/ads/`. The rest of the product reaches ads only through those two.
  A new `advertising` domain in `packages/contracts/types/src/domain-registry.json` owns the
  tables.
- **Ads never touch answers.** The answer save is the only link from chat to ads. After an answer
  is saved, the facts about that turn are handed to the ads recorder, deferred, behind the switch
  and unable to fail the turn. Four save paths hand them over: the JSON answer, the streamed
  answer, the managed agent stream when it serves a plain chat turn, and the durable workflow's
  settle step (the default web turn on a tool-capable model is a durable run). Ad selection runs
  in its own request with its own model call. Ad state never enters message metadata, sync, the
  export of a conversation, a shared page or the next turn's context.
- **Eligibility is a positive proof written by the server.** A turn may carry an ad only when
  facts were recorded for every answer in that conversation and every record passes. A path that
  records nothing is ineligible without needing its own exclusion: scheduled runs, voice, the
  Chrome extension, Local, a continued chat, failed turns and the provider-funded free-quota
  models.
- **The no-ads holdout** is an experiment in `packages/contracts/types/src/experiment-registry.json`.
  Its control arm is "no ads", so an absent, expired or killed experiment shows no ad. The entry is
  written at switch-on, so no running app can show a card before then.
- **The house catalogue** is managed by platform admins in the operator console's Ads panel,
  through draft, review and approval. Caps are environment keys, shown read-only in that panel.

## Consequences of the build

These were settled while building. The spec has the detail.

- **The controls stay reachable for a person's own data.** The Ads controls page, reading the
  controls and "Delete ads data" stay reachable while ads are off for a person who still holds
  ads rows. A right to see and delete one's data outranks the switch. With no rows, everything is
  not found, as before.
- **`sensitive_context` blocks only when true.** The chat route never sets it. Every source it
  stands for blocks through its own fact, and the turn's text is screened separately.
- **The classifier is admitted under the person's own routing rules**, and only for an answer
  served by the classifier's own provider. No text goes to a provider that has not already
  processed it. Since 2026-12-22 (owner) the check runs on two providers, each reading only its own
  answers: Anthropic, and the provider Free's Auto answers on. Turns served by other providers, or
  through a gateway, get no ad.
- **`ad_preferences` is kept until the person deletes it.** It holds the person's hidden ads and
  topics. It is their own setting, and purging it after 30 days would undo their choices. It is
  the one user-level ads table outside the 30-day rule; "Delete ads data" and account deletion
  remove it.
- **No user-level record of a topic check outlives 30 days.** The classifier's cost rows are owned
  by `anonymous`.
- **Migration 0469 should be applied before the code ships.** If the code ships first, a missing
  ads table counts as "no data", so account erasure, the export and the controls gate still work.
- An independent security and privacy review ran on the build. Its findings and how each was
  closed are in `docs/specs/ads-pilot/build-plan.md`.

Rejected: the ad provider deciding eligibility (it would need chat facts); a header on the chat
response telling the client to ask (it changes chat responses); keeping the ad in message metadata
like the research offer (it reaches persistence through the client's save); a new package for the
contract (needs a lockfile change for one module); the Chrome extension's own `surface: 'chrome'`
message label as the origin test (the caller writes it).

## Not decided (the founder's; no code is built for them)

Which plans see ads (Free only, or Free and Basic); a no-ads Free option with lower limits;
personalization; who supplies paid ads; the first region; the scale at which ads launch; and
rewriting the public "no advertising" statements with legal review. Whether and when the branch is
pushed to the public repository is also the founder's call. Where code has to name one of these,
it reads a switch the founder sets, never a value written into code.
