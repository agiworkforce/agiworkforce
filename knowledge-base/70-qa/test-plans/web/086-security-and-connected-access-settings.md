---
id: "PLAN-web-086"
type: "test-plan"
title: "Web · 86. Security and connected-access settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "86"
---
# Web · 86. Security and connected-access settings

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S86.01 Authentication methods.

- **Expected:** The user can see every way they can sign in (password, passkeys, social/SSO identities) and add or remove methods.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/SecuritySection.tsx:126 (quoted code not found in the file now); apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:216 (quoted code not found in the file now); apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:584; apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:283 (quoted code not found in the file now); apps/web/lib/identity/client.ts:309 (quoted code not found in the file now); apps/web/app/api/settings/identities/route.ts:42
- **Earlier check in the running app:** UI_ONLY: E013 [UI_ONLY; visible UI]: Passkey, TOTP, password, session-timeout and security-activity UI is present. No credentials, authentication factors or sessions were changed. Trusted-device lists are explicitly unavailable.
- **Where to find it:** Settings > Account > Security, then the sign-in methods list (Email address, Password, Passkeys, Single sign-on, linked accounts) (labels found in the code)
- **Needs:** a signed-in account (removing a method may need re-confirmation)

## S86.02 Password management.

- **Expected:** The user can change their password (with the current password or a recent re-authentication) and reset a forgotten one.
- **Code:** done. Evidence moved: apps/web/app/api/settings/password/route.ts:56; apps/web/app/api/settings/password/route.ts:66 (quoted code not found in the file now)
- **Needs:** external-service
- **Earlier check in the running app:** UI_ONLY: E013 [UI_ONLY; visible UI]: Passkey, TOTP, password, session-timeout and security-activity UI is present. No credentials, authentication factors or sessions were changed. Trusted-device lists are explicitly unavailable.
- **Where to find it:** Settings > Account > Security > Change Password (current password, new password, confirm); reset a forgotten one from the sign-in page with Forgot password? (some labels not found in the code; trust the screen)
- **Needs:** a password account and access to its email for the reset step

## S86.03 Passkeys.

- **Expected:** The user can add, see, rename and remove passkeys for their account.
- **Code:** done. Evidence moved: apps/web/features/settings/components/Settings/PasskeysPanel.tsx:46 (quoted code not found in the file now); apps/web/features/settings/components/Settings/PasskeysPanel.tsx:475; apps/web/lib/identity/client.ts:178 (quoted code not found in the file now)
- **Earlier check in the running app:** UI_ONLY: E013 [UI_ONLY; visible UI]: Passkey, TOTP, password, session-timeout and security-activity UI is present. No credentials, authentication factors or sessions were changed. Trusted-device lists are explicitly unavailable.
- **Where to find it:** Settings > Account > Security > Passkeys section: Add a passkey, then Rename and Remove passkey on each row (labels found in the code)
- **Needs:** a browser with passkey support and a device that can create one

## S86.04 Multifactor authentication.

- **Expected:** The user can turn on a second factor that is then required when signing in, and turn it off.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/verify/route.ts:26 (quoted code not found in the file now); apps/web/lib/mfa-policy-gate.ts:79
- **Earlier check in the running app:** UI_ONLY: E013 [UI_ONLY; visible UI]: Passkey, TOTP, password, session-timeout and security-activity UI is present. No credentials, authentication factors or sessions were changed. Trusted-device lists are explicitly unavailable.
- **Where to find it:** Settings > Account > Security > Enable two-factor; turn it off with Turn off two-factor (labels found in the code)
- **Needs:** an authenticator app on a phone

## S86.05 Recovery codes.

- **Expected:** The user can view, download and regenerate recovery codes that let them back into the account if the second factor is lost.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/backup-codes/route.ts:42 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Security > Save your backup codes (view), Download codes (download), Replace backup codes (regenerate) (labels found in the code)
- **Needs:** two-factor turned on

## S86.06 Active sessions.

- **Expected:** The user can see their signed-in sessions (device, place, last active) and end any of them.
- **Code:** done. Evidence moved: apps/web/features/settings/components/WebSettingsModal.tsx:186 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:321; apps/web/features/settings/sections/AccountSection.tsx:342
- **Earlier check in the running app:** PASS: E014 [PASS; read-only interaction]: Account view displays provider sessions and account actions. No sign-out, revocation, key creation or deletion performed.
- **Where to find it:** Settings > Account > Active sessions (columns Device, Location, Created, Last active) (labels found in the code)
- **Needs:** a second browser or device signed in to the same account

## S86.07 Trusted devices.

- **Expected:** The user can see the devices trusted on the account (e.g. that skip extra checks or are linked) and remove trust.
- **Code:** done. Evidence moved: apps/web/features/settings/components/LinkedDevicesPanel.tsx:170; apps/web/features/settings/components/LinkedDevicesPanel.tsx:196; apps/web/features/settings/sections/AccountSection.tsx:335; apps/web/features/settings/sections/SecuritySection.tsx:180 (quoted code not found in the file now)
- **Earlier check in the running app:** BLOCKED: E013 [BLOCKED; not available in current account contract]: Passkey, TOTP, password, session-timeout and security-activity UI is present. No credentials, authentication factors or sessions were changed. Trusted-device lists are explicitly unavailable.
- **Where to find it:** Settings > Account > Linked devices (remove link with Unlink device); Settings > Account > Security > Device sign-in (toggle) (labels found in the code)
- **Needs:** a linked device (CLI, VS Code, Chrome extension or desktop app)

