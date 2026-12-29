# What Auto may choose on managed cloud

Status: Current
Owner: Engineering, under the founder's standing instruction to decide by the leaders' practice
Last updated: 2026-12-29

- **D-2026-12-29-02 On managed cloud, Auto never chooses a model whose provider each person turns on by
  name.** Those are the providers with headquarters in China, listed once as
  `AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS` in
  `packages/contracts/compliance/src/provider-jurisdiction.ts`. It replaces the words "including Auto" in
  D-2026-12-02-12 and "Auto included" for Moonshot's Kimi in D-2026-12-23-02. Everything else in both
  stands: Kimi keeps its family slot and is available on Premium and up to a person who picks it.
- **D-2026-12-29-03 Auto on every managed plan ends its list on the fast Anthropic model.** Until now
  only Free did. The fast OpenAI and Anthropic families are the everyday class that may use a paid
  plan's whole week (D-2026-12-01-08), so once the share for proprietary models is spent Auto has two
  companies to choose from, not one.

## Why

- A person who leaves the model on Auto has named no company. The question the phone asks before the
  first message to such a provider is only worth something if no other way leads there, and a workspace
  administrator or the builder of a shared agent cannot answer it for somebody else.
- ChatGPT, Claude and Gemini choose automatically only among models of the company whose terms the
  person accepted. Auto cannot do that, because it offers several companies, so it keeps to those a
  person agrees to by using the product and leaves the others to a named choice.
- With one everyday model left, a workspace that blocks that model's developer had no answer from Auto
  for the rest of the week, although its policy allowed a second everyday model at the same price.

## What follows

- A workspace's default model, and the model of an agent somebody else shared, are skipped when they
  come from such a provider. The turn stays on Auto. The administrator's list no longer offers them and
  says when a stored one is not used.
- The fast Anthropic model comes last. It answers first only when nothing before it can, and it is left
  out for a prompt long enough to reach its higher price.
- An opt-in that would let Auto use those providers needs its own notice text, written by the legal
  reviewer, and a new record here.
