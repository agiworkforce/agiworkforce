---
id: "PLAN-desktop-087"
type: "test-plan"
title: "Desktop · 87. Enterprise administration screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "87"
---
# Desktop · 87. Enterprise administration screens

35 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S87.01 Organization overview.

- **Expected:** An administrator opens an organization overview that summarises the workspace (name, plan, members/seats, security posture) from live data.
- **Code:** done. Evidence present: apps/web/app/workspace/page.tsx:10; apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx:44; apps/web/features/workspace-console/components/WorkspacePostureOverview.tsx:227; apps/web/app/api/settings/organization/posture/route.ts:50; apps/web/features/settings/sections/TeamSection.tsx:811
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Overview (labels found in the code)
- **Needs:** an owner or admin account in a workspace

## S87.02 Member directory.

- **Expected:** An administrator can list the workspace members with name, email and role.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TeamSection.tsx:1222; apps/web/app/workspace/people/page.tsx:17; apps/web/app/api/settings/team/route.ts:68
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Members (labels found in the code)
- **Needs:** an owner or admin account

## S87.03 Invitations.

- **Expected:** An administrator can invite people by email with a role, see pending invitations, renew and revoke them, and the invitee can accept.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TeamSection.tsx:976; apps/web/features/settings/sections/TeamSection.tsx:1119; apps/web/app/api/settings/team/invitations/route.ts:92; apps/web/app/api/settings/team/invitations/[invitationId]/route.ts:130
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Members > Invite teammate (labels found in the code)
- **Needs:** an owner or admin account, and a second account that uses the invited email address

## S87.04 Groups.

- **Expected:** An administrator can see workspace groups with their members, create or sync groups, and grant roles or permissions to a group.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceRoles.tsx:787; apps/web/features/workspace-console/components/WorkspaceRoles.tsx:687; apps/web/features/workspace-console/components/WorkspaceRoles.tsx:584; apps/web/lib/services/organization-role-service.ts:546; apps/web/lib/services/organization-role-service.ts:621; apps/web/lib/services/organization-policy-override-service.ts:76; apps/web/db/neon/0314_workspace_managed_groups.sql:141
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Roles > Groups (labels found in the code)
- **Needs:** an owner or admin account

## S87.05 Roles.

- **Expected:** An administrator sees the workspace roles with their permissions and can change a member's role, enforced by the server.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceRoles.tsx:239; apps/web/features/settings/sections/TeamSection.tsx:1651; apps/web/app/api/settings/team/[memberId]/route.ts:22; apps/web/app/api/settings/team/[memberId]/route.ts:236 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Roles, then Members > Role for <member name> (labels found in the code)
- **Needs:** an owner or admin account, and a member account to change

## S87.06 Custom roles.

- **Expected:** An administrator can create, edit and delete a custom role from a permission set and assign it to members or groups, and the permissions take effect.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceRoles.tsx:324; apps/web/features/workspace-console/components/WorkspaceRoles.tsx:41 (quoted code not found in the file now); apps/web/features/workspace-console/components/WorkspaceRoles.tsx:484; apps/web/app/api/settings/organization/roles/route.ts:86
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Roles > New role (labels found in the code)
- **Needs:** an owner or admin account

## S87.07 Seat assignment.

- **Expected:** An administrator sees licensed, used and available seats, members consume and release seats, and seats can be added.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TeamSection.tsx:866; apps/web/features/settings/sections/TeamSection.tsx:945; apps/web/features/settings/sections/TeamSection.tsx:1044; apps/web/app/api/settings/team/invitations/route.ts:83
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Members > Seats & billing (labels found in the code)
- **Needs:** an owner or admin account in a paid workspace with seats

## S87.08 Owner transfer.

- **Expected:** The owner can hand ownership to another member after confirmation, with the server moving the owner role atomically.
- **Code:** done. Evidence present: apps/web/features/settings/sections/TeamSection.tsx:1407; apps/web/features/settings/sections/TeamSection.tsx:1495; apps/web/app/api/settings/organization/transfer-ownership/route.ts:43
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Members > Workspace ownership (labels found in the code)
- **Needs:** an owner account and a second member account in the same workspace

## S87.09 Domain verification.

