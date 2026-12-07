# Founder decisions of 2026-12-07

Status: Current
Owner: Founder
Last updated: 2026-12-07

The founder's direction of 2026-12-07 on how long a Free chat may grow and what it offers as it
fills. Plan numbers are owned by `packages/contracts/types/src/billing-catalog.ts`, and the
behaviour by `docs/specs/plan-context-window/spec.md`, not by this record.

## Chat context on Free

- **D-2026-12-07-01 A Free chat follows the model's long-context price step, and offers a new
  chat from four fifths of its budget.** The founder was shown that every Free model stopped at one
  flat 32,000-token cap, well under the input size at which two of them start charging a higher
  rate. Asked whether Free should follow each model's price step instead, he answered "Follow price
  step". He then added "i think we can have them compacted at 80% and let them continue as well",
  and clarified "i mean like we need to give option like summarize and continue in new chat or new
  chat or upgrade".
  - **The cap.** On a model that has a long-context price step, a Free chat may grow to the step,
    less the headroom the resolver already keeps for estimator error and tool definitions. The
    intent is that it never crosses the step, so Free never pays the higher rate; the headroom
    is an estimate, and `CONTEXT-PRICE-STEP-MARGIN-01` in `audit/registers/known-flaws.md`
    records how much it covers.
  - **Never above a paid plan.** Where the step would give Free a longer chat than Basic has on the
    same model, Free is held at Basic's cap. Raising Basic to the step is a separate decision.
  - **A model with no price step** keeps the flat 32,000. Neither message covered it, and raising
    it is Free cost the founder has not approved.
  - **From four fifths of the budget** the chat shows the same card a full chat shows, while it
    still takes messages. At the cap the turn is refused as before.
  - **The card offers three things:** a new chat that carries a summary of this one, a blank new
    chat, and an upgrade. There is no automatic summary in place on Free.
  - **The upgrade button reads "Upgrade to continue here".** Seeing the card in the running app,
    the founder said "i think it should be upgrade to continue here". A paid plan summarises in
    place, so the label is true of every plan above Free. It names no plan.
  - **Budgets stay per model.** Told that a chat could read as full early when Auto or the person
    moves it to a model with a smaller budget, and offered one budget for every model instead, the
    founder answered "Keep per-model". So Auto passes over a model the chat has outgrown, and the
    composer warns before a chat is switched to a model that would refuse it as full.
  - **Paid plans are unchanged.** They still summarise in place.
  - Amends E38 (`2026-12-04-engineering-decisions.md`), whose flat Free cap and two-button card
    this replaces. The rest of E38 stands.
  - Implemented on web, which the public Desktop shows. Mobile still shows the earlier card:
    `MOBILE-CONTEXT-CARD-THREE-CHOICES-01` in `audit/registers/known-flaws.md`.
