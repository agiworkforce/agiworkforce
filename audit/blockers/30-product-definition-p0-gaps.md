# The product definition's P0 gaps

Lifted on 2026-09-27 from the "P0 Gap List" of `docs/product/definition.md`, the highest-risk gaps before v1 can be called competitive. That section is gone, so this file is the only home of the list. Each bullet was read again against the code, the records and the QA ledger on 2026-12-29: nine hold the Free launch back, four do not. The public Desktop is the Electron shell showing the hosted web app (AGENTS.md section 5). Delete a bullet when its gap is closed and its ledger cells are `done`, and delete this file when no bullet is left. Numbers after "QA ledger" are rows of `docs/work/QA_LEDGER.md`.

## Open for the Free launch

- **AGI Code in Desktop.** The window opened in a packaged test app (QA ledger 784, 785), but the release leaves it out (`docs/architecture/agi-code.md`). The hosted Code tab was seen with stand-in models only (62, 63). See also blocker 38.
- **One chat flow with files.** Normal chat plus selected and reference files must work without a separate chat experience. Seen for Free on the web (75, 77); no Free record on Desktop, Mobile or Chrome (CAP-041).
- **Local to own-key fork.** Context selection, secret scan, payload preview, provider label, consent and a preserved Local original, on every surface where the fork appears. The CLI has it in code with tests, without a notice on redaction, cost and retention, and it was never seen working. The web dialog refuses at the last step. VS Code starts a new thread instead.
- **Model selection from metadata.** The guard against hardcoded models passes. `AUTO-ROUTER-MIGRATION-01` is still open.
- **Memory.** View and manage, search over earlier chats, memory made from history, and import from other AI products. Partly seen (46, 49), no Free record, and no import in VS Code or Chrome (CAP-076).
- **Connectors, apps and plugins.** Ten of thirteen were seen (406, 717 to 727), none on a Free account. `CONNECTOR-SELF-REGISTERING-UNPROVEN-01` and `CONNECTOR-GOOGLE-OAUTH-APP-UNVERIFIED-01` are open, and the production token key is not set.
- **Domain convergence.** Web, Mobile, Desktop and Chrome chats must agree inside the account, and Desktop Code, CLI and VS Code inside the developer domain, with an explicit handoff between the two. Partly seen (123, 160, 755, 756). It needs migration 0512; `CLI-HANDOFF-TRUST-UNKNOWN-01` is open.
- **Managed Free controls keep pace.** Metering, abuse, retention, deletion and provider-term controls must keep pace with Free use. The purge of deleted items is off unless switched on, and `BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01` belongs to this bullet (CAP-079). `AGI_MANAGED_COMPUTE_PRIVATE_BETA` stays only as an incident switch.
- **UI verification on all six surfaces.** Launch-critical flows were seen on local builds only. It needs the released build.

## Not needed for the Free launch

- **Desktop settings.** The sections follow `docs/product/requirements.md` section 6.5 in part; D-2026-12-09-14 settled the rest.
- **Artifacts.** Create, preview, versions and export work. Publishing and sharing are later work (CAP-052). `WEB-ARTIFACT-PUBLICATION-OWNERSHIP-01` and `EXT-ARTIFACT-SANDBOX-PARENT-01` keep their own rows.
- **Global search.** `audit/partial/034-*` holds it; the phone searches loaded chats only (`MOBILE-SEARCH-ONLY-LOADED-CHATS-01`).
- **Visual design workspace.** Not specified in code (`audit/missing/032-*`, CAP-051). No parity is claimed.
