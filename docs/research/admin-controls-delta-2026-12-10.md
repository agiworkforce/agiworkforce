# Admin controls delta: spend, roles, analytics, early access, model restrictions

Status: Current research snapshot
Owner: Product research
Last updated: 2026-12-10
Verified: 2026-12-10

Adds only what `docs/research/enterprise-plans-2026-11-29.md` lacks (its sections 3, 4, 8 and 14 already hold built-in and custom roles, per-role model on/off, effort caps, defaults, Models > Test, group and user limits, the Highest/Lowest rule and 12-month credits). Official pages read 2026-12-10, no sign-in; most show only a relative date, recorded as the page date. Status: **D** documented, **S** search-result text only, **U** unknown. Nothing was observed in a signed-in workspace.

## 1. Usage and spend controls

| Topic                | ChatGPT                                                                                                                                                                                              | Claude                                                                                                                          | Status      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Business and Team    | Business: monthly credit limits per seat type, per-user override, none by default; only owners buy credits [O2]                                                                                      | Team: org cap plus per-user caps "where available", not every Team org [C2]                                                     | D           |
| Pool exhausted       | Credit-based: no overage cap by default; cap 0 blocks new requests, in-flight ones can leave a small negative balance. Token-based: monthly USD budget, $0 blocks [O1]                               | Usage-based Enterprise self-serve: a shared balance at zero stops the whole org [C3]                                            | D           |
| Asking for more      | Members request; admins approve, deny, route to a custom HTTPS URL or switch off; temporary (to period end, user overrides only) or permanent; group managers with the spend toggle can approve [O1] | Roles with Billing = Manage review requests; the Spend Limits API reads and acts on them, Enterprise only, scoped keys [C2][C4] | D           |
| Reset                | Default monthly on the 1st, UTC, or aligned to billing cycle; editing a limit never resets counted usage [O1]                                                                                        | Monthly; seat limits reset on their own schedule [C2]                                                                           | D           |
| Carry-over           | Unused allowance not stated; auto-reload has a separate optional monthly cap [O1][O2]                                                                                                                | Unused allowance not stated; credits move from Team to Enterprise [C2]                                                          | allowance U |
| Platform spend       | Org and project monthly limits; 100% alert by default; hard enforcement optional (429); per-key monthly hard limit; enforcement not instant [O3]                                                     | Per-workspace monthly limit, never above the org's; per-user monthly limits only in the Claude Code workspace [C5]              | D           |
| Platform rate limits | Per project, per model; project rate-limit API (requests, tokens, optional daily, image, audio) [O3][O5]                                                                                             | Per workspace, per model; Rate Limits API; lower of org and workspace applies; 1,000 workspaces [C5][C6]                        | D           |

## 2. Custom roles, delegation, approvals

| Topic                  | ChatGPT Enterprise                                                                                                                                                                                                | Claude Enterprise                                                                                                                                                          | Status                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Who edits roles        | Owners only create, delete, assign; admins edit existing roles [O6]                                                                                                                                               | Owners, Primary Owners, roles with Identity & Access = Manage, which can edit roles including their own; changing a member's role also needs User Management = Manage [C7] | D                              |
| Delegation below owner | Group managers: four toggles (group analytics, spend controls, model access and defaults, edit assigned roles; only an owner grants the last). No member-management toggle, no group creation. 10,000 groups [O7] | Admin areas (Billing, Analytics, Privacy and others) can be given as View or Manage; no group-manager equivalent found [C7]                                                | D; U for Claude group managers |
| Approvals              | None for role changes; spend requests above                                                                                                                                                                       | None for role changes; connector tool approval per role [C7]                                                                                                               | D                              |
| Role count cap         | Not stated                                                                                                                                                                                                        | Not stated                                                                                                                                                                 | U                              |

## 3. Usage analytics and admin APIs

| API                                    | Dimensions and limits                                                                                                                                                      | Status   |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| OpenAI Usage and Costs                 | Group by project, user, API key, model; usage 1m, 1h, 1d buckets; costs daily, up to 180 buckets [O8]                                                                      | D        |
| ChatGPT workspace analytics            | Admin console and CSV; per-user rows with groups, seat type and a model-family message map; refreshed 1 to 24 hours, UTC; no API on the page read [O9]                     | D        |
| ChatGPT Compliance and Analytics APIs  | Compliance is raw records, Analytics aggregated (Codex page); fields and retention not read. The API reference returned 403 to our fetch [O9][O10]                         | fields U |
| Claude Usage and Cost Analytics (beta) | Group by up to five of model, workspace, API key, service tier, actor (user, service account, cloud identity); cost lag up to 24 hours; Admin API absent on Team [C8]      | D        |
| Claude Enterprise and Code Analytics   | Per-user daily activity from 2026-01-01, one-day lag, 60 requests per minute, key by Primary Owner; Code: sessions, commits, estimated cost by model per user per day [C9] | D        |

