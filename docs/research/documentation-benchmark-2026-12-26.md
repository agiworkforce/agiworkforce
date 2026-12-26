# Documentation benchmark, 2026-12-26

Status: Dated external research
Owner: Repository maintainers
Last updated: 2026-12-26
Verified: 2026-12-26

What Anthropic's public documentation covers and how it is organised, what we take from it as a method,
what we leave out, and every outside source the documentation program of 2026-12-26 used.

This is evidence of what other organisations publish on one day. It is not a description of our product
and not a rule. The rules that came out of it are in `docs/standards/documentation.md`. Feature
comparisons are elsewhere: `knowledge-base/50-competitors/` and the notes listed in
[README.md](README.md). All summaries are in our own words.

## How it was read

- 40 pages of Anthropic and 62 pages of other publishers were opened on 2026-12-26 and are
  listed below. More were opened to see how a site is arranged and are not cited.
- Many long pages were read by headings and selected sections, not in full. The last section but one names
  what was not read.
- Nothing was signed in to, bought or requested. Documents that a publisher gives only on request were
  not seen.
- Our side was compared by reading code and documents on `main`. Nothing was run.

## What Anthropic's documentation covers

It is not one site. Each site has one kind of reader.

| Site                                                                                                                                                                                                                                                                          | Reader                                        | How it is arranged                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Claude Help Center](https://support.claude.com/en/)                                                                                                                                                                                                                          | A customer or a workspace administrator       | Collections by subject. Team and Enterprise have their own group, with billing, administration, analytics and security apart. Identity has setup and troubleshooting for each identity provider |
| [Claude Platform docs](https://platform.claude.com/docs/en/api/errors)                                                                                                                                                                                                        | A developer or an API administrator           | Guides, an API reference, a separate administration group, dated release notes, and a machine-readable list of all pages                                                                        |
| [Claude Code docs](https://code.claude.com/docs/en/admin-setup)                                                                                                                                                                                                               | A developer or an IT administrator            | Task pages, a rollout guide built as a map of decisions, and one error page to search by the text on the screen                                                                                 |
| [Privacy Center](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), [Trust Center](https://trust.anthropic.com/resources), [status page](https://status.claude.com/history) and [legal pages](https://www.anthropic.com/legal/aup) | A buyer, a regulator or a security researcher | Consumer and business answers apart, evidence documents, incident history, and an effective date on each legal text                                                                             |

Six habits explain most of its quality:

1. **It says what happens at the edge.** A limit page says what the person sees, how long it lasts and
   what to do. An exhausted budget and a rate limit share an HTTP status but have different codes and
   advice.
2. **It says what a feature does not cover.** The page on data retention lists the exceptions as openly as
   the rule.
3. **A departure gets its own notice**: when it was announced, when it ends, where it still works, what
   happens to old work and how to move.
4. **It warns before a lockout.** A control that can shut an administrator out explains the way back before
   the way in.
5. **It splits by who is asking.** Consumer and business, person and administrator, cloud and local get
   separate answers instead of one vague one.
6. **It separates a fault from a shortage.** An error that means "too busy" is explained apart from an
   incident on the status page.

## What we adopt as method

| Method                                                                                                        | Where we apply it                                                          |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Each limit, lifecycle and data page answers three questions: what happens, what can I do, what is not covered | `docs/standards/documentation.md`, checklist and page order                |
| One page for errors, with a stable code, "wait or stop" and what to send to support                           | `apps/web/content/docs/api/errors-and-limits.md`                           |
| An administrator's page for settings that a company puts on its machines                                      | `apps/web/content/support/managed-settings.md`                             |
| Known limitations stated to customers                                                                         | `apps/web/content/support/known-limitations.md`                            |
| Retirement of a model written as a procedure, with the notice it needs                                        | `docs/runbooks/model-lifecycle.md`, `docs/standards/deprecation-policy.md` |
| A register of outside services and of the documents that depend on them                                       | `docs/compliance/vendor-register.md`                                       |
| Threats with an identifier, a control, a test and what remains                                                | `docs/security/threat-model.md`                                            |
| Kinds of document kept apart, and a decision record with a state                                              | `docs/standards/documentation.md`                                          |

## What we do not adopt

- **Their architecture.** They develop, host and process one family of models. We route to many developers
  and hosts, and offer Cloud, a person's own key and Local. An answer about data, price or lifecycle
  needs up to three cases with us (`docs/architecture/trust-boundaries.md`).
- **Their dates and promises.** They decide when their models end. We follow each provider's date and our
  own window (D-2026-12-09-01). Their notice periods, refund terms and retention periods are theirs.
- **Their meaning of a term.** "Zero data retention" there is about their own storage. With us a workspace
  setting limits which providers may receive a request. Never reuse the term without saying which is meant.
- **Certificates.** They hold some. We claim only what `docs/compliance/trust-claims.json` records.
- **Visual design.** Layout, colour and style were not compared. Design references have their own process
  (`.agents/skills/agiworkforce-design`).
- **Their size.** Hundreds of help articles serve their product. We add a page when a reader has a question
  that no page answers.
- **Their words.** Nothing is copied. A source is paraphrased and linked.

## What the comparison said about us

Of 26 subjects compared with Anthropic's documentation, 5 needed nothing, 19 needed a correction or a
section in a document that existed, and 2 needed a new page. Breadth was not the main problem. False or
missing statements at the edges were: limits, retirement, errors, people who leave a workspace.

From the other sources, four facts are easy to get wrong from memory:

- NIST published a draft successor to its AI risk framework on 2026-12-09. Version 1.0 and the generative
  AI profile are still the final texts.
- OWASP's list for applications built on language models has a 2026 edition with a new order. The 2025
  numbers must not be used.
- The OpenTelemetry names for model calls moved to a repository of their own and are still in development,
  so a document must name the version it follows.
- DORA now describes five delivery metrics, not four.

## Sources: Anthropic

"Our document" is where the source helps a reader. It is not a claim that the document does what the
source does.

| Source                                                                                                                                                                                                                                    | Publisher                       | Accessed   | Used for                                                             | Our document                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| [Model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations)                                                                                                                                                 | Anthropic, Claude Platform docs | 2026-12-26 | What a model retirement notice has to answer                         | `docs/standards/deprecation-policy.md`                   |
| [API versions](https://platform.claude.com/docs/en/api/versioning)                                                                                                                                                                        | Anthropic, Claude Platform docs | 2026-12-26 | What a stable API version promises                                   | `docs/standards/http-api-surface.md`                     |
| [Claude API errors](https://platform.claude.com/docs/en/api/errors)                                                                                                                                                                       | Anthropic, Claude Platform docs | 2026-12-26 | How an error reference is built, and errors that share a status      | `apps/web/content/docs/api/errors-and-limits.md`         |
| [Rate limits](https://platform.claude.com/docs/en/api/rate-limits)                                                                                                                                                                        | Anthropic, Claude Platform docs | 2026-12-26 | Telling a rate limit from a spending cap                             | `docs/standards/api-rate-limits.md`                      |
| [Beta headers](https://platform.claude.com/docs/en/api/beta-headers)                                                                                                                                                                      | Anthropic, Claude Platform docs | 2026-12-26 | How an unfinished feature is labelled                                | `docs/standards/http-api-surface.md`                     |
| [API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)                                                                                                                                        | Anthropic, Claude Platform docs | 2026-12-26 | Retention stated for each feature, with what is not covered          | `docs/architecture/RETENTION_MATRIX.md`                  |
| [Administering Claude](https://platform.claude.com/docs/en/manage-claude/administering-claude)                                                                                                                                            | Anthropic, Claude Platform docs | 2026-12-26 | An entry page for administrators, arranged by task                   | `docs/architecture/administration.md`                    |
| [Admin API](https://platform.claude.com/docs/en/manage-claude/admin-api)                                                                                                                                                                  | Anthropic, Claude Platform docs | 2026-12-26 | Breadth of administration that can be automated                      | `docs/architecture/administration.md`                    |
| [Usage and Cost Analytics API](https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api)                                                                                                                                | Anthropic, Claude Platform docs | 2026-12-26 | How usage reports define their figures                               | `docs/architecture/data-and-analytics.md`                |
| [Compliance API](https://platform.claude.com/docs/en/manage-claude/compliance-api)                                                                                                                                                        | Anthropic, Claude Platform docs | 2026-12-26 | What a compliance feed keeps and for how long                        | `docs/compliance/siem-event-schema.md`                   |
| [IP allowlisting](https://platform.claude.com/docs/en/manage-claude/ip-allowlist)                                                                                                                                                         | Anthropic, Claude Platform docs | 2026-12-26 | Warning about a lockout before the control is turned on              | `docs/runbooks/organization-policy-lockout.md`           |
| [Organization webhooks](https://platform.claude.com/docs/en/manage-claude/organization-webhooks)                                                                                                                                          | Anthropic, Claude Platform docs | 2026-12-26 | What a webhook contract states: repeats, order, retries, catching up | `docs/standards/http-api-surface.md`                     |
| [Subscribe to webhooks (Managed Agents)](https://platform.claude.com/docs/en/managed-agents/webhooks)                                                                                                                                     | Anthropic, Claude Platform docs | 2026-12-26 | Delivery rules of event webhooks                                     | `docs/standards/http-api-surface.md`                     |
| [Permission policies](https://platform.claude.com/docs/en/managed-agents/permission-policies)                                                                                                                                             | Anthropic, Claude Platform docs | 2026-12-26 | Describing approval of tool calls                                    | `docs/architecture/agent-runtime.md`                     |
| [Using agent memory](https://platform.claude.com/docs/en/managed-agents/memory)                                                                                                                                                           | Anthropic, Claude Platform docs | 2026-12-26 | Seeing, correcting and removing memories                             | `docs/architecture/memory-and-context.md`                |
| [Claude Platform release notes](https://platform.claude.com/docs/en/release-notes/overview)                                                                                                                                               | Anthropic, Claude Platform docs | 2026-12-26 | Separate notes for the API and for each app                          | `CHANGELOG.md`                                           |
| [Set up Claude Code for your organization](https://code.claude.com/docs/en/admin-setup)                                                                                                                                                   | Anthropic, Claude Code docs     | 2026-12-26 | A decision map for an administrator before a rollout                 | `docs/compliance/enterprise-operations.md`               |
| [Deploy managed settings](https://code.claude.com/docs/en/managed-settings)                                                                                                                                                               | Anthropic, Claude Code docs     | 2026-12-26 | Settings a company puts on its machines                              | `apps/web/content/support/managed-settings.md`           |
| [Enterprise network configuration](https://code.claude.com/docs/en/network-config)                                                                                                                                                        | Anthropic, Claude Code docs     | 2026-12-26 | Hosts a network has to allow, with the reason                        | `apps/web/content/support/system-requirements.md`        |
| [Data usage](https://code.claude.com/docs/en/data-usage)                                                                                                                                                                                  | Anthropic, Claude Code docs     | 2026-12-26 | What leaves the machine, for each way of running                     | `apps/web/content/docs/data/where-work-runs.md`          |
| [Feature availability](https://code.claude.com/docs/en/feature-availability)                                                                                                                                                              | Anthropic, Claude Code docs     | 2026-12-26 | One table of features by plan and provider                           | `apps/web/content/docs/data/where-work-runs.md`          |
| [Error reference](https://code.claude.com/docs/en/errors)                                                                                                                                                                                 | Anthropic, Claude Code docs     | 2026-12-26 | Finding an error by the text on the screen                           | `apps/web/content/support/troubleshooting.md`            |
| [Claude Help Center (home and collections)](https://support.claude.com/en/)                                                                                                                                                               | Anthropic, Claude Help Center   | 2026-12-26 | How a help centre is grouped                                         | `apps/web/content/support/`                              |
| [How to get support](https://support.claude.com/en/articles/9015913-how-to-get-support)                                                                                                                                                   | Anthropic, Claude Help Center   | 2026-12-26 | What support does for each plan, and who reaches a person            | `docs/runbooks/support-operations.md`                    |
| [Request a refund for a paid Claude plan](https://support.claude.com/en/articles/12386328-request-a-refund-for-a-paid-claude-plan)                                                                                                        | Anthropic, Claude Help Center   | 2026-12-26 | Refund answers for each way of buying                                | `apps/web/content/support/billing-and-plans.md`          |
| [Cancel a paid subscription](https://support.claude.com/en/articles/8325617-cancel-your-pro-max-or-ultra-subscription)                                                                                                                    | Anthropic, Claude Help Center   | 2026-12-26 | What ends when a plan is cancelled                                   | `apps/web/content/support/billing-and-plans.md`          |
| [How do usage and length limits work?](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)                                                                                                               | Anthropic, Claude Help Center   | 2026-12-26 | Separating a usage limit from the length of a chat                   | `apps/web/content/support/usage-and-credits.md`          |
| [Troubleshoot Claude error messages](https://support.claude.com/en/articles/12466728-troubleshoot-claude-error-messages)                                                                                                                  | Anthropic, Claude Help Center   | 2026-12-26 | Error help in the words the person sees                              | `apps/web/content/support/troubleshooting.md`            |
| [Help article: a model was removed from the model selector](https://support.claude.com/en/articles/17444146)                                                                                                                              | Anthropic, Claude Help Center   | 2026-12-26 | A notice for a model that leaves an app                              | `docs/runbooks/model-lifecycle.md`                       |
| [Safeguards warnings and appeals](https://support.claude.com/en/articles/8241253-safeguards-warnings-and-appeals)                                                                                                                         | Anthropic, Claude Help Center   | 2026-12-26 | Reasons, appeals and what a blocked person may still do              | `docs/runbooks/support-operations.md`                    |
| [What happens to a user's data when they are removed from a Team or Enterprise organization?](https://support.claude.com/en/articles/12053672-what-happens-to-a-user-s-data-when-they-are-removed-from-a-team-or-enterprise-organization) | Anthropic, Claude Help Center   | 2026-12-26 | What happens to the work of a person who leaves                      | `apps/web/content/support/workspace-roles-and-groups.md` |
| [Switch to a different Identity Provider (IdP)](https://support.claude.com/en/articles/13443687-switch-to-a-different-identity-provider-idp)                                                                                              | Anthropic, Claude Help Center   | 2026-12-26 | Order of steps when the sign-in provider changes                     | `docs/compliance/enterprise-operations.md`               |
| [Access audit logs](https://support.claude.com/en/articles/9970975-access-audit-logs)                                                                                                                                                     | Anthropic, Claude Help Center   | 2026-12-26 | What an audit export holds and leaves out                            | `docs/compliance/siem-event-schema.md`                   |
| [How long do you store my organization's data?](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)                                                                                              | Anthropic Privacy Center        | 2026-12-26 | Retention answers for business customers                             | `docs/architecture/RETENTION_MATRIX.md`                  |
| [Claude Status - Incident History](https://status.claude.com/history)                                                                                                                                                                     | Anthropic status page           | 2026-12-26 | What an incident entry shows                                         | `docs/runbooks/incident-communication.md`                |
| [Anthropic Trust Center (resources)](https://trust.anthropic.com/resources)                                                                                                                                                               | Anthropic Trust Center          | 2026-12-26 | Kinds of evidence a buyer asks for                                   | `docs/compliance/trust-claims.json`                      |
| [Responsible Disclosure Policy](https://www.anthropic.com/responsible-disclosure-policy)                                                                                                                                                  | Anthropic                       | 2026-12-26 | Scope and rules for vulnerability reports                            | `SECURITY.md`                                            |
| [Usage Policy](https://www.anthropic.com/legal/aup)                                                                                                                                                                                       | Anthropic                       | 2026-12-26 | Structure of an acceptable use policy                                | `docs/compliance/policy-versions.json`                   |
| [Consumer Terms of Service](https://www.anthropic.com/legal/consumer-terms)                                                                                                                                                               | Anthropic                       | 2026-12-26 | Structure of consumer terms                                          | `docs/compliance/policy-versions.json`                   |
| [Anthropic Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy)                                                                                                                | Anthropic, Claude Help Center   | 2026-12-26 | What a directory asks of its publishers                              | `docs/development/plugins-directory.md`                  |

## Sources: other publishers

### Reliability

| Source                                                                                                     | Publisher | Accessed   | Used for                                             | Our document                                    |
| ---------------------------------------------------------------------------------------------------------- | --------- | ---------- | ---------------------------------------------------- | ----------------------------------------------- |
| [Example Error Budget Policy (SRE Workbook, Appendix B)](https://sre.google/workbook/error-budget-policy/) | Google    | 2026-12-26 | What a rule for a spent error budget has to say      | `docs/product/non-functional-requirements.md`   |
| [Implementing SLOs (SRE Workbook)](https://sre.google/workbook/implementing-slos/)                         | Google    | 2026-12-26 | What a service objective document contains           | `docs/product/non-functional-requirements.md`   |
| [Alerting on SLOs (SRE Workbook)](https://sre.google/workbook/alerting-on-slos/)                           | Google    | 2026-12-26 | Checking our burn-rate alerts                        | `docs/product/non-functional-requirements.md`   |
| [Incident Response (SRE Workbook)](https://sre.google/workbook/incident-response/)                         | Google    | 2026-12-26 | Who commands, who speaks and who acts in an incident | `docs/runbooks/incident-response.md`            |
| [Managing Incidents (SRE Book)](https://sre.google/sre-book/managing-incidents/)                           | Google    | 2026-12-26 | When to declare an incident and how to hand it over  | `docs/runbooks/incident-response.md`            |
| [Postmortem Culture (SRE Book)](https://sre.google/sre-book/postmortem-culture/)                           | Google    | 2026-12-26 | When a review after an incident is due               | `docs/runbooks/incident-postmortem-template.md` |
| [Being On-Call (SRE Book)](https://sre.google/sre-book/being-on-call/)                                     | Google    | 2026-12-26 | What a rotation of one person cannot promise         | `docs/runbooks/incident-response.md`            |
| [The Evolving SRE Engagement Model (SRE Book)](https://sre.google/sre-book/evolving-sre-engagement-model/) | Google    | 2026-12-26 | What a readiness review looks at                     | `docs/runbooks/public-launch.md`                |
| [Launch Coordination Checklist (SRE Book, Appendix E)](https://sre.google/sre-book/launch-checklist/)      | Google    | 2026-12-26 | Checking a launch plan for gaps                      | `docs/runbooks/public-launch.md`                |
| [Eliminating Toil (SRE Book)](https://sre.google/sre-book/eliminating-toil/)                               | Google    | 2026-12-26 | The meaning of repeated manual work                  | `docs/runbooks/post-launch-maintenance.md`      |

### Security, AI risk and secure development

| Source                                                                                                                          | Publisher                    | Accessed   | Used for                                            | Our document                                |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------- | --------------------------------------------------- | ------------------------------------------- |
| [NIST Cybersecurity Framework 2.0 (CSWP 29)](https://nvlpubs.nist.gov/nistpubs/CSWP/NIST.CSWP.29.pdf)                           | NIST                         | 2026-12-26 | Functions of a security programme                   | `docs/security/threat-model.md`             |
| [SP 1300, CSF 2.0 Small Business Quick-Start Guide](https://csrc.nist.gov/pubs/sp/1300/final)                                   | NIST                         | 2026-12-26 | Where a small company starts                        | `docs/security/threat-model.md`             |
| [SP 800-61r3, Incident Response Recommendations (CSF 2.0 profile)](https://csrc.nist.gov/pubs/sp/800/61/r3/final)               | NIST                         | 2026-12-26 | Roles and policy in a security incident             | `docs/runbooks/incident-response.md`        |
| [SP 800-218, SSDF Version 1.1](https://csrc.nist.gov/pubs/sp/800/218/final)                                                     | NIST                         | 2026-12-26 | Secure development and handling a reported weakness | `docs/security/vulnerability-management.md` |
| [SP 800-218 Rev. 1, SSDF Version 1.2 (initial public draft)](https://csrc.nist.gov/pubs/sp/800/218/r1/ipd)                      | NIST                         | 2026-12-26 | A draft that must not be cited as final             | `docs/security/vulnerability-management.md` |
| [SSDF project page](https://csrc.nist.gov/projects/ssdf)                                                                        | NIST                         | 2026-12-26 | Which version of the framework is current           | `docs/security/vulnerability-management.md` |
| [AI Risk Management Framework page](https://www.nist.gov/itl/ai-risk-management-framework)                                      | NIST                         | 2026-12-26 | Which text on AI risk is final                      | `docs/security/threat-model.md`             |
| [SI RMF 2.0 Initial Public Draft (SP 2400-101)](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.2400-101.ipd.pdf) | NIST                         | 2026-12-26 | A draft that must not be cited as final             | `docs/security/threat-model.md`             |
| [AI RMF Core](https://airc.nist.gov/airmf-resources/airmf/5-sec-core/)                                                          | NIST                         | 2026-12-26 | Functions for managing AI risk                      | `docs/security/threat-model.md`             |
| [NIST AI 600-1, Generative AI Profile](https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.600-1.pdf)                                  | NIST                         | 2026-12-26 | Kinds of generative AI risk                         | `docs/security/threat-model.md`             |
| [OWASP ASVS 5.0.0](https://asvs.owasp.org/)                                                                                     | OWASP                        | 2026-12-26 | Which security documents an application needs       | `docs/security/threat-model.md`             |
| [OWASP API Security Top 10 2023](https://api-security.owasp.org/editions/2023/en/0x11-t10)                                      | OWASP                        | 2026-12-26 | API threats and their identifiers                   | `docs/security/threat-model.md`             |
| [OWASP Top 10:2025](https://top10.owasp.org/2025/)                                                                              | OWASP                        | 2026-12-26 | Web application threats and their identifiers       | `docs/security/threat-model.md`             |
| [OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/top-10-for-llm-applications-2026/)                             | OWASP GenAI Security Project | 2026-12-26 | Model and prompt threats; use the 2026 numbering    | `docs/security/threat-model.md`             |
| [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/)                     | OWASP GenAI Security Project | 2026-12-26 | Agent threats and their identifiers                 | `docs/security/threat-model.md`             |
| [OWASP MCP Top 10](https://owasp.org/projects/mcp-top-10)                                                                       | OWASP                        | 2026-12-26 | Connector threats; still a beta list                | `docs/security/threat-model.md`             |
| [Agent Control Standard (ACS)](https://genai.owasp.org/resource/agent-control-standard-acs/)                                    | OWASP GenAI Security Project | 2026-12-26 | Watched, not used yet                               | `docs/security/threat-model.md`             |

### Connectors and the Model Context Protocol

| Source                                                                                                         | Publisher              | Accessed   | Used for                                                       | Our document                            |
| -------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------- | -------------------------------------------------------------- | --------------------------------------- |
| [MCP versioning](https://modelcontextprotocol.io/specification/versioning)                                     | Model Context Protocol | 2026-12-26 | Which protocol version is current and how long a feature stays | `docs/architecture/extensions.md`       |
| [MCP key changes, 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)              | Model Context Protocol | 2026-12-26 | What changed in the current protocol                           | `docs/architecture/extensions.md`       |
| [MCP deprecated features](https://modelcontextprotocol.io/specification/2026-07-28/deprecated)                 | Model Context Protocol | 2026-12-26 | The planned end of clients that register themselves            | `docs/runbooks/connector-oauth-apps.md` |
| [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)              | Model Context Protocol | 2026-12-26 | Rules for signing in to a connector                            | `docs/architecture/extensions.md`       |
| [MCP security best practices](https://modelcontextprotocol.io/docs/tutorials/security/security_best_practices) | Model Context Protocol | 2026-12-26 | Threats to connectors and local servers                        | `docs/security/threat-model.md`         |

### Payments and business metrics

| Source                                                                                      | Publisher | Accessed   | Used for                                     | Our document                                   |
| ------------------------------------------------------------------------------------------- | --------- | ---------- | -------------------------------------------- | ---------------------------------------------- |
| [Stripe webhooks](https://docs.stripe.com/webhooks)                                         | Stripe    | 2026-12-26 | Retries, repeats and order of payment events | `docs/architecture/billing-and-pricing.md`     |
| [Stripe: manage webhook endpoints](https://docs.stripe.com/events/manage-webhook-endpoints) | Stripe    | 2026-12-26 | Finding events that were never delivered     | `docs/architecture/billing-and-pricing.md`     |
| [Stripe: how subscriptions work](https://docs.stripe.com/billing/subscriptions/overview)    | Stripe    | 2026-12-26 | States of a subscription                     | `docs/architecture/billing-and-pricing.md`     |
| [Stripe Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries)      | Stripe    | 2026-12-26 | What happens after a failed payment          | `docs/architecture/billing-and-pricing.md`     |
| [Stripe entitlements](https://docs.stripe.com/billing/entitlements?dashboard-or-api=api)    | Stripe    | 2026-12-26 | Why our own catalogue decides access         | `docs/architecture/billing-and-pricing.md`     |
| [Stripe refunds](https://docs.stripe.com/refunds)                                           | Stripe    | 2026-12-26 | How refunds move and fail                    | `docs/runbooks/billing-support-and-refunds.md` |
| [Stripe: how disputes work](https://docs.stripe.com/disputes/how-disputes-work)             | Stripe    | 2026-12-26 | Deadlines of a dispute                       | `docs/runbooks/billing-support-and-refunds.md` |
| [Stripe: register for tax](https://docs.stripe.com/tax/registering)                         | Stripe    | 2026-12-26 | Who is responsible for tax registration      | `docs/architecture/billing-and-pricing.md`     |
| [Stripe Billing analytics](https://docs.stripe.com/billing/subscriptions/analytics)         | Stripe    | 2026-12-26 | Usual definitions of revenue metrics         | `docs/architecture/data-and-analytics.md`      |
| [What is net revenue retention](https://stripe.com/resources/more/net-revenue-retention)    | Stripe    | 2026-12-26 | Definition of net revenue retention          | `docs/architecture/data-and-analytics.md`      |

### Telemetry and build provenance

| Source                                                                                                                                 | Publisher                  | Accessed   | Used for                                        | Our document                                |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------- | ----------------------------------------------- | ------------------------------------------- |
| [OpenTelemetry GenAI semantic conventions](https://github.com/open-telemetry/semantic-conventions-genai)                               | OpenTelemetry              | 2026-12-26 | Names for model telemetry; still in development | `docs/standards/naming-conventions.md`      |
| [OpenTelemetry GenAI attribute registry](https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/)                      | OpenTelemetry              | 2026-12-26 | Attribute names that were replaced              | `docs/standards/naming-conventions.md`      |
| [SLSA specification 1.2](https://slsa.dev/spec/v1.2/)                                                                                  | OpenSSF / Linux Foundation | 2026-12-26 | What may be claimed about how a build was made  | `docs/architecture/release-architecture.md` |
| [CycloneDX specification overview](https://cyclonedx.org/specification/overview/)                                                      | OWASP / Ecma International | 2026-12-26 | Format of our component list                    | `docs/architecture/release-architecture.md` |
| [SPDX specifications](https://spdx.dev/use/specifications/)                                                                            | Linux Foundation           | 2026-12-26 | The other component list format                 | `docs/architecture/release-architecture.md` |
| [2025 Minimum Elements for an SBOM](https://www.cisa.gov/resources-tools/resources/2025-minimum-elements-software-bill-materials-sbom) | CISA                       | 2026-12-26 | What a component list should contain; a draft   | `docs/architecture/release-architecture.md` |

### Documentation, architecture and events

| Source                                                                                                     | Publisher               | Accessed   | Used for                                              | Our document                           |
| ---------------------------------------------------------------------------------------------------------- | ----------------------- | ---------- | ----------------------------------------------------- | -------------------------------------- |
| [arc42 template overview](https://arc42.org/overview)                                                      | arc42                   | 2026-12-26 | Checking the architecture documents for missing views | `docs/architecture/overview.md`        |
| [C4 model diagrams](https://c4model.com/diagrams)                                                          | Simon Brown             | 2026-12-26 | Which diagrams to draw                                | `docs/standards/documentation.md`      |
| [Architectural Decision Records](https://adr.github.io/)                                                   | ADR GitHub organization | 2026-12-26 | What a decision record is                             | `docs/standards/documentation.md`      |
| [MADR template](https://adr.github.io/madr/)                                                               | ADR GitHub organization | 2026-12-26 | States and sections of a decision record              | `docs/standards/documentation.md`      |
| [Diataxis compass](https://diataxis.fr/compass/)                                                           | Daniele Procida         | 2026-12-26 | Kinds of document                                     | `docs/standards/documentation.md`      |
| [Tracking plan best practices](https://www.twilio.com/docs/segment/protocols/tracking-plan/best-practices) | Twilio Segment          | 2026-12-26 | Rules for naming events                               | `docs/standards/naming-conventions.md` |
| [Product analytics best practices](https://posthog.com/docs/product-analytics/best-practices)              | PostHog                 | 2026-12-26 | Rules for naming events in the chosen tool            | `docs/standards/naming-conventions.md` |

### Delivery and decision rights

| Source                                                                                                                  | Publisher           | Accessed   | Used for                                 | Our document                                |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------- | ---------------------------------------- | ------------------------------------------- |
| [DORA software delivery performance metrics](https://dora.dev/guides/dora-metrics/)                                     | DORA / Google Cloud | 2026-12-26 | Definitions of delivery metrics          | `docs/architecture/release-architecture.md` |
| [DACI decision framework](https://www.atlassian.com/team-playbook/plays/daci)                                           | Atlassian           | 2026-12-26 | One approver for each decision           | `docs/company/decisions-and-approvals.md`   |
| [Directly Responsible Individuals](https://handbook.gitlab.com/handbook/people-group/directly-responsible-individuals/) | GitLab              | 2026-12-26 | One accountable person for each decision | `docs/company/decisions-and-approvals.md`   |
| [GitLab Handbook Usage](https://handbook.gitlab.com/handbook/about/handbook-usage/)                                     | GitLab              | 2026-12-26 | How a handbook is run                    | `docs/standards/documentation.md`           |

### Model providers' own lifecycle pages

| Source                                                                          | Publisher | Accessed   | Used for                                                    | Our document                       |
| ------------------------------------------------------------------------------- | --------- | ---------- | ----------------------------------------------------------- | ---------------------------------- |
| [OpenAI API deprecations](https://developers.openai.com/api/docs/deprecations)  | OpenAI    | 2026-12-26 | Notice a provider gives before a model ends                 | `docs/runbooks/model-lifecycle.md` |
| [Gemini deprecations](https://aistudio.google.com/docs/deprecations)            | Google    | 2026-12-26 | Notice a provider gives, and models answered by a successor | `docs/runbooks/model-lifecycle.md` |
| [Gemini models: version name patterns](https://aistudio.google.com/docs/models) | Google    | 2026-12-26 | What stable, preview and latest mean in a model name        | `docs/runbooks/model-lifecycle.md` |

## Not read, or read only in part

- Anthropic: the subprocessor and FAQ parts of the Trust Center, documents given only on request, and the
  end of the machine-readable list of platform pages. The long pages on errors, administration, spending
  and legal terms were read by sections.
- NIST: the framework, the secure development texts, the incident guide and both AI texts were read in
  part. OWASP: the lists of entries were read, not the full documents behind them.
- The SPDX specification, the C4 notation, the arc42 section pages and the CISA draft were opened at their
  overview only.
- One site on software metrics and Segment's own documentation refused the request. Twilio's copy of the
  latter was read instead.

## When to read again

Follow the refresh rule in [README.md](README.md). Sooner when: NIST closes its draft (comments end
2027-02-08), the Model Context Protocol publishes a revision after 2027-07-28, OWASP publishes a new
edition, or a provider changes the notice it gives before a model ends.
