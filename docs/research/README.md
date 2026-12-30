# docs/research

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-29

The register of dated outside research: what each file holds, when its sources were read, and what to
read in its place today. The last part lists the official pages our operating documents rely on.

Research records what somebody saw on a date. It never overrides code, a decision, a contract or current
official documentation (`docs/README.md`, "Precedence"). A design or a requirement that came out of
research lives in its own owner, not here.

Two neighbours hold research of other kinds:

- `knowledge-base/50-competitors/` traces ChatGPT, Claude and Gemini feature by feature to our own
  requirements. It is newer than most files here: leader pages read 2026-11-22 and 2026-12-07, our side
  traced again on 2026-12-12. **Start there for "do the leaders have this?"**
- `docs/product/competitive-guidance.md` says how to use a comparison when building.

## How to use a file here

1. Find the subject below and take the row marked "Current for its subject".
2. Look at the date. A price, limit, model, term or policy older than a month is a clue, not a fact.
3. Open the cited page again before you act on a claim, and write down the new date.
4. If the page changed, follow the refresh rule below.

"Read" is the day the sources were read, from the file's own header. State words: **Current for its
subject**, the newest reading we have; **Replaced**, with what replaces it; **Record**, kept as evidence
of that day or of a decision; **Plan**, an idea and not a finding.

## The leaders' products

| File                                                                                                  | Read       | Main sources                                                | State                                                                                               |
| ----------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [leader-capability-gaps-2026-12-04](leader-capability-gaps-2026-12-04.md)                             | 2026-12-05 | Official pages of ChatGPT, Claude, Gemini, Grok, Perplexity | Current for its subject: 17 product areas against ours                                              |
| [claude-chatgpt-comparison-2026-11-18](claude-chatgpt-comparison-2026-11-18.md)                       | 2026-11-18 | OpenAI and Claude help centres and developer docs           | Current for ChatGPT and Claude where the file above is silent: 21 areas                             |
| [assistant-comparison-2026-11-11](assistant-comparison-2026-11-11.md)                                 | 2026-11-11 | Vendor pages of four assistants                             | Replaced for ChatGPT and Claude by the file above; still the wider record for Gemini and Perplexity |
| [competitor-surfaces-2026-10-24](competitor-surfaces-2026-10-24.md)                                   | 2026-10-24 | Vendor pages, by app                                        | Replaced for OpenAI, Anthropic, Google and Perplexity; still the record for the other vendors       |
| [chatgpt-claude-ecosystem-delta-2026-09-21](chatgpt-claude-ecosystem-delta-2026-09-21.md)             | 2026-09-21 | OpenAI and Claude help centres                              | Replaced by the November comparisons                                                                |
| [leader-clients-2026-09-14](leader-clients-2026-09-14.md)                                             | 2026-09-14 | Vendor docs, changelogs, store listings                     | Replaced by the November comparisons                                                                |
| [market-current-state-2026-09-05](market-current-state-2026-09-05.md)                                 | 2026-09-05 | Vendor and gateway pages                                    | Record. No newer reading covers gateways and the market as a whole                                  |
| [agent-products-2026-11-30](agent-products-2026-11-30.md)                                             | 2026-11-30 | Vendor pages and dated press on persistent agents           | Current for its subject; input to `docs/specs/agi-agents/`                                          |
| [cross-surface-continuity-2026-09-21](cross-surface-continuity-2026-09-21.md)                         | 2026-09-21 | OpenAI, Claude and Perplexity help pages                    | Record: the reason for one account across six surfaces                                              |
| [leader-mobile-ecosystem-valuations-2026-10-25](leader-mobile-ecosystem-valuations-2026-10-25.md)     | 2026-10-25 | Vendor pages, app stores, press                             | Record. Company values in it are certainly out of date                                              |
| [intelligent-ui-2026-10-25](intelligent-ui-2026-10-25.md)                                             | 2026-10-25 | OpenAI and Claude help and developer pages                  | Current for its subject: interactive answers                                                        |
| [desktop-leaders-2026-11-19](desktop-leaders-2026-11-19.md)                                           | 2026-11-19 | Desktop help pages of Claude and ChatGPT                    | Current for its subject                                                                             |
| [2026-12-11-suspended-account-experience-leaders](2026-12-11-suspended-account-experience-leaders.md) | 2026-12-11 | Help centres, developer forums                              | Current for its subject                                                                             |

