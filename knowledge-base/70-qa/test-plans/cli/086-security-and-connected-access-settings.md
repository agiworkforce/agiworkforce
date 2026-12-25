---
id: "PLAN-cli-086"
type: "test-plan"
title: "CLI · 86. Security and connected-access settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "86"
---
# CLI · 86. Security and connected-access settings

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S86.09 Sign out current device.

- **Expected:** The user can sign out of the current device or app.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:3943 (quoted code not found in the file now); apps/cli/src/lib.rs:3943 (quoted code not found in the file now)
- **Where to find it:** agi logout (in Terminal), or /logout inside an agi session (labels found in the code)
- **Needs:** a signed-in AGI account in the CLI

## S86.14 API keys.

- **Expected:** The user can create, see (masked) and revoke their API keys.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:7687; apps/cli/src/cloud/api_keys.rs:35; apps/cli/src/cloud/api_keys.rs:73
- **Where to find it:** agi keys (list), agi keys revoke <key id or name> (revoke), agi keys create (opens account settings in the browser) (labels found in the code)
- **Needs:** a signed-in AGI account; a key to revoke (create one in account settings first)

## S86.16 Local folders.

- **Expected:** The user can choose which local folders AGI may read or write, see the list, and remove access.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5891
- **Where to find it:** /trust status, /trust grant and /trust revoke inside an agi session, run from the folder in question (labels found in the code)
- **Needs:** a folder you can cd into; the test is per folder

## S86.23 Saved approvals.

- **Expected:** The user can review the approvals they chose to remember (always-allow/deny) and remove any of them.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1890; apps/cli/src/lib.rs:5406
- **Where to find it:** agi approvals list (in Terminal), agi approvals remove <allow|ask|deny|session> <rule>, or /permissions inside an agi session (labels found in the code)

## S86.24 Default permission mode.

- **Expected:** The user can set the default approval posture for agent actions (ask every time, auto-approve safe, autonomous) and it is enforced.
- **Code:** done. Evidence present: apps/cli/src/onboarding.rs:971; apps/cli/src/agent/mod.rs:2408
- **Where to find it:** The Default permission mode prompt on first run of agi (after the trust prompt), or Shift+Tab during an agi chat session to cycle modes (labels found in the code)
- **Needs:** a test folder; the first-run prompt appears only when no saved mode exists

## S86.26 Advanced/hardened account-security mode.

- **Expected:** The user can turn on a hardened mode that tightens account and agent security beyond defaults.
- **Code:** done. Evidence present: apps/web/lib/api-auth.ts:349; apps/web/lib/api-auth.ts:394; apps/web/lib/server/account-security/gate.ts:220; apps/web/lib/server/account-security/service.ts:401; apps/web/lib/server/account-security/service.ts:404
- **Where to find it:** Settings > Security > Advanced Account Security (web app, not the CLI) (labels found in the code)
- **Needs:** a web account with access to its email and at least two passkeys or security keys
