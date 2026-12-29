# Open-weight models through OpenRouter, closed models from their creator

Status: Current
Owner: Founder
Last updated: 2026-12-22

Which service answers a managed chat model. The routes themselves are owned by
`packages/ai/model-registry/catalog/`, and the ranking by `rankRoutes` in
`packages/ai/routing/src/auto.ts` with its Rust mirror.

- **D-2026-12-22-01 A model whose weights are public is served through OpenRouter, on the cheapest
  approved host. A model whose weights are closed is served by its creator, with a gateway only as
  the backup.**
  - **Why.** Only public weights can be hosted by a competing company, so only those are cheaper
    elsewhere. For a closed model a gateway charges the creator's price and adds its own fee.
  - **How it holds.** Ranking tries a closed model's own provider before it compares prices, and
    `creator-first-routes.test.ts` checks every model a plan can pick.
- **D-2026-12-22-02 Zhipu's closed GLM model goes to Z.ai, and Alibaba's closed Qwen model to Qwen
  Cloud's US region.** Both were refused before: Z.ai by the legal exclusion, because its group is
  Chinese, and Qwen Cloud by a hold pending legal review. The owner lifted that for these two routes
  by name (`residencyAdmission.exemptRoutes`, `legalOnly`). Nothing else from either company, and
  nothing from DeepSeek's or Moonshot's own services, is let through.
  - **What stays enforced.** A workspace that allows only United States processing, or that blocks a
    provider, still refuses these routes. Z.ai is not counted as a no-training provider, because its
    terms allow training to improve its safety mechanisms and to answer support requests.
  - **Qwen runs in the United States only.** Managed traffic uses its own key, `QWEN_US_API_KEY`, and
    the Virginia endpoint. The key must come from a workspace created with the US deployment scope:
    the region's default workspace can run in mainland China, and the address is the same for both,
    so the product cannot check it. With no key set, the OpenRouter route to the same US hosts
    answers.
  - **GLM uses Z.ai's international address only.** Zhipu also runs a mainland China platform, and
    the shared adapter defaults to it for customers' own keys, so the managed service sets
    `ZHIPU_INTERNATIONAL_BASE_URL` itself. The requested reasoning level is sent too, because Z.ai's
    default is the deepest and most expensive.
  - **Seen working.** On 2026-12-22 both models answered a text question, read an image, called a
    tool and used its result through these adapters, from a developer machine. Not yet in the app.
  - **What is not settled.** Whether 28 CFR part 202 (the US rule on sending sensitive personal data
    to companies tied to countries of concern) limits this. No counsel is retained
    (D-2026-12-02-24); this record is not legal advice.
  - **Before it goes live.** `/subprocessors`, `/privacy` and the FAQ change in the same release. The
    Qwen route also needs a platform administrator to lift the mandatory restriction an earlier
    catalog may have recorded for it.
- **D-2026-12-23-01 The thinking switch starts on for the Qwen and DeepSeek models, and turning it
  off really stops the thinking.** Their providers think unless told not to, and the switch used to
  show off while they did. Answers and costs stay as they were for anyone who never touches it. The
  catalog marks these models (`chatThinkingDefault`), and Claude models keep starting off.
  - **How off is sent.** Only an explicit `thinking: disabled` counts, because released apps send
    `thinking_mode: false` for everyone who never touched the switch.
- **D-2026-12-23-02 The newest models are tested after the deploy, not in a paid run before it.**
  The founder chose this knowing that none had been through the safety screen or the eval gate. One
  request to each family's replacement was approved, because a slot only moves to a model that has
  answered. The catalog's verification log names each model.
  - **Replaced in their family, Auto included:** OpenAI's frontier model, Google's general model,
    Moonshot's Kimi, and Anthropic's Opus and Sonnet. Each answered on 2026-12-23 or 2026-12-24.
    The versions before them retire, by the newest-version rule. The way back is the previous
    deployment.
    Note of 2026-12-29: for Kimi, "Auto included" is replaced by D-2026-12-29-02.
  - **Added for people who pick them:** Google's two larger models, its newer image model and
    ByteDance's newer video model. Nothing defaults to them, and none has answered a request from
    this account yet.
  - **What users will notice.** The new Sonnet always thinks, so its thinking switch is gone. The new
    Opus has no fast mode on the Claude API yet, so fast mode is offered nowhere until it does.
  - **Waiting:** OpenAI's newer live voice and transcription models, because their slots ask for
    facts OpenAI does not publish, and Google's two newer live models, because no feature uses them.
  - **What this does not claim.** No certification is signed for these models. Lines such as an
    approved canary or a ready dashboard describe things nobody has done, so that check stays red on
    the pull request.
- **D-2026-12-22-03 No chat model that reads only text is offered.** The OpenRouter import skips
  them, and a registry test holds the rule.
