# Ads pilot: built, switched off

Status: Current
Owner: Founder
Last updated: 2026-12-08

The founder's direction on advertising, given on the evening of 2026-12-07 and recorded on
2026-12-08: build the whole ads mechanism now and keep every switch off. The behaviour, the eligibility rules and the build order are owned by
`docs/specs/ads-pilot/README.md` and `docs/specs/ads-pilot/build-plan.md`, not by this record.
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
- Ads never touch answers. The chat route has exactly one link to ads: after an answer is saved,
  it records the facts about that turn for the ads eligibility check, deferred, behind the switch
  and unable to fail the turn. Ad selection runs in its own request with its own model call. Ad
  state never enters message metadata, sync, export of a conversation, a shared page or the next
  turn's context.
- Eligibility is a positive proof written by the server. A turn may carry an ad only when the chat
  route recorded facts for every answer in that conversation and every record passes. A path that
  records nothing (scheduled runs, voice, agents, the Chrome extension, Local, a continued chat)
  is therefore ineligible without needing its own exclusion.
- The no-ads holdout is an experiment in `packages/contracts/types/src/experiment-registry.json`.
  Its control arm is "no ads", so an absent, expired or killed experiment shows no ad.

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