## Plans, prices and limits

| File                                                                                                | Read       | Main sources                                                 | State                                                           |
| --------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| [pricing-pages-2026-12-12](pricing-pages-2026-12-12.md)                                             | 2026-12-12 | The public pricing pages of Claude and ChatGPT               | Current for how a pricing page is arranged                      |
| [chatgpt-plans-observed-2026-12-01](chatgpt-plans-observed-2026-12-01.md)                           | 2026-12-01 | ChatGPT used on a Free account; its pricing page             | Current for ChatGPT Free; the reason for D-2026-12-01-01 to -09 |
| [context-window-limits-2026-12-04](context-window-limits-2026-12-04.md)                             | 2026-12-04 | Help and plan pages of five assistants                       | Current for its subject                                         |
| [ai-plan-storage-and-usage-2026-11-07](ai-plan-storage-and-usage-2026-11-07.md)                     | 2026-11-07 | Help pages on storage and usage                              | Current for storage; use the files above for usage              |
| [flags-entitlements-credits-patterns-2026-12-10](flags-entitlements-credits-patterns-2026-12-10.md) | 2026-12-10 | LaunchDarkly, Unleash, Stripe, Statsig, GrowthBook, Orb docs | Current for its subject; input to `docs/specs/ceo-dashboard/`   |

## Workspaces, administration and privacy

| File                                                                                                            | Read       | Main sources                             | State                                                                        |
| --------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------- | ---------------------------------------------------------------------------- |
| [admin-controls-delta-2026-12-10](admin-controls-delta-2026-12-10.md)                                           | 2026-12-10 | ChatGPT and Claude admin pages           | Current: adds spend, roles, analytics and model restriction to the next file |
| [enterprise-plans-2026-11-29](enterprise-plans-2026-11-29.md)                                                   | 2026-11-29 | OpenAI and Anthropic business plan pages | Current for its subject                                                      |
| [workspace-memory-defaults-2026-12-09](workspace-memory-defaults-2026-12-09.md)                                 | 2026-12-09 | Help pages on memory in teams            | Current; the reason for D-2026-12-09-02 to -04                               |
| [enterprise-controls-architecture-evidence-2026-10-07](enterprise-controls-architecture-evidence-2026-10-07.md) | 2026-10-07 | Three official pages                     | Replaced by the November file, which read all three again                    |
| [privacy-disclosure-placement-2026-09-25](privacy-disclosure-placement-2026-09-25.md)                           | 2026-09-25 | Signed-in screens and privacy help pages | Record: where the leaders place a privacy notice                             |

## Coding, browser and extension products

| File                                                                                                                                                                   | Read       | Main sources                                                        | State                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [subscription-agents-in-agi-code-2026-12-24](subscription-agents-in-agi-code-2026-12-24.md)                                                                            | 2026-12-24 | OpenAI, Anthropic and Google terms and docs; the T3 Code repository | Current; the basis of D-2026-12-24-03. Read the terms again before release                |
| [chrome-extension-leaders-hands-on-2026-12-12](chrome-extension-leaders-hands-on-2026-12-12.md)                                                                        | 2026-12-12 | Four store builds, driven by hand                                   | Current for how they behave                                                               |
| [chrome-extension-leaders-2026-12-09](chrome-extension-leaders-2026-12-09.md)                                                                                          | 2026-12-08 | Vendor pages on browser assistants                                  | Current for what they document                                                            |
| [browser-assistants-2026-10-25](browser-assistants-2026-10-25.md)                                                                                                      | 2026-10-25 | Vendor pages on browser assistants                                  | Replaced in part by the December file; still holds the full October matrix                |
| [claude-chrome-ui-reference-2026-10-13](claude-chrome-ui-reference-2026-10-13.md), [chatgpt-chrome-ui-reference-2026-10-13](chatgpt-chrome-ui-reference-2026-10-13.md) | 2026-10-13 | Screenshots supplied by the founder                                 | Record of that day's screens                                                              |
| [coding-assistants-2026-10-25](coding-assistants-2026-10-25.md)                                                                                                        | 2026-10-25 | Docs and listings of coding assistants in editors                   | Current for its subject, two months old                                                   |
| [claude-code-workflow-references-2026-11-30](claude-code-workflow-references-2026-11-30.md)                                                                            | 2026-11-30 | 28 screenshots of Claude Code                                       | Record. The Code screens were rebuilt on 2026-12-24 from another source (D-2026-12-24-02) |
| [claude-desktop-code-tab-2026-11-13](claude-desktop-code-tab-2026-11-13.md)                                                                                            | 2026-11-13 | Claude's desktop Code tab, by hand                                  | Record, for the same reason                                                               |
| [leader-code-surface-2026-09-05](leader-code-surface-2026-09-05.md)                                                                                                    | 2026-09-05 | claude.ai code pages, by hand                                       | Replaced by the three files above                                                         |

