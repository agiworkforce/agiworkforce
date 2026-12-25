# AGI Code is built from T3 Code, and can run a plan the person already pays for

Status: Current
Owner: Founder
Last updated: 2026-12-24

The founder, on 2026-12-24, about T3 Code (<https://github.com/pingdotgg/t3code>, MIT): "I want you to
do those changes first for AGI Code in Desktop", "you can do the same in AGI Code in website",
"There is no problem if you use T3 Code's Code as well", "Copy everything from T3 Code for our AGI
Code, because T3 Code Allows users to use chatgpt subscription, Claude subscription, Gemini
subscription", and, after seeing the drawn screens, "Build AGI Code".

## Decisions

- **D-2026-12-24-02 AGI Code is T3 Code's own app, with our agent, name and accounts.** The founder,
  later the same day: "copy the entire T3 Code dont try to build anything from scratch unless
  required to preserve IP." This replaces the first plan of the day, which redrew T3 Code's
  structure on our own parts.
  - The default is to take their code as it is. New code is written only where their trademark
    policy, another company's terms, our trust boundaries (AGENTS.md section 6) or our own agent,
    accounts and billing require it, and the reason is recorded with the change.
  - The `agi` agent is the default agent, connected through the Agent Client Protocol.
  - Their name, logos, icons, wordmark and trade dress are replaced by ours. Their accounts, relay,
    update feed and telemetry are removed. The MIT notice stays with the code and in
    `THIRD_PARTY_LICENSES.md`.
  - Another company's agent is off until its terms are read for a commercial product.
  - Desktop first, then the browser.
- **D-2026-12-24-03 A person may use a plan they already pay for in AGI Code on Desktop.** This
  supersedes D-2026-09-15-05 for AGI Code only. The AGI account stays the identity, and `agi login`
  keeps its meaning.
  - AGI runs the maker's own unmodified agent on the person's computer, and the person signs in on
    the maker's own page. AGI never asks for, reads, stores or forwards the maker's password or
    token, and no such request passes through AGI's servers.
  - It is a fourth place a model can run, "Your plan", beside Cloud, Your key and Local. The label
    is always in words, and nothing moves a session to or from it without the person choosing.
  - It is free on every AGI plan. The founder was told this default on 2026-12-24 and can change it.
  - Google (Antigravity) and Anthropic (the person's own Claude Code) come first. OpenAI's plans show
    "Coming soon" until OpenAI approves AGI Workforce for Sign in with ChatGPT with plan usage, which
    only the founder can apply for. Anthropic's sales team confirms our use before release.
  - What each company permits, with its sources and date:
    `docs/research/subscription-agents-in-agi-code-2026-12-24.md`. Read the current terms again
    before release.
- **D-2026-12-24-04 AGI plan use in AGI Code is Premium and up, on Desktop and in the browser.** Asked
  whether Desktop should start at Basic as the browser does, the founder chose "Keep Premium and
  up". The Basic plan ends the same day (D-2026-12-24-05), so the browser follows. It is the
  existing `developer_surfaces` entitlement. Local models, a person's own API key and a plan they
  already pay for need no AGI plan on Desktop.
- **D-2026-12-24-07 The CLI and AGI Code stay closed source.** Offered a move to open source after a
  security review, the founder chose "Keep them private". The MIT license of the T3 Code part allows
  it; its notice stays with the code and in the app. A person's ChatGPT plan therefore waits for
  OpenAI's answer to the interest form, because the route without a waitlist is for open-source apps
  (`docs/research/subscription-agents-in-agi-code-2026-12-24.md`).
- **D-2026-12-24-09 People read "Your key", not "BYOK".** The founder: "yes change BYOK to Your Key
  that's great". It is the label on every surface, in every language, in sentence case, beside Cloud and
  Local. "BYOK" stays where it is the subject: the `/byok` page and its search metadata, the one FAQ
  answer that explains it, and legal documents, where it is a defined term until their next revision.
  Code identifiers, routes, environment variables and stored values do not change.
