---
id: "PLAN-mobile-087"
type: "test-plan"
title: "Mobile · 87. Enterprise administration screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "87"
---
# Mobile · 87. Enterprise administration screens

5 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S87.01 Organization overview.

- **Expected:** An administrator opens an organization overview that summarises the workspace (name, plan, members/seats, security posture) from live data.
- **Code:** done. Evidence present: apps/mobile/src/features/team/WorkspaceAdministration.tsx:392; apps/mobile/src/features/team/WorkspaceAdministration.tsx:416; apps/mobile/src/features/team/administration.ts:185; apps/mobile/app/(app)/settings/workspace.tsx:666
- **Where to find it:** Settings > Account > Workspace (the row labelled "Workspace"), then the screen titled "Workspace" (labels found in the code)
- **Needs:** a cloud account that is an owner or admin of a Team or Enterprise workspace; phone width

## S87.02 Member directory.

- **Expected:** An administrator can list the workspace members with name, email and role.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/workspace.tsx:600; apps/mobile/src/features/team/service.ts:132; apps/mobile/src/features/settings/index.tsx:450 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Workspace, then the "Members" list on the "Workspace" screen (labels found in the code)
- **Needs:** an owner or admin account in a workspace with at least two members (a second account in the same workspace helps); phone width

## S87.03 Invitations.

- **Expected:** An administrator can invite people by email with a role, see pending invitations, renew and revoke them, and the invitee can accept.
- **Code:** done. Evidence present: apps/mobile/src/features/team/WorkspaceAdministration.tsx:150; apps/mobile/src/features/team/WorkspaceAdministration.tsx:304; apps/mobile/src/features/team/administration.ts:151; apps/mobile/src/features/team/administration.ts:176
- **Where to find it:** Settings > Account > Workspace > "Workspace administration" block > "Invite by email" row. Pending invitations are the rows under "Seats and invitations" (labels found in the code)
- **Needs:** an owner or admin account; a second email address for the invitee; a seat available in the workspace

## S87.05 Roles.

- **Expected:** An administrator sees the workspace roles with their permissions and can change a member's role, enforced by the server.
- **Code:** done. Evidence moved: apps/mobile/src/features/team/RolePickerModal.tsx:46; apps/mobile/app/(app)/settings/workspace.tsx:233; apps/mobile/app/(app)/settings/workspace.tsx:160 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Workspace > Members list > "Change role" under a member > role picker titled "Role for <name>" (labels found in the code)
- **Needs:** an owner or admin account and a second member in the same workspace

## S87.08 Owner transfer.

- **Expected:** The owner can hand ownership to another member after confirmation, with the server moving the owner role atomically.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/workspace.tsx:203 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Workspace > Members list > "Change role" under another member > choose Owner > "Transfer ownership" (labels found in the code)
- **Needs:** the current owner account of a Team or Enterprise workspace and a second member; a way to complete the verification step