## Observed screens

These describe what was on a screen on one day. `.agents/skills/agiworkforce-design` and
`docs/standards/ui-colour-and-interaction.md` own how ours look.

| File                                                                                                                                           | Read                          | Main sources                                                                                                       | State                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| [chatgpt-subscriber-look-2026-12-29](chatgpt-subscriber-look-2026-12-29.md)                                                                    | 2026-12-29                    | OpenAI's help pages, posts and pictures                                                                            | Current for ChatGPT for subscribers, all surfaces            |
| [mobile-leaders-direct-look-2026-12-29](mobile-leaders-direct-look-2026-12-29.md)                                                              | 2026-12-29                    | Five phone apps tapped through on the founder's iPhone: ChatGPT Free, Claude, Merlin, Gemini Free, Perplexity Free | Current for its subject, with the light in Gemini            |
| [mobile-leaders-2026-12-27](mobile-leaders-2026-12-27.md)                                                                                      | 2026-12-27                    | Store pictures, help pages, release notes and press                                                                | Current for Android and for the frame of the phone apps      |
| [mobile-layout-2026-11-12/](mobile-layout-2026-11-12/README.md)                                                                                | 2026-11-12, update 2026-12-04 | The founder's screenshots of four phone apps, and ours measured the same way                                       | Record: 13 documents and two data files; start at its README |
| [leader-settings-and-directory-reference-2026-09-07](leader-settings-and-directory-reference-2026-09-07.md)                                    | 2026-09-07                    | claude.ai and chatgpt.com, signed in                                                                               | Record                                                       |
| [leader-ui-measurements-2026-09-04](leader-ui-measurements-2026-09-04.md), [leader-ui-reference-2026-09-04](leader-ui-reference-2026-09-04.md) | 2026-09-04                    | The same                                                                                                           | Record                                                       |
| [claude-ai-ui-reference-2026-09-03](claude-ai-ui-reference-2026-09-03.md)                                                                      | 2026-09-03                    | claude.ai, signed in                                                                                               | Record                                                       |
| [leader-observation-2026-09-13](leader-observation-2026-09-13.md)                                                                              | 2026-09-13                    | The same                                                                                                           | Record                                                       |

## Models, providers and prompts

| File                                                                                                                                                                                                    | Read                     | Main sources                                                      | State                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [provider-and-leader-page-checks-2026-10-03](provider-and-leader-page-checks-2026-10-03.md)                                                                                                             | 2026-10-03               | OpenRouter, Claude and ChatGPT pages                              | Record. Current provider facts: `packages/ai/model-registry/catalog/`                                                                        |
| [provider-free-value-matrix-2026-09-01](provider-free-value-matrix-2026-09-01.md)                                                                                                                       | 2026-09-01               | Pricing and docs of 25 providers                                  | Draft, never approved (D-2026-11-28-21). Read every page again before use                                                                    |
| [free-inference-tos-workbook-2026-09-01](free-inference-tos-workbook-2026-09-01.md)                                                                                                                     | 2026-09-01               | Terms of eight free pools                                         | The same. The approved pools are in `apps/web/config/free-pools.json`                                                                        |
| [omniroute-learnings-2026-09-05](omniroute-learnings-2026-09-05.md)                                                                                                                                     | 2026-09-05               | The OmniRoute repository                                          | Record                                                                                                                                       |
| [data-providers-2026-11-28](data-providers-2026-11-28.md)                                                                                                                                               | 2026-11-28               | Terms and prices of map, weather, finance and search data         | Current for its subject; read the terms again before buying                                                                                  |
| [chat-system-prompt-references-2026-10-10](chat-system-prompt-references-2026-10-10.md)                                                                                                                 | 2026-10-10               | Public prompts and guidance, with their licences                  | Record of two old prompt versions; the served version is `CHAT_SYSTEM_PROMPT_PINNED_VERSION` in `apps/web/lib/prompts/chat-system-prompt.ts` |
| [assistant-identity-disclosure-2026-10-02](assistant-identity-disclosure-2026-10-02.md)                                                                                                                 | 2026-10-02               | OpenAI and Anthropic pages on what an assistant says about itself | Record                                                                                                                                       |
| [jev-typesafe-public-evidence-2026-09-21](jev-typesafe-public-evidence-2026-09-21.md), [2026-09-20-typesafe](2026-09-20-typesafe.md), [2026-09-20-jev-action-control](2026-09-20-jev-action-control.md) | 2026-09-20 to 2026-09-22 | TypeSafe docs and repositories                                    | Record for `docs/specs/jev-auto-routing/` and `docs/specs/semantic-decisions/`                                                               |

