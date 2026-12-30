# A question to the person needs no permission

Status: Current
Owner: Engineering
Last updated: 2026-12-30

- **D-2026-12-30-06 `ask_clarifying_questions` runs under every approval setting.** With "Ask every time", AGI
  asked "Ask you a question?" with Deny and Allow, and showed the question only after Allow. The tool has no
  effect besides the question, reads nothing and sends nothing, so the permission protected nobody and cost a
  step. ChatGPT and Claude show such a question at once. It is the only tool with `asksThePerson` in
  `apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts`; the tests name it, so a second one needs a
  decision of its own. A saved deny still holds, and every other tool still asks under that setting.
