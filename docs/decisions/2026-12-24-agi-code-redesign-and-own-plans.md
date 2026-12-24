# AGI Code follows T3 Code's structure, and can run a plan the person already pays for

Status: Current
Owner: Founder
Last updated: 2026-12-24

The founder, on 2026-12-24, about T3 Code (<https://github.com/pingdotgg/t3code>, MIT): "I want you to
do those changes first for AGI Code in Desktop", "you can do the same in AGI Code in website",
"There is no problem if you use T3 Code's Code as well", "Copy everything from T3 Code for our AGI
Code, because T3 Code Allows users to use chatgpt subscription, Claude subscription, Gemini
subscription", and, after seeing the drawn screens, "Build AGI Code".

## Decisions

- **D-2026-12-24-02 AGI Code takes T3 Code's structure on our own parts.**
  - AGI Code in Desktop and in the browser is one interface, `apps/web/features/code`, and changes
    in both at once. Other app screens keep their look for now.
  - Choosing is one panel for the model, its reasoning and where it runs; permissions are rows that
    say what each one does; the agent's questions are answered by picking or by typing; sessions
    that wait for the person stand first in the sidebar.
  - The look uses the website's palette, Mona Sans, Mona Sans Mono with ligatures off, one blue for
    the primary action and focus, and a black dark theme.
  - Code copied from T3 Code keeps its MIT notice in the file and in `THIRD_PARTY_LICENSES.md`. Its
    name, logo, icons and other marks are never used.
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