## Company, market and law

| File                                                                                                                                                                         | Read                      | Main sources                                 | State                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [global-distribution-research-2026-10-05](global-distribution-research-2026-10-05.md)                                                                                        | 2026-10-04 and 2026-10-05 | Government and regulator sites, vendor terms | Record, not legal advice. `docs/compliance/global-distribution.md` and `docs/compliance/compliance-matrix.md` hold what we act on |
| [agiworkforce-pre-advertising-2026-10-12](agiworkforce-pre-advertising-2026-10-12.md)                                                                                        | 2026-10-12                | Competitor offers and our own site           | Record. Positioning is in `docs/marketing/positioning.md`                                                                         |
| [agiworkforce-business-assessment-2026-10-11](agiworkforce-business-assessment-2026-10-11.md)                                                                                | 2026-10-11                | The same                                     | Replaced for account and payment facts by the file above                                                                          |
| [vercel-to-cloudflare-feasibility-2026-12-12](vercel-to-cloudflare-feasibility-2026-12-12.md), [cloudflare-worker-bundle-2026-12-12](cloudflare-worker-bundle-2026-12-12.md) | 2026-12-12                | Cloudflare and OpenNext docs; a local build  | Record. D-2026-12-25-02 chose another home                                                                                        |
| [autonomous-company-roadmap](autonomous-company-roadmap.md)                                                                                                                  | 2026-05-21                | OpenAI, Anthropic, GitHub, Intercom pages    | Plan. Two paths it names never existed; `docs/product/roadmap.md` is the roadmap                                                  |
| [agentic-company-research-prompts](agentic-company-research-prompts.md)                                                                                                      | 2026-05-21                | None: a list of questions                    | Plan                                                                                                                              |

## Method

| File                                                                        | Read       | Main sources                                                  | State                                                        |
| --------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------- | ------------------------------------------------------------ |
| [documentation-benchmark-2026-12-26](documentation-benchmark-2026-12-26.md) | 2026-12-26 | Anthropic's sites; Google SRE, NIST, OWASP, Stripe and others | Current; the full source tables of the documentation program |

`evidence/` holds the raw material behind some files: source lists with checksums
(`2026-09-20-typesafe-sources.json`, `agiworkforce-pre-advertising-2026-10-12.json`,
`competitor-ecosystem-delta-2026-09-29.json`), pictures of our own pricing pages of 2026-12-12 and one
provider account screen of 2026-09-01. It is never cited alone.

## Refresh rule

- **Before a decision.** A price, limit, model, term, store rule or legal duty is read again on its
  official page in the same working session (`AGENTS.md` section 1). A date in this register is never
  enough.
- **A new reading is a new file**, `<subject>-YYYY-MM-DD.md`, with status, owner, the day it was read, the
  pages, and a label on each claim: documented, observed, inferred or unknown. A dated file keeps its
  findings. Only its status line changes, to name what replaced it.
- **In the same change:** add the row here, change the state of the row it replaces, and add an entry to
  `docs/agent-context/doc-status.json` when readers could mistake the old file for the current one.
- **Monthly**, in the documentation pass of `docs/runbooks/post-launch-maintenance.md`: look at the rows
  marked "Current for its subject". If one is older than three months and a decision or page still rests on
  it, read it again or mark it a record.
