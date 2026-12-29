import 'server-only';

import { lockdownTenantForErasure } from '@/lib/feature-flags/tenant-lockdown';
import { destroyAgentHomesForAgent } from '@/lib/e2b/agent-home';
import { getNeonDb } from '@/lib/server/neon-db';
import { logger } from '@/lib/logger';
import { cancelLiveStripeSubscriptionsNow } from '@/lib/server/payments/stripe-provider';
import { deleteStoredMediaObjects } from '@/lib/server/media-storage';
import { eraseBackupCopies } from '@/lib/server/object-backup-erasure';
import {
  finishVoiceSessionsForErasure,
  waitsForVoiceSettlement,
} from '@/lib/server/voice-session-erasure';
import { chatFileTableOutcome, eraseChatFiles } from '@/lib/server/chat-file-intake/erasure';
import { invalidateActiveOrganizationCache } from '@/lib/server/request-context-cache';
import { hasLiveBillingRelationship } from '@/lib/services/subscription-access-policy';
import { countActiveLegalHolds } from '@/lib/services/legal-hold-gate';
import { clearWorkspaceMemorySwitchesForOrganization } from '@/lib/services/workspace-memory-switch-clears';
import {
  mcpAuthorizationContext,
  purgeMcpResponseCachePartitions,
} from '@/lib/connectors/mcp-runtime-cache';

/**
 * Every table whose rows belong to one organization and are erased outright
 * when that organization is decommissioned. Built from every table in
 * `apps/web/db/neon/*.sql` that carries an `organization_id` column; most of
 * these already cascade at the database level (`references
 * public.organizations(id) on delete cascade`), but the deletes are explicit
 * here so a failure is reported per table instead of silently trusting the
 * constraint, and so storage bytes for `media_assets` can be freed before
 * their rows disappear.
 *
 * `organization-erasure.test.ts` classifies every organization-scoped table in
 * the schema into this list, `ORGANIZATION_ANONYMIZED_COLUMNS`, or
 * `ORGANIZATION_UNDELETED_TABLES`, so a new tenant table cannot be forgotten.
 */