- **Expected:** An administrator claims a company domain, publishes a DNS TXT challenge, and the product verifies ownership before routing sign-in for that domain.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx:71; apps/web/features/settings/sections/team/SSOPanel.tsx:410; apps/web/features/settings/sections/team/SSOPanel.tsx:474; apps/web/app/api/admin/sso/verify-domain/route.ts:120 (quoted code not found in the file now); apps/web/lib/server/sso/domain-verification.ts:104
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Identity > Single sign-on (SAML / OIDC) > Add connection (labels found in the code)
- **Needs:** an owner account and a domain you control with DNS editing access

## S87.10 SSO setup.

- **Expected:** A workspace owner configures a SAML or OIDC connection for a verified domain, and members on that domain sign in through the identity provider.
- **Code:** done. Evidence present: apps/web/app/workspace/identity/page.tsx:17; apps/web/features/settings/sections/team/SSOPanel.tsx:285; apps/web/app/api/admin/sso/route.ts:216; apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx:92
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Identity > Single sign-on (SAML / OIDC) (labels found in the code)
- **Needs:** an owner account, a verified domain, and an identity-provider test account (SAML or OIDC)

## S87.11 Directory provisioning.

- **Expected:** An administrator connects an identity provider over SCIM (connection and bearer token), and the provider creates, updates and deprovisions members.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx:72; apps/web/features/admin/pages/DirectorySyncAdminPage.tsx:348; apps/web/features/admin/pages/DirectorySyncAdminPage.tsx:270; apps/web/app/api/admin/directory-sync/tokens/route.ts:70
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Identity > Directory sync (SCIM 2.0) (labels found in the code)
- **Needs:** an Enterprise plan (the page says it requires an active Enterprise subscription) and an identity-provider test tenant

## S87.12 Service accounts.

- **Expected:** An administrator creates non-human service accounts with bounded permissions and keys that outlive their creator, and can disable them or revoke their keys.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceIdentityPanels.tsx:73; apps/web/features/workspace-console/components/WorkspaceServicePrincipals.tsx:173; apps/web/features/workspace-console/components/WorkspaceApiKeys.tsx:207; apps/web/app/api/settings/organization/admin-api-keys/route.ts:226; apps/web/lib/server/admin-api-keys.ts:216
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Audit > Workspace API keys > Create key; then Identity > Service principals (labels found in the code)
- **Needs:** an owner or admin account

## S87.13 Model-access policy.

- **Expected:** An administrator allows or blocks providers and models for the workspace, and requests for a blocked model are refused.
- **Code:** done. Evidence moved: apps/web/app/workspace/models/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceModelPolicy.tsx:179 (quoted code not found in the file now); apps/web/features/workspace-console/components/WorkspaceModelPolicy.tsx:401; apps/web/app/api/settings/organization/model-policy/route.ts:215; apps/web/lib/managed-compute-gate.ts:417
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Models (labels found in the code)
- **Needs:** an owner or admin account, and a chat model to test

## S87.14 Feature-access policy.

- **Expected:** An administrator switches product features on or off for the workspace (with exceptions) and each switched-off feature is refused wherever it runs.
- **Code:** done. Evidence moved: apps/cli/src/cloud/workspace_policy.rs:14; apps/cli/src/cloud/workspace_policy.rs:752; apps/cli/src/features/hooks/hooks.rs:1408; apps/cli/src/agent/mod.rs:711; apps/cli/src/agent/chat.rs:1160; apps/desktop/electron/runtime/developerSessionService.ts:725 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Features and defaults (labels found in the code)
- **Needs:** an owner or admin account, and a member account to test

## S87.15 Tool policy.

- **Expected:** An administrator decides which individual tools members and agents may use (allow, block or require approval) and the tool loop enforces it.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/connector-tool-permissions.ts:503; apps/web/app/api/llm/v1/chat/completions/lib/connector-tool-permissions.ts:705; apps/web/app/api/llm/v1/chat/completions/route.ts:852; apps/web/app/api/settings/organization/connector-policy/route.ts:140; apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx:451
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Connectors > Catalog connectors (labels found in the code)
- **Needs:** an owner or admin account, and a deployment that has catalog connectors