## 4. Early access and beta programs

| Topic                     | Finding                                                                                                                                                 | Status        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| OpenAI Enterprise         | Release notes show new models off by default, enabled by owner or admin per workspace or role; two-week admin previews are off or on with opt-out [O11] | D             |
| Customer selection (both) | No official page found describing how customers are chosen for previews                                                                                 | U             |
| OpenAI researcher program | Applications closed 2025-01-10; page dated 2024-12-20 [O12]                                                                                             | D, historical |
| Claude                    | Beta list names no sign-up, directs feedback to Support [C10]; per-beta Owner toggles, off by default, seen only in search text [S1]                    | D; toggles S  |

## 5. Per-user model restrictions and defaults

| Topic                   | Finding                                                                                                                                                                                          | Status              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Direct per-user setting | Neither leader has one. Access is by workspace, role or group; per-user effects come from role membership. Group managers may change model access and defaults for their group [O6][O7][O13][C7] | D                   |
| ChatGPT Business        | The models article does not mention Business; per-model restriction not documented [O13]                                                                                                         | U                   |
| Platform allowlist      | OpenAI help article describes project "Model usage" under Limits [O3]; no allowlist endpoint in the rate-limit API reference [O5]. Claude: none found [C5]                                       | D for UI, U for API |
| Overlap rule            | A role granting a model beats a role denying it (additive), so audit all of a member's roles [O13]                                                                                               | D                   |

## What AGI should adopt, improve, or do differently because it is model-agnostic

- **Adopt** a request-more flow: member asks, admin or delegated manager approves temporarily to period end or permanently, optional webhook, and hard-zero blocking.
- **Improve:** state whether unused allowance carries over; neither leader does.
- **Do differently:** one meter across providers (percent of plan or purchased credits). Per-route cost stays in routing config, never in a vendor-token limit.
- **Do differently:** restrict by model, provider, gateway, region and local inference. Offer a per-user override, which neither leader has, shown beside the role result.
- **Adopt** narrow group-manager toggles (analytics, spend, models); keep role creation owner-only and warn when a role can edit roles, as Claude's guidance does.
- **Improve:** require approval or an audit entry for role changes; neither leader documents one.
- **Provide** one usage API grouped by user, model, provider, project and day, UTC buckets, a refreshed-at timestamp and a query-bound cursor; publish the lag.
- **Do differently** on early access: a staff-set preview flag per account or plan, off by default, with expiry and audit entry; leaders publish no selection process.
- **Keep** alert and hard limit as separate settings, as OpenAI platform does.

## Could not verify

Relative-only OpenAI page dates; ChatGPT Analytics and Compliance API fields and retention (admin.openai.com/admin/api-reference gave 403; capture in a real browser); Business per-model restriction; Claude Team per-user cap eligibility; Claude group managers; allowance carry-over; selection of preview customers; an OpenAI project allowlist API. O11 was read to its first 100,000 of about 205,000 characters.

## Sources (read 2026-12-10; displayed date)

OpenAI, help.openai.com/en/articles/: O1 20001001, O2 20001155, O3 9186755, O6 11750701, O7 9083985, O9 10875114 and 11327494, O11 10128477 (release notes, newest entry 2026-12-04), O13 11165333 (all "hours ago" or "days ago"). developers.openai.com, undated: O5 api/reference/resources/organization/subresources/projects/subresources/rate_limits, O8 .../organization/subresources/usage. O10 learn.chatgpt.com/docs/enterprise/governance (undated). O12 openai.com/index/early-access-for-safety-testing (2024-12-20).

Anthropic, support.claude.com/en/articles/ ("Updated today"): C2 12005970, C3 9797531, C7 13930458, C10 14503520. platform.claude.com/docs/en/manage-claude/ (undated): C4 spend-limits-api, C5 workspaces, C6 rate-limits-api, C8 usage-cost-analytics-api (read in part), C9 analytics-api. Search text only: S1 support.claude.com/en/articles/17444462.