export const ORGANIZATION_SCOPED_TABLES: ReadonlyArray<{ table: string; column: string }> = [
  { table: 'user_agents', column: 'organization_id' },
  { table: 'organization_members', column: 'organization_id' },
  { table: 'organization_invitations', column: 'organization_id' },
  { table: 'organization_model_policies', column: 'organization_id' },
  { table: 'organization_connector_policies', column: 'organization_id' },
  { table: 'organization_spend_limits', column: 'organization_id' },
  { table: 'organization_admin_policies', column: 'organization_id' },
  { table: 'organization_audit_destinations', column: 'organization_id' },
  { table: 'organization_encryption_keys', column: 'organization_id' },
  { table: 'sso_connections', column: 'organization_id' },
  { table: 'directory_sync_connections', column: 'organization_id' },
  { table: 'directory_sync_events', column: 'organization_id' },
  { table: 'scim_tokens', column: 'organization_id' },
  { table: 'scim_provisioned_users', column: 'organization_id' },
  { table: 'scim_groups', column: 'organization_id' },
  { table: 'scim_group_members', column: 'organization_id' },
  { table: 'organization_shared_projects', column: 'organization_id' },
  { table: 'organization_project_access', column: 'organization_id' },
  { table: 'organization_shared_connectors', column: 'organization_id' },
  { table: 'organization_shared_artifacts', column: 'organization_id' },
  { table: 'organization_shared_sessions', column: 'organization_id' },
  { table: 'organization_retention_sweeps', column: 'organization_id' },
  { table: 'legal_holds', column: 'organization_id' },
  { table: 'support_cases', column: 'organization_id' },
  { table: 'support_access_grants', column: 'organization_id' },
  { table: 'automation_audit_events', column: 'organization_id' },
  { table: 'web_conversations', column: 'organization_id' },
  { table: 'voice_sessions', column: 'organization_id' },
  { table: 'web_artifacts', column: 'organization_id' },
  { table: 'user_memories', column: 'organization_id' },
  { table: 'media_assets', column: 'organization_id' },
  { table: 'chat_file_intakes', column: 'organization_id' },
  { table: 'chat_file_preparations', column: 'organization_id' },
  { table: 'external_resource_references', column: 'organization_id' },
  { table: 'scheduled_tasks', column: 'organization_id' },
  { table: 'cloud_agent_runs', column: 'organization_id' },
  { table: 'cloud_code_terminal_entries', column: 'organization_id' },
  { table: 'cloud_code_agent_turns', column: 'organization_id' },
  { table: 'cloud_code_sessions', column: 'organization_id' },
  { table: 'cloud_code_environments', column: 'organization_id' },
  { table: 'user_connectors', column: 'organization_id' },
  { table: 'user_custom_connectors', column: 'organization_id' },
  { table: 'api_keys', column: 'organization_id' },
  { table: 'managed_usage_requests', column: 'organization_id' },
  { table: 'usage_events', column: 'organization_id' },
  { table: 'search_history', column: 'organization_id' },
  { table: 'organization_member_roles', column: 'organization_id' },
  { table: 'organization_group_roles', column: 'organization_id' },
  { table: 'organization_group_managers', column: 'organization_id' },
  { table: 'organization_group_members', column: 'organization_id' },
  { table: 'organization_roles', column: 'organization_id' },
  { table: 'organization_policy_overrides', column: 'organization_id' },
  { table: 'organization_policy_revisions', column: 'organization_id' },
  { table: 'organization_domain_retention_policies', column: 'organization_id' },
  { table: 'organization_domain_retention_sweeps', column: 'organization_id' },
  { table: 'organization_admin_api_keys', column: 'organization_id' },
  { table: 'organization_spend_alerts', column: 'organization_id' },
  { table: 'organization_spend_ceiling_alerts', column: 'organization_id' },
  { table: 'retrieval_chunks', column: 'organization_id' },
  { table: 'retrieval_documents', column: 'organization_id' },
  { table: 'organization_billing_contracts', column: 'organization_id' },
  { table: 'enterprise_offline_payment_records', column: 'organization_id' },
  { table: 'organization_billing_invoices', column: 'organization_id' },
  { table: 'organization_commercial_agreements', column: 'organization_id' },
  { table: 'organization_subscription_state_transitions', column: 'organization_id' },
  { table: 'event_trigger_events', column: 'organization_id' },
  { table: 'event_triggers', column: 'organization_id' },
  { table: 'slack_assistant_runs', column: 'organization_id' },
  { table: 'slack_account_links', column: 'organization_id' },
  { table: 'background_jobs', column: 'organization_id' },
  { table: 'mcp_background_tasks', column: 'organization_id' },
  { table: 'organization_mcp_servers', column: 'organization_id' },
  { table: 'organization_plugin_group_settings', column: 'organization_id' },
  { table: 'organization_plugin_members', column: 'organization_id' },
  { table: 'organization_plugin_files', column: 'organization_id' },
  { table: 'organization_plugins', column: 'organization_id' },
  { table: 'organization_admin_delegations', column: 'organization_id' },
  { table: 'organization_service_principals', column: 'organization_id' },
  { table: 'organization_key_rewrap_runs', column: 'organization_id' },
  { table: 'admin_request_idempotency', column: 'organization_id' },
  { table: 'context_manifests', column: 'organization_id' },
  { table: 'notebook_runs', column: 'organization_id' },
  { table: 'file_lineage', column: 'organization_id' },
  { table: 'mobile_intent_tokens', column: 'organization_id' },
];

/**
 * Tables where the row survives but the organization reference does not.
 * `organization_usage_ledger` is billing and cost-of-goods evidence, the same
 * reasoning `account-erasure.ts` applies to it for an erased user
 * (`ANONYMIZED_USER_COLUMNS`): the amount survives, the tenant it was billed to
 * does not.
 */
