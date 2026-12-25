---
id: "PLAN-desktop-086"
type: "test-plan"
title: "Desktop · 86. Security and connected-access settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "86"
---
# Desktop · 86. Security and connected-access settings

21 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S86.01 Authentication methods.

- **Expected:** The user can see every way they can sign in (password, passkeys, social/SSO identities) and add or remove methods.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/SecuritySection.tsx:126 (quoted code not found in the file now); apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:216 (quoted code not found in the file now); apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:584; apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:283 (quoted code not found in the file now); apps/web/lib/identity/client.ts:309 (quoted code not found in the file now); apps/web/app/api/settings/identities/route.ts:42
- **Where to find it:** Settings > Account > Security > Sign-in methods (labels found in the code)
- **Needs:** none (linked social accounts need the outside account, e.g. Google)

## S86.02 Password management.

- **Expected:** The user can change their password (with the current password or a recent re-authentication) and reset a forgotten one.
- **Code:** done. Evidence moved: apps/web/app/api/settings/password/route.ts:56; apps/web/app/api/settings/password/route.ts:66 (quoted code not found in the file now)
- **Needs:** external-service
- **Where to find it:** Settings > Account > Security > Sign-in methods > Password (Change or Add) (some labels not found in the code; trust the screen)
- **Needs:** an outside email account to receive the reset link

## S86.03 Passkeys.

- **Expected:** The user can add, see, rename and remove passkeys for their account.
- **Code:** done. Evidence moved: apps/web/features/settings/components/Settings/PasskeysPanel.tsx:46 (quoted code not found in the file now); apps/web/features/settings/components/Settings/PasskeysPanel.tsx:475; apps/web/lib/identity/client.ts:178 (quoted code not found in the file now)
- **Needs:** electron-build
- **Where to find it:** Settings > Account > Security > Passkeys (labels found in the code)
- **Needs:** a Desktop app build (per plan); a device that can make a passkey

## S86.04 Multifactor authentication.

- **Expected:** The user can turn on a second factor that is then required when signing in, and turn it off.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/verify/route.ts:26 (quoted code not found in the file now); apps/web/lib/mfa-policy-gate.ts:79
- **Where to find it:** Settings > Account > Security > Authenticator app (labels found in the code)
- **Needs:** an authenticator app on a phone

## S86.05 Recovery codes.

- **Expected:** The user can view, download and regenerate recovery codes that let them back into the account if the second factor is lost.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/backup-codes/route.ts:42 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Security > Authenticator app > Replace backup codes or Generate new backup codes (labels found in the code)
- **Needs:** an authenticator app with two-factor already on

## S86.06 Active sessions.

- **Expected:** The user can see their signed-in sessions (device, place, last active) and end any of them.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AccountSection.tsx:321; apps/web/features/settings/sections/AccountSection.tsx:342
- **Where to find it:** Settings > Account > Security > Active sessions (opens Settings > Account session list) (labels found in the code)
- **Needs:** a second signed-in device or browser to end a session

## S86.07 Trusted devices.

- **Expected:** The user can see the devices trusted on the account (e.g. that skip extra checks or are linked) and remove trust.
- **Code:** done. Evidence moved: apps/web/features/settings/components/LinkedDevicesPanel.tsx:170; apps/web/features/settings/components/LinkedDevicesPanel.tsx:196; apps/web/features/settings/sections/AccountSection.tsx:335; apps/web/features/settings/sections/SecuritySection.tsx:180 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Linked devices (labels found in the code)
- **Needs:** a linked device such as the desktop app or the Chrome extension

## S86.08 Remote paired devices.

- **Expected:** The user can see devices paired for remote use (phone to desktop, browser to desktop) and unpair them.
- **Code:** done. Evidence moved: apps/web/features/desktop-host/components/BrowserPairingSection.tsx:92; apps/desktop/electron/runtime/dispatcher.ts:3131; apps/web/features/desktop-host/components/RemoteControlSection.tsx:50 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2659
- **Where to find it:** Settings > Capabilities > Remote Control (Pair a phone) and Settings > Capabilities > Chrome (Unpair) (labels found in the code)
- **Needs:** the Desktop app; a paid plan for Remote Control; the Chrome extension for browser pairing

## S86.09 Sign out current device.

- **Expected:** The user can sign out of the current device or app.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AccountSection.tsx:321; apps/web/features/settings/sections/AccountSection.tsx:342
- **Where to find it:** Settings > Account > Active sessions row marked current > Log out (labels found in the code)

## S86.10 Sign out all devices.

- **Expected:** One action signs the account out everywhere: every browser, app and device credential.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/AccountSection.tsx:380 (quoted code not found in the file now); apps/web/features/settings/sections/AccountSection.tsx:270 (quoted code not found in the file now); apps/web/app/api/settings/sessions/route.ts:209
- **Where to find it:** Settings > Account > Security > Log out of all devices (labels found in the code)
- **Needs:** a second signed-in device or browser to confirm it ends

## S86.11 Security notifications.