## S87.16 Connector policy.

- **Expected:** An administrator allows or blocks connectors (and custom connectors) for the workspace, and blocked connectors are not offered or connectable.
- **Code:** done. Evidence moved: apps/web/app/workspace/connectors/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx:797; apps/web/app/api/settings/organization/connector-policy/route.ts:164; apps/web/lib/user-connector-tools.ts:1790 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Connectors (labels found in the code)
- **Needs:** an owner or admin account, and a deployment that has catalog connectors

## S87.17 Skill and Plugin policy.

- **Expected:** An administrator controls which skills and plugins members may install or use, per item, and the product enforces it.
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceConnectorPolicy.tsx:155 (quoted code not found in the file now); apps/web/features/workspace-console/components/WorkspaceFeatureControls.tsx:62; apps/web/lib/services/connector-policy-gate.ts:216; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5440
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Features and defaults (Skills and Plugins switches); and Connectors > Plugins (labels found in the code)
- **Needs:** an owner or admin account, and a member account to test

## S87.18 Private marketplace.

- **Expected:** A workspace curates its own private catalogue of plugins, skills or servers that members browse and install, separate from the public directory.
- **Code:** done. Evidence present: apps/web/app/api/settings/organization/plugins/route.ts:62; apps/web/features/workspace-console/components/WorkspaceConsoleNav.tsx:107; apps/web/app/workspace/plugins/page.tsx:16; apps/web/features/plugins/server/directory/installed-skills.ts:115
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Plugins (labels found in the code)
- **Needs:** a plugin or skill .zip file, and an owner or admin account

## S87.19 Shared Project administration.

- **Expected:** An administrator sees every project shared with the workspace, sets per-member access, and can stop sharing a project.
- **Code:** done. Evidence present: apps/web/app/workspace/sharing/page.tsx:17; apps/web/features/settings/sections/OrganizationSharingSection.tsx:195; apps/web/features/settings/sections/OrganizationSharingSection.tsx:306; apps/web/app/api/settings/organization/shared/projects/[projectId]/route.ts:200
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Sharing (labels found in the code)
- **Needs:** an owner or admin account, and a project already shared with the workspace

## S87.20 External-sharing controls.

- **Expected:** An administrator turns sharing outside the workspace on or off, and members cannot create new external share links while it is off.
- **Code:** done. Evidence moved: apps/web/app/workspace/policy/page.tsx:19; apps/web/features/settings/sections/WorkspacePolicySection.tsx:457; apps/web/lib/managed-compute-gate.ts:478; apps/web/app/api/share/route.ts:141 (quoted code not found in the file now)
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Public sharing (labels found in the code)
- **Needs:** an owner or admin account, and a member account to test

## S87.21 Public-publishing controls.

- **Expected:** An administrator controls whether members may publish chats or artifacts publicly, and publishing is refused when it is off.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/WorkspacePolicySection.tsx:460; apps/web/app/api/artifacts/publish/route.ts:202 (quoted code not found in the file now); apps/web/lib/services/organization-policy-evaluator.ts:382
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Public sharing (labels found in the code)
- **Needs:** an owner or admin account, and a member account to test

## S87.22 Memory policy.

- **Expected:** An administrator allows or disallows account memory for the workspace, and members get no memory while it is off.
- **Code:** done. Evidence present: apps/web/features/settings/sections/WorkspacePolicySection.tsx:474; apps/web/lib/services/managed-memory-context-service.ts:134; apps/web/lib/services/managed-memory-context-service.ts:610
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Memory (labels found in the code)
- **Needs:** an owner or admin account, and a member account with memory

## S87.23 Data-retention settings.

- **Expected:** An administrator sets how long workspace conversations are kept and, when enforced, a scheduled sweep deletes older ones (withholding legal holds).
- **Code:** done. Evidence present: apps/web/features/settings/sections/WorkspacePolicySection.tsx:521; apps/web/features/settings/sections/WorkspacePolicySection.tsx:547; apps/web/app/api/cron/enforce-workspace-retention/route.ts:65; vercel.json:138
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Policy > Retention window (labels found in the code)
- **Needs:** an owner or admin account; use a test workspace only, because enforcement deletes chats