export const ORGANIZATION_ANONYMIZED_COLUMNS: ReadonlyArray<{
  table: string;
  column: string;
  reason: string;
}> = [
  {
    table: 'organization_usage_ledger',
    column: 'organization_id',
    reason: 'Cost-of-goods and billing history; the row survives, the tenant does not.',
  },
  {
    table: 'enterprise_audit_events',
    column: 'organization_id',
    reason:
      'The tenant’s own audit trail must survive its own deletion: a legal hold or a post-deletion investigation needs the rows a hard delete would destroy. The actor id, action, resource and metadata are left exactly as recorded; only organization_id is detached, so the row retires under the platform retention policy instead of the workspace it came from. Requires 0167_retain_audit_events_after_organization_deletion.sql (drops the NOT NULL constraint) applied ahead of this running.',
  },
  {
    table: 'provider_cost_events',
    column: 'organization_id',
    reason:
      'Settled provider cost per request, owned by the member who made it and needed for overage reconciliation; the funding organization is detached.',
  },
  {
    table: 'project_knowledge_objects',
    column: 'organization_id',
    reason:
      'Stored-source ledger for project files (0419), owned by the member whose project references the bytes. That project demotes to Personal rather than being deleted (user_projects below), so the row survives and follows it: a scoped delete would drop the accounting for bytes a live file still references, and a row still naming the deleted workspace would no longer match its project. The row clears object_key, user_id and organization_id itself once the cleanup job confirms the bytes are gone.',
  },
];

export const ORGANIZATION_UNDELETED_TABLES: Readonly<Record<string, string>> = {
  feature_flags:
    'organization_id is ON DELETE CASCADE (0211_feature_flag_targeting). The workspace lockdown override must survive every partial purge and retainOrganizationRow; delete these rows only with the final organizations cascade, never before erasure finishes.',
  user_projects:
    'organization_id is ON DELETE SET NULL (0053_projects_managed_cloud_contract). A member’s project demotes to Personal scope rather than being destroyed when the workspace is decommissioned; ownership stays with the member who created it.',
  video_generation_jobs:
    'organization_id is ON DELETE SET NULL (0105_durable_video_generation_jobs). A finished job goes with its file or before the usage request it names (deleteFinishedVideoJobs), and its cost survives in provider_cost_events; one still running holds the erasure for the next run.',
  device_registrations:
    'organization_id is ON DELETE SET NULL (0207_device_registrations). The registration belongs to the member’s device, not to the workspace it last reported from: decommissioning a workspace demotes the binding to personal rather than unregistering the member’s own machine.',
  connector_call_events:
    'organization_id is ON DELETE SET NULL (0223_connector_call_events). A call log line records that a member used a grant they gave, and the grant is the member’s: decommissioning a workspace detaches the workspace reference rather than erasing the member’s own record of what was done with their connected account. The member’s own rows are deleted outright by account erasure.',
  device_refresh_tokens:
    'organization_id is ON DELETE SET NULL (0187_device_refresh_token_workspace_binding). The credential belongs to the member, not to the workspace it was paired in: decommissioning a workspace demotes the binding to personal rather than signing the member’s device out of their own account.',
  product_analytics_events:
    'organization_id is ON DELETE SET NULL (0213_product_analytics_events). A product event says that a member did something and from which client, never what they wrote, and the member keeps their own account after the workspace is decommissioned; the workspace reference is detached and the row retires on the analytics retention window the rollup cron enforces. The member’s own rows are deleted outright by account erasure.',
  workspaces:
    'organization_id is ON DELETE CASCADE (0234_workspaces_membership_status_and_installations), and refuse_primary_workspace_delete() raises on a direct delete of the primary workspace while the organizations row still exists, exactly as assert_organization_has_owner() does for organization_members. A decommissioned tenant’s workspaces go with the final organizations row delete below, which the trigger allows because the organization is already gone; a scoped delete here would fail on the primary row and abandon the purge.',
  image_generation_jobs:
    'organization_id is ON DELETE SET NULL (0226_durable_image_generation_jobs). A billed image job is a financial and asset record that must survive the workspace it ran in, the same reasoning this list applies to video_generation_jobs and account-erasure.ts applies to both for an erased user. The member’s own rows are deleted outright by account erasure.',
  image_generation_job_assets:
    'organization_id is ON DELETE SET NULL and asset_id cascades from media_assets (0226): eraseOrganizationMedia deletes the workspace’s media rows before this loop runs, so the join rows pointing at them go with the bytes they describe.',
  support_access_events:
    'Append-only break-glass trail (0229_support_access_grants), hash-chained on previous_hash. support_access_events_are_append_only() refuses DELETE from every role including the owner connection this module uses, organization_id is NOT NULL so it cannot be detached either, and the table deliberately carries no foreign key: the record of what support looked at has to outlive the workspace it names, which is exactly the workspace a deletion would otherwise clear the evidence for. account-erasure.ts fences the same table for an erased user.',
  routing_decision_traces:
    'organization_id is ON DELETE SET NULL (0212_routing_decision_traces). The trace records which model this product routed a request to and how that turn ended, which is platform routing telemetry rather than workspace content; the workspace reference is detached and the row retires on the routing-trace retention window that deletes every trace.',
  ediscovery_exports:
    'Cascades from organizations after 0273. Direct mutation remains blocked while the workspace exists; the cascade is the deletion behavior 0262 declares for a decommissioned tenant.',
  council_presets:
    'Cascades from organizations (0507). A preset saved in a workspace names the seats, models and instructions chosen there, so it goes with the final organizations row delete below; a scoped delete here would also hold back every workspace erasure until 0507 is applied.',
  bonus_credit_grants:
    'organization_id is ON DELETE SET NULL (0295_bonus_credit_grants). A bonus grant belongs to the account that earned it, a referral reward or a promo, and is drawn in every workspace; decommissioning a workspace detaches the reference rather than taking unspent credits from the member. The member’s own rows are deleted outright by account erasure.',
};

