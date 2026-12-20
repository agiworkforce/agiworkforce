# Suspended account experience at the leaders

Status: Current
Owner: Product
Last updated: 2026-12-11

Question: what a person sees on each client when OpenAI, Anthropic or Google suspends or bans their account. All sources read 2026-12-11. Statuses: documented, observed, inferred, unknown. Nothing was signed into.

## Anthropic

| Claim                                                                                                                                                                                           | Status                  | Src  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---- |
| A banned account can still sign in on the web and lands on a restricted screen with the appeal form, data export and account deletion. Appeal is a web form, signed in only; no email for bans. | documented              | [1]  |
| Claude Code prints that the account is on hold and links to the restricted page to view details or appeal.                                                                                      | documented              | [2]  |
| For some Pro accounts the restricted page redirects to new chat, so the appeal cannot be reached.                                                                                               | observed (snippet only) | [3]  |
| Session kept or dropped after the notice; mobile, desktop and VS Code behavior.                                                                                                                 | unknown                 | none |

## OpenAI

| Claim                                                                                                                                                                                                                                           | Status                          | Src    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------ |
| Warning, temporary suspension and closure are distinct; a notice gives reason and next steps. Appeal is the link in the notice email; else an intake form, a closure form, or Support (email only during a temporary suspension). No guarantee. | documented                      | [4]    |
| Signing in to a deleted or deactivated account is refused with one line saying there is no account. Whether this is the policy-ban experience is inferred.                                                                                      | documented text, inferred scope | [5]    |
| Age or identity lapses show a deactivation screen after sign-in with a verify action.                                                                                                                                                           | documented                      | [5]    |
| Sign-in during a temporary safety suspension.                                                                                                                                                                                                   | unknown                         | none   |
| Codex login shows the same deactivated line plus a request ID; support ticket, internal flag, weeks without reply.                                                                                                                              | observed, 2026-06-15            | [6]    |
| In-app appeal, mobile, desktop, VS Code and session behavior.                                                                                                                                                                                   | unknown (no page mentions them) | [4][5] |

## Google

| Claim                                                                                                                                         | Status                               | Src  |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---- |
| For Gemini or Antigravity breaches Google usually warns, then disables that one service; the rest of the account is unaffected. Data is kept. | documented, 2026-11-29               | [7]  |
| A wholly suspended account is redirected from the product to a suspension page; appeal by contact form or the account restrictions page.      | documented                           | [8]  |
| Gemini CLI, Antigravity and Code Assist return a 403 saying the service is disabled for a terms violation.                                    | observed, 2026-11-08                 | [9]  |
| Official appeal is one form, signed in; one use, about 2 to 3 days, no confirmation email; managed accounts use Cloud Support.                | documented (staff reply), 2026-11-09 | [9]  |
| A Gemini web restriction left Gmail working; a reply pointed to Help, Report a problem inside Gemini.                                         | observed, 2026-10-30                 | [10] |
| Gemini mobile wording, session behavior, VS Code.                                                                                             | unknown                              | none |

## Reading across

Only Anthropic documents that a banned person can still sign in and see a restricted screen holding appeal, export and delete. OpenAI refuses sign-in for deactivation (inferred for bans) and appeals through email or a web form. Google splits service-only disables from whole-account suspension. No leader documents a mobile suspended screen, an in-app appeal, or what happens to the session. CLIs print one line plus link (Claude Code) or a raw error (Codex, Gemini CLI).

Gaps ranked by user impact: (1) appeal reachable from the client; (2) a stated reason class; (3) export and delete while suspended; (4) no retry loops on a dead token.

## What this implies for AGI Workforce

Mobile: keep the account signed in and show the full-screen notice with an appeal route, as the web app does. Evidence is thin: this follows Anthropic's web-only documentation, since no leader documents mobile. Staying signed in is what lets the person appeal, export and delete; a sign-out would strand them on a sign-in screen with a bare error, which is OpenAI's documented line and its forum complaints (no reason, no route). The notice states access is paused, offers Appeal (opens the web form in the system browser), Export, Delete account and Sign out, and shows no chat, files or inference. Sign out only when the account is deleted or its token revoked.

CLI (inferred): exit nonzero with one line naming the state, the appeal URL and the sign-out command; make no model calls and no retries; keep stored credentials so reinstatement needs no new login.

IDE extension (inferred): replace the chat panel with the same notice, an Appeal action and Sign out; stop background requests.

Test that our appeal form works with a restricted session, since the Claude redirect report shows that risk.

## Sources (all read 2026-12-11)

1. https://support.claude.com/en/articles/8241253-safeguards-warnings-and-appeals (page dated 2026-10-30)
2. https://code.claude.com/docs/en/errors.md (table row only; the section body was truncated)
3. https://claudeissues.com/issue/72668-bug-appeal-page-is-inaccessible-for-suspended-pro-accounts-restricted-redirects (search result only; host did not resolve)
4. https://help.openai.com/en/articles/10562178 (no absolute date shown)
5. https://help.openai.com/en/articles/8958977-troubleshooting-deleted-or-deactivated-account-errors (no absolute date shown)
6. https://community.openai.com/t/codex-access-deactivated/1383745
7. https://blog.google/innovation-and-ai/technology/safety-security/google-account-suspensions-recovery-update/
8. https://support.google.com/accounts/answer/40039
9. https://discuss.ai.google.dev/t/appeal-gemini-api-access-disabled-error-403-tos-violation/199070
10. https://discuss.ai.google.dev/t/request-manual-review-gemini-web-access-restricted/196879