- **Delete** a file only when nothing cites it and nothing was decided from it. `git grep -n "<name>"`
  answers both.
- **Never** store another company's page, a private account screen or a bill here. Link the page, and
  write what it says in our own words.

## Standing references

Official pages that an operating document depends on all the time. When one changes, open the document
beside it. The last column is the day it was last read for that document. The wider list, with what each
page was used for, is in
[documentation-benchmark-2026-12-26.md](documentation-benchmark-2026-12-26.md).

| Subject                                | Official page                                                                                                                                                                                                                                                       | Documents that rest on it                                                                                          | Last read  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------- |
| Model retirement, Anthropic            | [Model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations)                                                                                                                                                                           | `docs/runbooks/model-lifecycle.md`, `docs/standards/deprecation-policy.md`                                         | 2026-12-26 |
| Model retirement, OpenAI               | [Deprecations](https://developers.openai.com/api/docs/deprecations)                                                                                                                                                                                                 | The same                                                                                                           | 2026-12-26 |
| Model retirement, Google               | [Gemini deprecations](https://aistudio.google.com/docs/deprecations)                                                                                                                                                                                                | The same                                                                                                           | 2026-12-26 |
| Connector protocol                     | [MCP versions](https://modelcontextprotocol.io/specification/versioning), [deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated), [authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) | `docs/architecture/extensions.md`, `docs/runbooks/connector-oauth-apps.md`, `docs/development/connectors-setup.md` | 2026-12-26 |
| Payment events                         | [Stripe webhooks](https://docs.stripe.com/webhooks), [undelivered events](https://docs.stripe.com/events/manage-webhook-endpoints)                                                                                                                                  | `docs/architecture/billing-and-pricing.md`                                                                         | 2026-12-26 |
| Subscriptions, refunds, disputes       | [Subscriptions](https://docs.stripe.com/billing/subscriptions/overview), [refunds](https://docs.stripe.com/refunds), [disputes](https://docs.stripe.com/disputes/how-disputes-work)                                                                                 | `docs/architecture/billing-and-pricing.md`, `docs/runbooks/billing-support-and-refunds.md`                         | 2026-12-26 |
| Application security                   | [OWASP ASVS](https://asvs.owasp.org/), [API Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10)                                                                                                                                                       | `docs/security/threat-model.md`                                                                                    | 2026-12-26 |
| Security of models and agents          | [LLM Top 10, 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/), [Agentic Top 10, 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/)                                                                                                | `docs/security/threat-model.md`                                                                                    | 2026-12-26 |
| Secure development                     | [NIST SSDF](https://csrc.nist.gov/projects/ssdf)                                                                                                                                                                                                                    | `docs/security/vulnerability-management.md`                                                                        | 2026-12-26 |
| AI risk                                | [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework)                                                                                                                                                                                                | `docs/security/threat-model.md`, `docs/compliance/compliance-matrix.md`                                            | 2026-12-26 |
| Incidents                              | [Incident response](https://sre.google/workbook/incident-response/), [SP 800-61r3](https://csrc.nist.gov/pubs/sp/800/61/r3/final)                                                                                                                                   | `docs/runbooks/incident-response.md`                                                                               | 2026-12-26 |
| Service objectives                     | [Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)                                                                                                                                                                                                   | `docs/product/non-functional-requirements.md`                                                                      | 2026-12-26 |
| Names for model telemetry              | [OpenTelemetry GenAI conventions](https://github.com/open-telemetry/semantic-conventions-genai)                                                                                                                                                                     | `docs/standards/naming-conventions.md`                                                                             | 2026-12-26 |
| Runner prices and private repositories | [GitHub Actions pricing](https://docs.github.com/en/billing/reference/actions-runner-pricing), [secure use](https://docs.github.com/en/actions/reference/security/secure-use)                                                                                       | `docs/runbooks/private-repository.md`, D-2026-12-24-08                                                             | 2026-12-24 |
| Kinds of document, decision records    | [Diataxis](https://diataxis.fr/compass/), [ADR](https://adr.github.io/)                                                                                                                                                                                             | `docs/standards/documentation.md`                                                                                  | 2026-12-26 |

Legal and store sources are not listed here. Their owner is `docs/compliance/compliance-matrix.md`, which
keeps a source and a date for each obligation.
