---
id: "PLAN-mobile-086"
type: "test-plan"
title: "Mobile · 86. Security and connected-access settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "86"
---
# Mobile · 86. Security and connected-access settings

14 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S86.01 Authentication methods.

- **Expected:** The user can see every way they can sign in (password, passkeys, social/SSO identities) and add or remove methods.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/account-security/index.tsx:602; apps/mobile/src/features/settings/account-security/index.tsx:615
- **Where to find it:** Profile > Security and login > Manage (AGI Cloud section; also Settings > Security and login) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account, cloud mode

## S86.02 Password management.

- **Expected:** The user can change their password (with the current password or a recent re-authentication) and reset a forgotten one.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/account-security/index.tsx:409
- **Needs:** external-service
- **Where to find it:** Profile > Security and login > Change password (labels found in the code)
- **Needs:** an AGI Cloud account that has a password and its current password; an outside sign-in service for reset

## S86.04 Multifactor authentication.

- **Expected:** The user can turn on a second factor that is then required when signing in, and turn it off.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/account-security/TwoFactorSection.tsx:136; apps/mobile/src/features/settings/account-security/TwoFactorSection.tsx:200
- **Where to find it:** Profile > Security and login > Two-factor sign-in (labels found in the code)
- **Needs:** an AGI Cloud account and an authenticator app on a phone

## S86.05 Recovery codes.

- **Expected:** The user can view, download and regenerate recovery codes that let them back into the account if the second factor is lost.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/account-security/TwoFactorSection.tsx:180
- **Where to find it:** Profile > Security and login > Two-factor sign-in > Backup codes (labels found in the code)
- **Needs:** an AGI Cloud account with two-factor on

## S86.06 Active sessions.

- **Expected:** The user can see their signed-in sessions (device, place, last active) and end any of them.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/account-security/index.tsx:740; apps/mobile/src/features/settings/account-security/service.ts:150 (quoted code not found in the file now)
- **Where to find it:** Profile > Security and login > Sessions (labels found in the code)
- **Needs:** an AGI Cloud account with at least one other signed-in session

## S86.08 Remote paired devices.

- **Expected:** The user can see devices paired for remote use (phone to desktop, browser to desktop) and unpair them.
- **Code:** done. Evidence present: apps/mobile/app/(app)/companion/index.tsx:162; apps/mobile/src/features/companion/components/DesktopInfoCard.tsx:91; apps/mobile/services/manualPairing.ts:165
- **Where to find it:** Settings > AGI Code > Remote control (labels found in the code)
- **Needs:** a desktop app already paired by QR code

## S86.09 Sign out current device.

- **Expected:** The user can sign out of the current device or app.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/profile/index.tsx:118 (quoted code not found in the file now); apps/mobile/app/(app)/profile/index.tsx:53
- **Where to find it:** Profile > Log Out (AGI Cloud section) (labels found in the code)
- **Needs:** a signed-in AGI Cloud account, cloud mode

## S86.10 Sign out all devices.

- **Expected:** One action signs the account out everywhere: every browser, app and device credential.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/account-security/index.tsx:754; apps/mobile/src/features/settings/account-security/index.tsx:344; apps/mobile/src/features/settings/account-security/service.ts:152 (quoted code not found in the file now)
- **Where to find it:** Profile > Security and login > Sessions > Log out of all devices (labels found in the code)
- **Needs:** an AGI Cloud account and a second signed-in device or browser to check

## S86.12 Connected accounts.

- **Expected:** The user can see third-party accounts connected to AGI (connectors) and disconnect them.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:684; apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:671
- **Where to find it:** Settings > Customize > Connectors > tap a connected connector > Disconnect (labels found in the code)
- **Needs:** a connected third-party connector

## S86.20 Microphone access.

- **Expected:** The user can see and change whether AGI may use the microphone.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/permissions/registry.ts:165; apps/mobile/src/features/settings/permissions/detail.tsx:99
- **Where to find it:** Settings > Customize > Capabilities > Camera and files > Permissions > Microphone (labels found in the code)
- **Needs:** none; a phone with the microphone permission in either state

## S86.21 Camera access.

- **Expected:** The user can see and change whether AGI may use the camera.
- **Code:** done. Evidence present: apps/mobile/src/features/settings/permissions/registry.ts:183; apps/mobile/src/features/settings/permissions/detail.tsx:99
- **Where to find it:** Settings > Customize > Capabilities > Camera and files > Permissions > Camera (labels found in the code)
- **Needs:** none; a phone with the camera permission in either state

## S86.23 Saved approvals.

- **Expected:** The user can review the approvals they chose to remember (always-allow/deny) and remove any of them.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/cloud-connectors/ConnectorDetailScreen.tsx:540 (quoted code not found in the file now); apps/mobile/services/connectors.ts:173
- **Where to find it:** Settings > Customize > Connectors > tap a connector > Tool permissions (labels found in the code)
- **Needs:** a connected connector that lists tools

## S86.24 Default permission mode.

- **Expected:** The user can set the default approval posture for agent actions (ask every time, auto-approve safe, autonomous) and it is enforced.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/auto-approve.tsx:74; apps/mobile/src/features/settings/tool-approvals/useToolApprovalPolicySync.ts:76 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Capabilities > Action approvals (labels found in the code)
- **Needs:** a connected connector to test the approval

## S86.26 Advanced/hardened account-security mode.

- **Expected:** The user can turn on a hardened mode that tightens account and agent security beyond defaults.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/account-security/index.tsx:828; apps/mobile/src/features/settings/account-security/service.ts:208 (quoted code not found in the file now)
- **Where to find it:** Profile > Security and login > Lockdown mode (labels found in the code)
- **Needs:** an AGI Cloud account, cloud mode
