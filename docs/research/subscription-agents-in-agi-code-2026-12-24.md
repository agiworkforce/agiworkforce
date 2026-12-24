# Using a person's own AI subscription inside AGI Code

Status: Historical research, read on 2026-12-24
Owner: Repository maintainers
Last updated: 2026-12-24

The founder asked on 2026-12-24 to bring what T3 Code does to AGI Code, "because T3 Code allows users
to use chatgpt subscription, Claude subscription, Gemini subscription". This is what the three
companies permit, read on their own pages that day, and how T3 Code does it. It is inventory; the
decision that follows from it is D-2026-12-24-03.

## How T3 Code does it

T3 Code holds no subscription. It installs or finds each company's own coding agent on the person's
computer, starts that agent's own sign-in, and puts its interface on top
(`docs/user/providers-claude.md`, `providers-codex.md`, `providers-antigravity.md` in
<https://github.com/pingdotgg/t3code>, commit `34ac4de3`). For Claude its server uses the Claude Agent
SDK, for Codex the Codex app-server, for Google the Antigravity agent over the Agent Client Protocol
(ACP). T3 Code is free, open source (MIT) and runs locally. AGI Workforce sells plans, so the rules
below differ for it.

## What each company permits

| Company   | Permitted for a commercial product                                                                                                                                                                                                                                                                                        | Not permitted                                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google    | "running the unmodified Antigravity harness through its supported interfaces, such as wrapping it with a third-party user interface (e.g., via agent client protocol)". The FAQ adds Google AI Ultra plans in participating apps.                                                                                         | Using Antigravity OAuth tokens in other software, using the harness as a raw model proxy, pooling or reselling accounts.                                                                                                       |
| Anthropic | A person signing in to the unmodified Claude Code binary with their own plan, including where a platform runs it. Running Claude Code in a product needs Anthropic's Commercial Terms, the binary as published, every sign-in method left in place, and the person billed directly by Anthropic. Naming it in plain text. | Offering Claude.ai login in our own app, sending requests through plan credentials on a person's behalf, touching their tokens, the Agent SDK with plan sign-in unless approved, Claude Code names or logos in a feature name. |
| OpenAI    | "Sign in with ChatGPT" with plan usage for open-source tools and personal projects that run locally. A paid or hosted app joins a waitlist first.                                                                                                                                                                         | Codex app-server sign-in: "has never been permitted for commercial or hosted services".                                                                                                                                        |

## What follows

- Gemini through the unmodified Antigravity agent over ACP can be built now.
- Claude can be built by running the unmodified `claude` program the person installed and signed in to.
  Copying T3 Code's Agent SDK route would break the rule above unless Anthropic approves it. Ask
  Anthropic sales to confirm before release.
- ChatGPT waits for OpenAI's approval of AGI Workforce for "Sign in with ChatGPT" with plan usage.
  Only the founder can apply.
- Developers' posts quote a Sign in with ChatGPT term that a person must be able to use their plan
  without paying the app. Not confirmed on OpenAI's own page; read the terms before setting a price.
- Not researched: Grok, Kiro, Cursor, OpenCode and other agents.

## If the CLI and AGI Code were open source

Read the same day, after the founder asked whether to open the CLI.

- OpenAI documents ChatGPT plan usage "for open-source and locally hosted apps" that needs no waitlist:
  the app registers itself when the person signs in, and its own agent then sends Responses API
  requests on that person's plan. A "paid or remotely hosted app" completes the interest form. Whether
  a free open-source app from a company that also sells plans counts as the first kind is not stated;
  ask OpenAI before relying on it.
- Limits of that preview: text, images and files only; no hosted image generation, file search, code
  interpreter or computer use; `store: false` and `stream: true` on every request.
- Licenses on GitHub that day: openai/codex Apache-2.0, google-gemini/gemini-cli Apache-2.0,
  pingdotgg/t3code MIT, anthropics/claude-code no open license.
- Before ours could be opened: the CLI crates are marked Proprietary, and `apps/cli/src/plans.rs` reads
  each plan's usage in credits, which D-2026-12-01-09 keeps from clients.

## Sources

- <https://code.claude.com/docs/en/legal-and-compliance>
- <https://code.claude.com/docs/en/agent-sdk/overview>
- <https://learn.chatgpt.com/docs/app-server>
- <https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt>
- <https://openai.com/form/sign-in-with-chatgpt-interest/>
- <https://antigravity.google/terms>
- <https://antigravity.google/docs/faq>
- <https://developers.openai.com/siwc/token-sharing-open-source>
- <https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations>
- <https://developers.openai.com/siwc/request-client-id>