- **Expected:** The user is told about security-relevant events (new sign-in, password or 2FA change, new device) and can control how.
- **Code:** done. Evidence present: apps/web/lib/server/session-sightings.ts:42; apps/web/lib/services/account-activity-notifications.ts:48; apps/web/features/settings/sections/NotificationsSection.tsx:67; apps/web/lib/services/notification-email-service.ts:141
- **Where to find it:** Settings > Notifications > Security alerts (labels found in the code)
- **Needs:** an email address on the account

## S86.12 Connected accounts.

- **Expected:** The user can see third-party accounts connected to AGI (connectors) and disconnect them.
- **Code:** done. Evidence present: apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:1264; apps/web/features/connectors/hooks/useConnectorsSettingsAdapter.tsx:998
- **Where to find it:** Settings > Plugins > Connectors (labels found in the code)
- **Needs:** a connector already connected (e.g. GitHub or Slack)

## S86.13 Granted connector scopes.

- **Expected:** For each connected account the user can see which permissions (scopes) were actually granted.
- **Code:** done. Evidence present: apps/web/app/api/connectors/route.ts:285; apps/desktop/src/features/settings/DesktopCloudSettingsModal.tsx:891
- **Where to find it:** Settings > Plugins > Connectors > (a connected account) > Permissions granted (labels found in the code)
- **Needs:** a connected account

## S86.14 API keys.

- **Expected:** The user can create, see (masked) and revoke their API keys.
- **Code:** done. Evidence present: apps/web/features/settings/sections/AccountSection.tsx:458; apps/web/features/settings/components/Settings/ApiKeys.tsx:550; apps/web/app/api/settings/api-keys/[keyId]/route.ts:69
- **Where to find it:** Settings > Account > API keys (labels found in the code)
- **Needs:** none (a plan that allows API keys may be required)

## S86.16 Local folders.

- **Expected:** The user can choose which local folders AGI may read or write, see the list, and remove access.
- **Code:** done. Evidence present: apps/web/features/settings/sections/CapabilitiesSection.tsx:213; apps/web/features/desktop-host/components/LocalAccessSection.tsx:379; apps/desktop/electron/runtime/dispatcher.ts:2316
- **Where to find it:** Settings > Capabilities > Local access > Folders (labels found in the code)
- **Needs:** the Desktop app; at least one folder added

## S86.18 Computer applications.

- **Expected:** The user can choose which desktop applications AGI may control and revoke that.
- **Code:** done. Evidence present: apps/desktop/electron/runtime/applicationControl.ts:148; apps/desktop/electron/runtime/applicationControl.ts:115; apps/desktop/electron/runtime/computerUseSteps.ts:125; apps/desktop/electron/runtime/computerUseService.ts:434; apps/desktop/electron/native/macos/agi-input.swift:250; apps/desktop/electron/runtime/permissionManager.ts:290; apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx:148
- **Where to find it:** Settings > Computer use > Allowed apps (labels found in the code)
- **Needs:** the Desktop app (Electron); macOS accessibility permission for control

## S86.19 Clipboard access.

- **Expected:** The user controls whether AGI may read the clipboard, and can review or withdraw that permission.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/DesktopSettingsSection.tsx:449; apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx:148; apps/desktop/electron/runtime/dispatcher.ts:2324; apps/desktop/electron/runtime/computerUseSteps.ts:67
- **Where to find it:** Settings > Capabilities > Local access > Permissions > Read the clipboard (labels found in the code)
- **Needs:** the Desktop app

## S86.22 Screen-sharing preferences.

- **Expected:** The user can set preferences for screen capture/sharing (whether and how AGI may see the screen).
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/DesktopSettingsSection.tsx:102; apps/desktop/electron/screenshot.ts:41
- **Where to find it:** Settings > General > Screenshot to chat shortcut (labels found in the code)
- **Needs:** the Desktop app; macOS screen recording permission

## S86.23 Saved approvals.

- **Expected:** The user can review the approvals they chose to remember (always-allow/deny) and remove any of them.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/DesktopSettingsSection.tsx:449; apps/web/features/desktop-host/components/DesktopPermissionsSection.tsx:148; apps/desktop/electron/runtime/dispatcher.ts:2324
- **Where to find it:** Settings > General > Permissions (labels found in the code)
- **Needs:** the Desktop app; a saved approval (answer Always allow once first)

## S86.24 Default permission mode.

- **Expected:** The user can set the default approval posture for agent actions (ask every time, auto-approve safe, autonomous) and it is enforced.
- **Code:** done. Evidence present: apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:125; apps/web/features/settings/components/ToolApprovalDefaultsPanel.tsx:76; apps/web/app/api/llm/v1/chat/completions/lib/tool-approval-policy.ts:108
- **Where to find it:** Settings > Capabilities > Tool approvals (labels found in the code)
- **Needs:** none; Run actions without asking needs a workspace that allows it

## S86.26 Advanced/hardened account-security mode.

- **Expected:** The user can turn on a hardened mode that tightens account and agent security beyond defaults.
- **Code:** done. Evidence present: apps/web/lib/support/tickets/recovery.ts:51; apps/web/lib/support/tickets/recovery.ts:122; apps/web/content/support/account-security.md:67; apps/web/lib/server/account-security/undo.ts:28
- **Where to find it:** Settings > Account > Security > Advanced Account Security > Turn on Advanced Account Security (labels found in the code)
- **Needs:** a passkey or security key; an email address