## S87.24 Data-residency settings.

- **Expected:** An administrator chooses or requests the region where workspace data is stored and processed, and the product keeps data there.
- **Code:** partial. Evidence present: apps/web/app/workspace/data/page.tsx:24; apps/web/features/workspace-console/components/WorkspaceDataRegion.tsx:191; apps/web/app/api/settings/organization/data-region/route.ts:117; apps/web/app/api/settings/organization/data-region/route.ts:148; apps/web/app/api/admin/data-region/route.ts:53
- **Known to be unfinished:** owner: stand up the EU database, bucket, log sink and KMS, then set the AGI_DATA_REGION_EU_* variables (apps/web/lib/server/data-region.ts)
- **Owner decision is open on this item.**
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Data > Data region (labels found in the code)
- **Needs:** an Enterprise plan (the card says choosing a region requires an active Enterprise plan)

## S87.25 Customer-managed-key setup where offered.

- **Expected:** Where offered, an administrator connects a customer-managed encryption key, rotates or revokes it from the console, and workspace data is sealed under it.
- **Code:** done. Evidence present: apps/web/app/workspace/data/page.tsx:23; apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx:403; apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx:261; apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx:341; apps/web/features/workspace-console/components/WorkspaceEncryptionKey.tsx:199; apps/web/features/workspace-console/hooks/use-encryption-key.ts:155
- **Where to find it:** Account menu > Settings > Workspace > Workspace administration > Data > Encryption key (labels found in the code)
- **Needs:** an owner or admin account, and a cloud key (AWS KMS, Google Cloud KMS or Azure Key Vault) for a real connection

## S87.26 Network/IP restrictions.

- **Expected:** An administrator restricts workspace access to listed IP ranges, and requests from other networks are refused.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/WorkspacePolicySection.tsx:677; apps/web/features/settings/sections/WorkspacePolicySection.tsx:681 (quoted code not found in the file now); apps/web/lib/ip-allow-list-gate.ts:56; apps/web/lib/api-auth.ts:476
- **Where to find it:** Settings > Workspace > Workspace administration > Policy > IP allow list (labels found in the code)
- **Needs:** An owner or admin account, and a second network (for example a phone hotspot) to test refusal

## S87.28 Audit-log viewer.

- **Expected:** An administrator browses the workspace audit trail with filters (action, outcome, severity, time range) from live data.
- **Code:** done. Evidence present: apps/web/app/workspace/audit/page.tsx:21; apps/web/features/settings/sections/WorkspaceAuditSection.tsx:167; apps/web/app/api/settings/organization/audit/route.ts:53
- **Where to find it:** Settings > Workspace > Workspace administration > Audit > Audit trail (labels found in the code)
- **Needs:** An owner or admin account, and some audit events in the workspace (for example a role change or an invitation)

## S87.29 Audit export.

- **Expected:** An administrator exports the audit trail for a range (and can stream it to a SIEM), with the export itself recorded.
- **Code:** done. Evidence present: apps/web/features/settings/sections/WorkspaceAuditSection.tsx:153; apps/web/features/settings/sections/WorkspacePolicySection.tsx:508; apps/web/app/api/settings/organization/audit/export/route.ts:69; apps/web/app/workspace/audit/page.tsx:22; vercel.json:146
- **Where to find it:** Settings > Workspace > Workspace administration > Audit > Audit trail > Export JSONL (labels found in the code)
- **Needs:** An owner or admin account, and a place to save a downloaded file

## S87.30 Usage analytics.

- **Expected:** An administrator sees workspace usage and spend broken down by member, model, product area and provider over a period, and can export it.
- **Code:** done. Evidence moved: apps/web/app/workspace/usage/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx:349; apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx:276; apps/web/app/api/settings/organization/usage-analytics/route.ts:39 (quoted code not found in the file now); apps/web/lib/services/organization-usage-service.ts:119
- **Where to find it:** Settings > Workspace > Workspace administration > Usage (labels found in the code)
- **Needs:** An owner or admin account, and some managed Cloud usage in the chosen period

## S87.33 Organization budget.