## S86.08 Remote paired devices.

- **Expected:** The user can see devices paired for remote use (phone to desktop, browser to desktop) and unpair them.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/AccountSection.tsx:629; apps/web/features/settings/components/LinkedDevicesPanel.tsx:385 (quoted code not found in the file now); apps/web/features/settings/components/LinkedDevicesPanel.tsx:175
- **Earlier check in the running app:** UI_ONLY: E014 [UI_ONLY; visible UI]: Account view displays provider sessions and account actions. No sign-out, revocation, key creation or deletion performed.
- **Where to find it:** Settings > Account > Linked devices (rows for Desktop app, VS Code extension, Chrome extension, Mobile app, Remote Control); Unlink device (some labels not found in the code; trust the screen)
- **Needs:** a phone or desktop app paired to the account

## S86.09 Sign out current device.

- **Expected:** The user can sign out of the current device or app.
- **Code:** done. Evidence moved: apps/web/features/settings/components/WebSettingsModal.tsx:186 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:342
- **Where to find it:** Settings > Account > Active sessions > the row marked as the current session > Log out current session (labels found in the code)

## S86.10 Sign out all devices.

- **Expected:** One action signs the account out everywhere: every browser, app and device credential.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/AccountSection.tsx:380 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:270 (quoted code not found in the file now); apps/web/app/api/settings/sessions/route.ts:209
- **Earlier check in the running app:** UI_ONLY: E014 [UI_ONLY; visible UI]: Account view displays provider sessions and account actions. No sign-out, revocation, key creation or deletion performed.
- **Where to find it:** Settings > Account > Security > Log out of all devices > Log out (labels found in the code)
- **Needs:** a second browser signed in to the same account

## S86.11 Security notifications.

- **Expected:** The user is told about security-relevant events (new sign-in, password or 2FA change, new device) and can control how.
- **Code:** done. Evidence present: apps/web/lib/server/session-sightings.ts:42; apps/web/lib/services/account-activity-notifications.ts:48; apps/web/features/settings/sections/NotificationsSection.tsx:67; apps/web/lib/services/notification-email-service.ts:141
- **Where to find it:** Settings > Notifications > Security alerts (labels found in the code)
- **Needs:** an email inbox for the test account

## S86.12 Connected accounts.

- **Expected:** The user can see third-party accounts connected to AGI (connectors) and disconnect them.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:1264; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:998
- **Where to find it:** Settings > Plugins > Connectors, open a connected connector, then Disconnect (labels found in the code)
- **Needs:** a connected connector (for example GitHub)

## S86.13 Granted connector scopes.

- **Expected:** For each connected account the user can see which permissions (scopes) were actually granted.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:1236
- **Where to find it:** Settings > Plugins > Connectors > open a connected connector > Permissions granted (labels found in the code)
- **Needs:** a connected connector

## S86.14 API keys.

- **Expected:** The user can create, see (masked) and revoke their API keys.
- **Code:** done. Evidence moved: apps/web/features/settings/components/WebSettingsModal.tsx:186 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:458; apps/web/features/settings/components/Settings/ApiKeys.tsx:550; apps/web/app/api/settings/api-keys/[keyId]/route.ts:69
- **Earlier check in the running app:** UI_ONLY: E014 [UI_ONLY; visible UI]: Account view displays provider sessions and account actions. No sign-out, revocation, key creation or deletion performed.
- **Where to find it:** Settings > Account > API keys > API Keys panel (Generate New API Key; Delete Key) (labels found in the code)

## S86.23 Saved approvals.

- **Expected:** The user can review the approvals they chose to remember (always-allow/deny) and remove any of them.
- **Code:** done. Evidence present: apps/web/features/connectors/components/ToolPermissionsPanel.tsx:81; apps/web/features/connectors/stores/tool-permissions-store.ts:85; apps/web/app/api/connectors/permissions/route.ts:189
- **Where to find it:** Settings > Plugins > Connectors > open a connector > Tool Permissions (Always run without asking, Needs approval each time, Never run this tool; Reset all to default) (labels found in the code)
- **Needs:** a connected connector with tools

## S86.24 Default permission mode.

- **Expected:** The user can set the default approval posture for agent actions (ask every time, auto-approve safe, autonomous) and it is enforced.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:125; apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:76; apps/web/app/api/llm/v1/chat/completions/lib/tool-approval-policy.ts:108
- **Where to find it:** Settings > Capabilities > Default approval for tool actions (labels found in the code)
- **Needs:** a signed-in account (Run actions without asking is blocked when the workspace does not allow it)

## S86.26 Advanced/hardened account-security mode.

- **Expected:** The user can turn on a hardened mode that tightens account and agent security beyond defaults.
- **Code:** done. Evidence present: apps/web/lib/support/tickets/recovery.ts:51; apps/web/lib/support/tickets/recovery.ts:122; apps/web/content/support/account-security.md:67; apps/web/lib/server/account-security/undo.ts:28
- **Where to find it:** Settings > Account > Security > Advanced Account Security > Turn on Advanced Account Security (labels found in the code)
- **Needs:** a passkey or security key, and access to the account email