export interface OrganizationErasureReport {
  organizationId: string;
  mediaObjectsDeleted: number;
  mediaObjectsFailed: number;
  mediaRowsDeleted: number;
  backupObjectsDeleted: number;
  backupObjectsFailed: number;
  tables: Record<string, { deleted: boolean; retainedForRetry?: boolean; error?: string }>;
  anonymized: Record<string, { updated: boolean; error?: string }>;
  complete: boolean;
  organizationRetained: boolean;
  blockedByLegalHold: boolean;
  blockedByBilling: boolean;
  /** Set when the stored deletion schedule no longer matches the one the caller acted on. */
  scheduleChanged?: true;
  /** Set when a plan bought after the deletion was asked for is still live. Nothing was erased. */
  blockedByLivePlan?: true;
}

export interface EraseOrganizationDataOptions {
  retainOrganizationRow?: boolean;
  /**
   * The `deletion_scheduled_for` the caller selected this workspace by, as the database printed
   * it (`::text`, so no precision is lost). Erasure re-reads the stored schedule before any
   * destructive work and stands down unless it still equals this and is due. Omitting it skips
   * the check, so a scheduled purge always passes it.
   */
  expectedDeletionScheduledFor?: string;
}

export async function eraseOrganizationMedia(
  organizationId: string,
): Promise<
  Pick<
    OrganizationErasureReport,
    | 'mediaObjectsDeleted'
    | 'mediaObjectsFailed'
    | 'mediaRowsDeleted'
    | 'backupObjectsDeleted'
    | 'backupObjectsFailed'
  >
> {
  const db = getNeonDb();
  const rows = await db.query<{ id: string; storage_pathname: string | null }>(
    `select id, storage_pathname from public.media_assets where organization_id = $1`,
    [organizationId],
  );

  if (rows.length === 0) {
    return {
      mediaObjectsDeleted: 0,
      mediaObjectsFailed: 0,
      mediaRowsDeleted: 0,
      backupObjectsDeleted: 0,
      backupObjectsFailed: 0,
    };
  }

  const { deleted, failedPathnames } = await deleteStoredMediaObjects(
    rows.map((row) => row.storage_pathname),
  );
  const stillStored = new Set(failedPathnames);
  const backup = await eraseBackupCopies(
    rows
      .map((row) => row.storage_pathname)
      .filter((key): key is string => key !== null && !stillStored.has(key)),
  );
  const backupStillStored = new Set(backup.failedKeys);
  const deletableIds = rows
    .filter(
      (row) =>
        !row.storage_pathname ||
        (!stillStored.has(row.storage_pathname) && !backupStillStored.has(row.storage_pathname)),
    )
    .map((row) => row.id);

  let mediaRowsDeleted = 0;
  if (deletableIds.length > 0) {
    const purged = await db.query<{ id: string }>(
      `delete from public.media_assets where id = any($1::uuid[]) returning id`,
      [deletableIds],
    );
    mediaRowsDeleted = purged.length;
  }

  return {
    mediaObjectsDeleted: deleted,
    mediaObjectsFailed: failedPathnames.length,
    mediaRowsDeleted,
    backupObjectsDeleted: backup.deleted,
    backupObjectsFailed: backup.failedKeys.length,
  };
}

