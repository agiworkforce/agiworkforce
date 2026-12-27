# SECURITY.md

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

## Reporting a vulnerability

Use either private channel. Do not open a public issue, pull request, or
discussion for a security report.

- **GitHub:** the **Report a vulnerability** flow under this repository's
  Security tab. It exists only while the repository is public.
- **Email:** the contact address in
  [security.txt](https://agiworkforce.com/.well-known/security.txt), with
  "security" in the subject line.

Include what you did, what happened, what you expected, and the affected surface
and version. A proof of concept helps; a working exploit chain is not required
and should be minimized. If a report includes a live credential, say so at the
top so it can be rotated first.

We do not promise a fixed time to acknowledge or fix a report. Reports are
reviewed on a best-effort basis during working hours. Please give us a
reasonable window to ship a fix before disclosing. There is no paid bounty; we
credit you by name if you want it.

The published policy, with scope and safe harbour, is
<https://agiworkforce.com/security#report>. Where this file and that page differ,
the page applies. How we handle a report after it arrives is
`docs/security/vulnerability-management.md`.

## Scope

The six shipping surfaces (`apps/web`, `apps/desktop`, `apps/mobile`,
`apps/cli`, `apps/extension`, `apps/extension-vscode`), the shared packages and
crates they depend on, `services/signaling-server`, `services/upload-scanner`,
and the release and deployment tooling under `scripts/` and `.github/workflows/`.

Out of scope: findings that require a compromised developer machine, results
from automated scanners without a demonstrated impact, and third-party provider
infrastructure we do not operate.

## Security model

`docs/security/security.md` is the security policy. It holds the agent
authority and connector matrix, the OAuth scope ceilings, the encryption key
rotation procedure, the desktop updater key custody procedure, the data
retention and erasure rules, and the known gaps in each. Local, BYOK and Managed
Cloud are separate trust boundaries (`docs/architecture/trust-boundaries.md`).

- `docs/security/threat-model.md`: what we protect, from whom, and with which
  control in each component. `apps/extension/docs/threat-model.md` holds the
  browser extension's.
- `docs/security/secrets-and-encryption.md`: where secrets live and what is
  encrypted.
- `docs/runbooks/incident-response.md`: the operational response.