- **Expected:** An administrator sets a monthly workspace budget with an alert threshold, sees spend against it, and managed usage is refused once it is exhausted (when enforced).
- **Code:** done. Evidence moved: apps/web/features/workspace-console/components/WorkspaceUsageAnalytics.tsx:377; apps/web/features/workspace-console/components/WorkspaceSpendLimit.tsx:62 (quoted code not found in the file now); apps/web/features/workspace-console/components/WorkspaceSpendLimit.tsx:190; apps/web/app/api/settings/organization/spend-limit/route.ts:81 (quoted code not found in the file now); apps/web/lib/services/managed-compute-access.ts:112 (quoted code not found in the file now)
- **Where to find it:** Settings > Workspace > Workspace administration > Usage > Monthly spend limit (labels found in the code)
- **Needs:** An owner or admin account, and Cloud usage to reach a small test cap

## S87.34 Billing administration.

- **Expected:** An administrator manages the workspace plan, seats, payment method, invoices and (for enterprise) contract terms from the console.
- **Code:** done. Evidence moved: apps/web/app/workspace/billing/page.tsx:17; apps/web/features/workspace-console/components/WorkspaceBillingSummary.tsx:139; apps/web/features/workspace-console/components/WorkspaceBillingSummary.tsx:156 (quoted code not found in the file now); apps/web/app/api/settings/organization/billing-contract/route.ts:122; apps/web/lib/services/enterprise-contracts/agreement-store.ts:30
- **Where to find it:** Settings > Workspace > Workspace administration > Billing (labels found in the code)
- **Needs:** An owner or admin account; an enterprise contract is needed to see the contract and invoice parts

## S87.36 Compliance export.

- **Expected:** An administrator exports workspace content (conversations, messages, files, artifacts) in a machine-readable format for compliance review, with the export recorded.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:153; apps/web/app/api/settings/organization/legal-holds/[holdId]/export/route.ts:111; apps/web/lib/services/ediscovery-export-service.ts:58
- **Where to find it:** Settings > Workspace > Workspace administration > Data > Legal holds > Export records (labels found in the code)
- **Needs:** An owner or admin account and at least one legal hold

## S87.37 Legal-hold administration where offered.

- **Expected:** Where offered, an administrator places a legal hold on the workspace or named members, sees active and released holds, releases them after confirmation, and held data survives retention and deletion.
- **Code:** done. Evidence present: apps/web/app/workspace/data/page.tsx:22; apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:326; apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:383; apps/web/features/workspace-console/components/WorkspaceDataControls.tsx:248; apps/web/app/api/settings/organization/legal-holds/route.ts:138
- **Where to find it:** Settings > Workspace > Workspace administration > Data > Legal holds > Place hold (labels found in the code)
- **Needs:** An owner or admin account; a second member account to test the One member scope

## S87.39 Policy diagnostics.

- **Expected:** An administrator can see the effective policy for a member or request and why an action was allowed or refused.
- **Code:** done. Evidence present: apps/web/features/workspace-console/components/WorkspaceFeatureControls.tsx:564; apps/web/features/workspace-console/components/WorkspacePolicyDiagnostics.tsx:233; apps/web/features/workspace-console/components/WorkspacePolicyDiagnostics.tsx:217; apps/web/app/api/settings/organization/policy/diagnose/route.ts:67; apps/web/lib/services/organization-policy-gate.ts:382
- **Where to find it:** Settings > Workspace > Workspace administration > Policy > Explain a member’s policy (labels found in the code)
- **Needs:** An owner or admin account, and at least one member with a restricted policy to see a refusal

## S87.40 Administrative API access.

- **Expected:** An administrator issues scoped, expiring API keys that let automations perform administrative tasks through a documented API, and can revoke them.
- **Code:** done. Evidence present: apps/web/app/workspace/audit/page.tsx:23; apps/web/features/workspace-console/components/WorkspaceApiKeys.tsx:207; apps/web/features/workspace-console/components/WorkspaceApiKeys.tsx:323; apps/web/app/api/settings/organization/admin-api-keys/route.ts:106
- **Where to find it:** Settings > Workspace > Workspace administration > Audit > Workspace API keys > Create key (labels found in the code)
- **Needs:** An owner or admin account; Create key stays off until a name and at least one scope are set