export async function isOrganizationUnderActiveLegalHold(
  organizationId: string,
): Promise<{ held: boolean; count: number; error?: string }> {
  try {
    const count = await countActiveLegalHolds(getNeonDb(), organizationId);
    return { held: count > 0, count };
  } catch (error) {
    // Fail closed: an unreadable hold set may be concealing an active hold,
    // and erasing under one destroys evidence that cannot be recovered.
    return { held: true, count: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

function heldReport(
  organizationId: string,
  count: number,
  error: string | undefined,
): OrganizationErasureReport {
  return {
    organizationId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    backupObjectsDeleted: 0,
    backupObjectsFailed: 0,
    tables: {
      legal_holds: {
        deleted: false,
        retainedForRetry: true,
        error: error
          ? `Legal hold status could not be read, so nothing was erased: ${error}`
          : `Workspace has ${count} active legal hold${count === 1 ? '' : 's'}; data preserved.`,
      },
    },
    anonymized: {},
    complete: false,
    organizationRetained: true,
    blockedByLegalHold: true,
    blockedByBilling: false,
  };
}

function scheduleChangedReport(organizationId: string): OrganizationErasureReport {
  return {
    organizationId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    backupObjectsDeleted: 0,
    backupObjectsFailed: 0,
    tables: {
      organizations: {
        deleted: false,
        retainedForRetry: true,
        error:
          'The deletion schedule changed after this purge selected the workspace, so nothing was erased.',
      },
    },
    anonymized: {},
    complete: false,
    organizationRetained: true,
    blockedByLegalHold: false,
    blockedByBilling: false,
    scheduleChanged: true,
  };
}

function billingRetainedReport(organizationId: string, error: string): OrganizationErasureReport {
  return {
    organizationId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    backupObjectsDeleted: 0,
    backupObjectsFailed: 0,
    tables: {
      organizations: {
        deleted: false,
        retainedForRetry: true,
        error: `The seat subscription could not be canceled in Stripe, so nothing was erased: ${error}`,
      },
    },
    anonymized: {},
    complete: false,
    organizationRetained: true,
    blockedByLegalHold: false,
    blockedByBilling: true,
  };
}

function livePlanReport(organizationId: string): OrganizationErasureReport {
  return {
    organizationId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    backupObjectsDeleted: 0,
    backupObjectsFailed: 0,
    tables: {
      organizations: {
        deleted: false,
        error:
          'The workspace plan was bought after its deletion was requested, so nothing was erased and the schedule was removed.',
      },
    },
    anonymized: {},
    complete: false,
    organizationRetained: true,
    blockedByLegalHold: false,
    blockedByBilling: false,
    blockedByLivePlan: true,
  };
}

/**
 * The workspace row is the only record of which subscription bills its seats,
 * so the subscription ends before anything is erased and a refusal keeps the
 * row for the next purge run.
 */
async function endSeatBilling(
  organizationId: string,
): Promise<{ ok: true } | { ok: false; livePlan: true } | { ok: false; error: string }> {
  try {
    const [organization] = await getNeonDb().query<{
      stripe_subscription_id: string | null;
      subscription_status: string | null;
    }>(
      `select organization.stripe_subscription_id, subscription.status as subscription_status
         from public.organizations organization
         left join public.subscriptions subscription
           on subscription.stripe_subscription_id = organization.stripe_subscription_id
        where organization.id = $1
        limit 1`,
      [organizationId],
    );
    // Deletion can be scheduled only with no plan attached, so a live one was bought since then.
    // The schedule goes with it, or the workspace would be erased the day that plan ends.
    if (hasLiveBillingRelationship(organization?.subscription_status)) {
      await getNeonDb().execute(
        `update public.organizations
            set deletion_requested_at = null,
                deletion_scheduled_for = null,
                deletion_requested_by = null
          where id = $1`,
        [organizationId],
      );
      return { ok: false, livePlan: true };
    }
    const subscriptionReference = organization?.stripe_subscription_id ?? null;
    if (!subscriptionReference) return { ok: true };
    const canceled = await cancelLiveStripeSubscriptionsNow({
      subscriptionReference,
      customerReference: null,
    });
    if (canceled.length > 0) {
      logger.warn(
        { organizationId, canceledSubscriptions: canceled },
        'Canceled the seat subscription of a workspace whose deletion came due',
      );
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Cached MCP bodies are keyed by a digest of the authorization context, so the
 * shared servers have to be read before their rows go or the bodies become
 * unreachable and permanent.
 */
async function eraseSharedConnectorResponseCache(
  db: { query: <T>(sql: string, params: unknown[]) => Promise<T[]> },
  organizationId: string,
): Promise<number> {
  const contexts: string[] = [];
  for (const { table, rowId } of [
    { table: 'organization_shared_connectors', rowId: 'connector_row_id' },
    { table: 'organization_mcp_servers', rowId: 'id' },
  ]) {
    const rows = await db.query<{ id: string }>(
      `select ${rowId} as id from public.${table} where organization_id = $1`,
      [organizationId],
    );
    for (const row of rows) {
      contexts.push(mcpAuthorizationContext.organizationSharedServer(organizationId, row.id));
    }
  }
  return purgeMcpResponseCachePartitions(contexts);
}

/**
 * Every person's cloud computer of each `computer` agent in the workspace goes
 * before the agents do, while their ids can still be read. A failure here does
 * not hold the erasure open: destroying forgets each home's mapping even when
 * the kill fails, so the reclaim sweep kills what is left on its next run.
 */
async function destroyCloudComputersOfWorkspace(
  db: ReturnType<typeof getNeonDb>,
  organizationId: string,
): Promise<void> {
  try {
    const agents = await db.query<{ id: string }>(
      `select id from public.user_agents where organization_id = $1 and environment = 'computer'`,
      [organizationId],
    );
    for (const agent of agents) await destroyAgentHomesForAgent(agent.id);
  } catch (error) {
    logger.error(
      { error, organizationId },
      '[erasure] workspace cloud computers not destroyed; reclaim follows',
    );
  }
}

/**
 * A completed video went with its file. One that failed has no file, and the database refuses to
 * delete the usage request it names (0105) while its row stands. A video still being made keeps
 * both, so the workspace waits for the next run.
 */
async function deleteFinishedVideoJobs(
  db: ReturnType<typeof getNeonDb>,
  organizationId: string,
): Promise<void> {
  await db.execute(
    `delete from public.video_generation_jobs
      where organization_id = $1 and terminal_at is not null`,
    [organizationId],
  );
}

export async function eraseOrganizationData(
  organizationId: string,
  options: EraseOrganizationDataOptions = {},
): Promise<OrganizationErasureReport> {
  const db = getNeonDb();

  // Before the Stripe cancellation and every deletion, none of which can be taken back. Compared
  // in SQL against the text the purge selected: a JavaScript Date keeps milliseconds and a stored
  // deadline keeps microseconds, so comparing there would never match. A missing row answers no
  // as well: nothing is left to erase. Inline, so the statement stays inside the function the
  // database-isolation guard already scopes for `organizations`.
  const scheduleStillDue =
    options.expectedDeletionScheduledFor === undefined ||
    (
      await db.query<{ due: boolean }>(
        `select (deletion_scheduled_for is not null
                 and deletion_scheduled_for = $2::timestamptz
                 and deletion_scheduled_for <= now()) as due
           from public.organizations
          where id = $1::uuid`,
        [organizationId, options.expectedDeletionScheduledFor],
      )
    )[0]?.due === true;
  if (!scheduleStillDue) {
    logger.warn(
      { organizationId },
      'Organization erasure declined: the stored deletion schedule changed since it was selected',
    );
    return scheduleChangedReport(organizationId);
  }

  const legalHold = await isOrganizationUnderActiveLegalHold(organizationId);
  if (legalHold.held) {
    logger.warn(
      { organizationId, count: legalHold.count, error: legalHold.error },
      'Organization erasure declined: workspace is under an active legal hold',
    );
    return heldReport(organizationId, legalHold.count, legalHold.error);
  }

  const billing = await endSeatBilling(organizationId);
  if ('livePlan' in billing) return livePlanReport(organizationId);
  if (!billing.ok) {
    logger.error(
      { organizationId, error: billing.error },
      'Organization erasure halted: the seat subscription could not be canceled in Stripe',
    );
    return billingRetainedReport(organizationId, billing.error);
  }

  // Do not start deleting if the workspace admission lock cannot be established.
  await lockdownTenantForErasure(organizationId);

  // Chat files before media: a seal that commits meanwhile leaves a media row
  // this media erasure still finds; afterwards it finds no intake and cleans up.
  const chatFiles = await eraseChatFiles(db, { organizationId });
  const media = await eraseOrganizationMedia(organizationId);
  await eraseSharedConnectorResponseCache(db, organizationId);
  await destroyCloudComputersOfWorkspace(db, organizationId);
  const voiceSessionsUnfinished = await finishVoiceSessionsForErasure(db, { organizationId });
  const tables: OrganizationErasureReport['tables'] = {};
  const anonymized: OrganizationErasureReport['anonymized'] = {};

  for (const { table, column } of ORGANIZATION_SCOPED_TABLES) {
    if (table === 'media_assets') {
      tables[table] =
        media.mediaObjectsFailed === 0 && media.backupObjectsFailed === 0
          ? { deleted: true }
          : { deleted: false, retainedForRetry: true };
      continue;
    }
    const chatFileTable = chatFileTableOutcome(chatFiles, table);
    if (chatFileTable !== undefined) {
      tables[table] = chatFileTable;
      continue;
    }
    if (waitsForVoiceSettlement(table, voiceSessionsUnfinished)) {
      tables[table] = { deleted: false, retainedForRetry: true };
      continue;
    }
    if (table === 'organization_members') {
      // assert_organization_has_owner() (0085_organization_seats_lifecycle)
      // refuses to leave an organization without an owner UNLESS the
      // organizations row itself is already gone, so membership is deleted by
      // the cascade off the final row delete below, not by this loop.
      continue;
    }
    try {
      if (table === 'managed_usage_requests') await deleteFinishedVideoJobs(db, organizationId);
      await db.execute(`delete from public.${table} where ${column} = $1`, [organizationId]);
      tables[table] = { deleted: true };
    } catch (error) {
      tables[table] = {
        deleted: false,
        error: error instanceof Error ? error.message : String(error),
      };
      logger.error({ organizationId, table, error }, 'Organization erasure failed for table');
    }
  }

  // Each member's stored memory switches for this workspace live in their own
  // settings document, not in an organization-scoped table, so the loop above
  // cannot reach them. They go while the membership rows still name the members.
  try {
    await clearWorkspaceMemorySwitchesForOrganization(db, organizationId);
    tables['user_settings.workspace_memory'] = { deleted: true };
  } catch (error) {
    tables['user_settings.workspace_memory'] = {
      deleted: false,
      error: error instanceof Error ? error.message : String(error),
    };
    logger.error(
      { organizationId, error },
      'Organization erasure failed to clear the members’ workspace memory switches',
    );
  }

  for (const { table, column } of ORGANIZATION_ANONYMIZED_COLUMNS) {
    try {
      await db.execute(`update public.${table} set ${column} = null where ${column} = $1`, [
        organizationId,
      ]);
      anonymized[table] = { updated: true };
    } catch (error) {
      anonymized[table] = {
        updated: false,
        error: error instanceof Error ? error.message : String(error),
      };
      logger.error(
        { organizationId, table, error },
        'Organization erasure failed to anonymize table',
      );
    }
  }

  const dataDisposed =
    media.mediaObjectsFailed === 0 &&
    media.backupObjectsFailed === 0 &&
    Object.values(tables).every((result) => result.deleted) &&
    Object.values(anonymized).every((result) => result.updated);

  let complete = dataDisposed;
  let organizationRetained = true;
  if (dataDisposed && !options.retainOrganizationRow) {
    try {
      const members = await db.query<{ user_id: string }>(
        `select user_id from public.organization_members where organization_id = $1`,
        [organizationId],
      );
      await db.execute(`delete from public.organizations where id = $1`, [organizationId]);
      organizationRetained = false;
      tables['organization_members'] = { deleted: true };
      await Promise.all(
        members.map((member) =>
          invalidateActiveOrganizationCache(member.user_id).catch((error) => {
            logger.error(
              { organizationId, userId: member.user_id, error },
              'Organization erasure failed to invalidate a member active-organization cache',
            );
          }),
        ),
      );
    } catch (error) {
      complete = false;
      tables['organization_members'] = { deleted: false, retainedForRetry: true };
      logger.error(
        { organizationId, error },
        'Organization erasure failed to delete the organization row',
      );
    }
  } else {
    tables['organization_members'] = { deleted: false, retainedForRetry: true };
  }

  return {
    organizationId,
    ...media,
    tables,
    anonymized,
    complete,
    organizationRetained,
    blockedByLegalHold: false,
    blockedByBilling: false,
  };
}
