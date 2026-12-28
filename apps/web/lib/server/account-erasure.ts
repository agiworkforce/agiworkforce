import 'server-only';

import { randomUUID } from 'node:crypto';
import { isMissingRelation } from '@/lib/ads/missing-relation';
import { getNeonDb } from '@/lib/server/neon-db';
import { readBillingOwnerRow, resolveBillingCustomerId } from '@/lib/server/billing-owner-row';
import { logger } from '@/lib/logger';
import { ABANDONED_IMAGE_JOB } from '@/lib/server/image-generation-jobs';
import { deleteStoredMediaObjects } from '@/lib/server/media-storage';
import {
  deleteObject,
  deletePrivateObject,
  deletePublicObjectsUnderPrefix,
  isObjectStorageConfigured,
  isPrivateObjectStorageConfigured,
  objectKeyFromStorageUri,
} from '@/lib/server/object-storage';
import { eraseBackupCopies } from '@/lib/server/object-backup-erasure';
import { handOverSharedAgents, handOverSharedProjects } from '@/lib/server/shared-content-handover';
import { organizationHoldReachesOwnerSql } from '@/lib/services/legal-hold-gate';
import { avatarKeyPrefix, ownAvatarObjectKey } from '@/lib/server/avatar-url';
import { chatFileTableOutcome, eraseChatFiles } from '@/lib/server/chat-file-intake/erasure';
import {
  deleteProjectKnowledgeObject,
  isProjectKnowledgeObjectStorageConfigured,
} from '@/lib/server/project-knowledge-object-storage';
import { destroyAgentHomesForAgent, destroyAgentHomesForUser } from '@/lib/e2b/agent-home';
import { deleteE2BSessionsForUser } from '@/lib/e2b/session-store';
import {
  DATA_EXPORT_BUILD_ARCHIVE_JOB,
  eraseUserDataExportArchives,
} from '@/lib/server/data-export-archive';
import {
  mcpAuthorizationContext,
  purgeMcpResponseCachePartitions,
} from '@/lib/connectors/mcp-runtime-cache';
import { removeBankAccountsItem } from '@/lib/connectors/bank-accounts';
import { revokeAllConnectorTokensAtProviders } from '@/lib/connectors/oauth-access';

const FEEDBACK_TABLE = 'feedback';
const FEEDBACK_SCREENSHOT_CLEANUP_TABLE = 'feedback_screenshot_cleanups';

export const USER_SCOPED_TABLES: ReadonlyArray<{
  table: string;
  column: string;
  /** A second column naming the same person, ORed into the delete. */
  alsoColumn?: string;
  /** The key inside a jsonb `column` that holds the person's id. */
  jsonKey?: string;
  /**
   * The table arrives with a migration that may not be applied where this code runs: a missing
   * table holds nothing of the person, so it counts as disposed. Only the ads tables are marked.
   */
  absentUntilMigrated?: true;
}> = [
  { table: 'ad_events', column: 'user_id', absentUntilMigrated: true },
  { table: 'ad_decisions', column: 'user_id', absentUntilMigrated: true },
  { table: 'ad_turn_facts', column: 'user_id', absentUntilMigrated: true },
  { table: 'ad_preferences', column: 'user_id', absentUntilMigrated: true },
  { table: 'user_agent_threads', column: 'user_id' },
  { table: 'retrieval_chunks', column: 'user_id' },
  { table: 'retrieval_documents', column: 'user_id' },
  { table: 'web_conversations', column: 'user_id' },
  { table: 'web_artifacts', column: 'user_id' },
  { table: 'web_artifact_index', column: 'user_id' },
  { table: 'artifact_comments', column: 'user_id' },
  { table: 'studio_library_items', column: 'user_id' },
  { table: 'live_artifacts', column: 'user_id' },
  { table: 'developer_eval_results', column: 'user_id' },
  { table: 'developer_eval_run_cases', column: 'user_id' },
  { table: 'developer_eval_runs', column: 'user_id' },
  { table: 'developer_eval_cases', column: 'user_id' },
  { table: 'developer_prompt_versions', column: 'user_id' },
  { table: 'developer_prompts', column: 'user_id' },
  { table: 'user_agent_files', column: 'user_id' },
  { table: 'user_agent_access', column: 'user_id' },
  { table: 'user_agents', column: 'user_id' },
  { table: 'research_reports', column: 'user_id' },
  { table: 'published_artifact_storage', column: 'owner_user_id' },
  { table: 'published_artifacts', column: 'user_id' },
  { table: 'conversations', column: 'user_id' },
  { table: 'chat_messages', column: 'user_id' },
  { table: 'chat_folders', column: 'user_id' },
  { table: 'conversation_tags', column: 'user_id' },
  { table: 'conversation_branches', column: 'user_id' },
  { table: 'message_bookmarks', column: 'user_id' },
  { table: 'message_reactions', column: 'user_id' },
  { table: 'voice_sessions', column: 'user_id' },
  { table: 'shared_conversations', column: 'user_id' },
  { table: 'shared_sessions', column: 'owner_id' },
  { table: 'cloud_agent_runs', column: 'user_id' },
  { table: 'cloud_code_sessions', column: 'user_id' },
  { table: 'cloud_code_environments', column: 'user_id' },
  { table: 'work_plans', column: 'user_id' },
  { table: 'user_memories', column: 'user_id' },
  { table: 'connector_account_states', column: 'user_id' },
  { table: 'user_settings', column: 'user_id' },
  { table: 'personal_spend_limits', column: 'user_id' },
  { table: 'user_projects', column: 'user_id' },
  { table: 'external_resource_references', column: 'user_id' },
  { table: 'chat_file_intakes', column: 'user_id' },
  { table: 'chat_file_preparations', column: 'user_id' },
  { table: 'user_shortcuts', column: 'user_id' },
  { table: 'user_skill_files', column: 'user_id' },
  { table: 'user_skills', column: 'user_id' },
  { table: 'search_history', column: 'user_id' },
  { table: 'scheduled_task_shares', column: 'user_id' },
  { table: 'scheduled_tasks', column: 'user_id' },
  { table: 'user_connectors', column: 'user_id' },
  { table: 'user_custom_connectors', column: 'user_id' },
  { table: 'connector_tool_permissions', column: 'user_id' },
  { table: 'connector_tool_session_grants', column: 'user_id' },
  { table: 'connector_permission_generations', column: 'user_id' },
  { table: 'connector_oauth_grants', column: 'user_id' },
  { table: 'bank_account_items', column: 'user_id' },
  { table: 'connector_oauth_authorizations', column: 'user_id' },
  { table: 'mcp_app_payloads', column: 'user_id' },
  { table: 'mcp_task_bindings', column: 'user_id' },
  { table: 'mcp_background_tasks', column: 'user_id' },
  { table: 'messaging_connections', column: 'user_id' },
  { table: 'github_installations', column: 'user_id' },
  { table: 'github_install_authorizations', column: 'user_id' },
  { table: 'slack_account_links', column: 'user_id' },
  { table: 'slack_assistant_runs', column: 'user_id' },
  { table: 'plugin_installations', column: 'user_id' },
  { table: 'plugin_marketplace_sources', column: 'user_id' },
  { table: 'plugin_marketplace_installations', column: 'user_id' },
  { table: 'organization_plugin_members', column: 'user_id' },
  { table: 'plugin_submission_installs', column: 'user_id' },
  { table: 'plugin_submission_files', column: 'user_id' },
  { table: 'plugin_submissions', column: 'user_id' },
  { table: 'agent_tool_executions', column: 'user_id' },
  { table: 'agent_tools', column: 'user_id' },
  { table: 'agent_approval_requests', column: 'user_id' },
  { table: 'automation_audit_events', column: 'user_id' },
  { table: 'notifications', column: 'user_id' },
  { table: 'feedback', column: 'user_id' },
  { table: 'feedback_screenshot_cleanups', column: 'user_id' },
  { table: 'api_keys', column: 'user_id' },
  { table: 'developer_projects', column: 'user_id' },
  { table: 'developer_webhook_deliveries', column: 'user_id' },
  { table: 'developer_webhook_endpoints', column: 'user_id' },
  { table: 'user_two_factor', column: 'user_id' },
  { table: 'account_sessions', column: 'user_id' },
  { table: 'account_lockout_attempts', column: 'user_id' },
  { table: 'device_authorization_codes', column: 'user_id' },
  { table: 'desktop_sign_in_grants', column: 'user_id' },
  { table: 'desktop_devices', column: 'user_id' },
  { table: 'mobile_devices', column: 'user_id' },
  { table: 'mobile_push_session_lifetimes', column: 'user_id' },
  { table: 'device_registrations', column: 'user_id' },
  { table: 'mobile_intent_tokens', column: 'user_id' },
  { table: 'connector_call_events', column: 'user_id' },
  { table: 'event_trigger_events', column: 'user_id' },
  { table: 'event_triggers', column: 'user_id' },
  { table: 'background_jobs', column: 'user_id' },
  { table: 'device_pairings', column: 'user_id' },
  { table: 'signaling_sessions', column: 'metadata', jsonKey: 'userId' },
  { table: 'device_refresh_tokens', column: 'user_id' },
  { table: 'device_refresh_token_families', column: 'user_id' },
  { table: 'revoked_jwts', column: 'user_id' },
  { table: 'sync_data', column: 'user_id' },
  { table: 'support_ticket_replies', column: 'user_id' },
  { table: 'support_tickets', column: 'user_id' },
  { table: 'support_action_proposals', column: 'user_id' },
  { table: 'support_handoff_sessions', column: 'owner_user_id' },
  { table: 'email_preferences', column: 'user_id' },
  { table: 'waitlist', column: 'user_id' },
  { table: 'cloud_managed_waitlist', column: 'user_id' },
  { table: 'consent_records', column: 'user_id' },
  { table: 'data_rights_requests', column: 'user_id' },
  { table: 'beta_redemptions', column: 'user_id' },
  { table: 'beta_applications', column: 'user_id' },
  { table: 'feature_flags', column: 'user_id' },
  { table: 'routing_decision_traces', column: 'user_id' },
  { table: 'product_analytics_events', column: 'user_id' },
  { table: 'usage_events', column: 'user_id' },
  { table: 'mobile_iap_transactions', column: 'user_id' },
  { table: 'mobile_iap_accounts', column: 'user_id' },
  { table: 'mobile_app_transactions', column: 'user_id' },
  { table: 'video_generation_jobs', column: 'user_id' },
  { table: 'image_generation_jobs', column: 'user_id' },
  { table: 'managed_usage_requests', column: 'user_id' },
  { table: 'managed_usage_plan_breaker_holds', column: 'user_id' },
  { table: 'managed_usage_plan_daily_accounts', column: 'user_id' },
  { table: 'free_usage_external_spend', column: 'user_id' },
  { table: 'live_voice_admissions', column: 'user_id' },
  { table: 'early_access_cohort_members', column: 'user_id' },
  { table: 'auto_reload_settings', column: 'user_id' },
  { table: 'bonus_credit_grants', column: 'user_id' },
  { table: 'usage_limit_promotion_grants', column: 'user_id' },
  { table: 'expiring_credit_purchases', column: 'user_id' },
  { table: 'credit_transactions', column: 'user_id' },
  { table: 'token_credits', column: 'user_id' },
  { table: 'subscriptions', column: 'user_id' },
  { table: 'organization_members', column: 'user_id' },
  { table: 'study_sessions', column: 'user_id' },
  { table: 'context_manifests', column: 'user_id' },
  { table: 'notebook_runs', column: 'user_id' },
  { table: 'file_lineage', column: 'user_id' },
  { table: 'identity_risk_observations', column: 'user_id' },
  { table: 'account_compromise_responses', column: 'user_id' },
  { table: 'authentication_attempts', column: 'user_id' },
  { table: 'device_installations', column: 'account_id' },
  { table: 'referrals', column: 'referrer_id', alsoColumn: 'referred_user_id' },
  { table: 'referral_codes', column: 'user_id' },
  { table: 'profiles', column: 'id' },
];

/**
 * Tables whose identity is the address, not the account: signing up for them
 * does not require one, so the generic delete above never sees the rows.
 */
export const EMAIL_SCOPED_USER_TABLES: ReadonlyArray<{
  table: string;
  column: string;
  reason: string;
}> = [
  {
    table: 'beta_applications',
    column: 'email',
    reason: 'Applying does not require an account, so most rows carry a null user_id.',
  },
  {
    table: 'referrals',
    column: 'referred_email',
    reason: 'An invitation records the address it was sent to before an account exists.',
  },
];

const PROFILE_TABLE = 'profiles';
const VOICE_SESSIONS_TABLE = 'voice_sessions';
const VOICE_SESSION_ERASED_CLOSE_REASON = 'conversation_deleted';
const KNOWLEDGE_LEDGER_TABLE = 'project_knowledge_objects';
const SHARED_PROJECT_TABLES = new Set(['user_projects', 'retrieval_documents', 'retrieval_chunks']);
const SHARED_AGENT_TABLES = new Set(['user_agents', 'user_agent_files', 'user_agent_access']);
const TOMBSTONE_TABLE = 'erasure_tombstones';
const ORGANIZATION_USAGE_LEDGER_TABLE = 'organization_usage_ledger';

const REFUND_REQUESTS_TABLE = 'billing_refund_requests';
export const REFUND_CLOSED_BY_ERASURE_NOTE = 'account deleted';

/**
 * D-2026-12-13-12: a request nobody decided before the account went is closed
 * as declined (it can no longer be reviewed), then every request of the
 * account is detached and its personal free text cleared. Charge id, amounts,
 * currency, assessment, status, decision and the provider refund id stay as
 * the financial record until the statutory retention sweep removes them.
 */
async function detachRefundRequests(
  db: { execute: (sql: string, params: unknown[]) => Promise<unknown> },
  userId: string,
): Promise<void> {
  await db.execute(
    `update public.${REFUND_REQUESTS_TABLE}
        set status = 'declined', decided_by = 'automatic', decided_at = now(),
            decision_note = $2, updated_at = now()
      where user_id = $1 and status = 'pending'`,
    [userId, REFUND_CLOSED_BY_ERASURE_NOTE],
  );
  await db.execute(
    `update public.${REFUND_REQUESTS_TABLE}
        set user_id = null,
            details = null,
            decision_note = case when decision_note = $2 then decision_note end,
            updated_at = now()
      where user_id = $1`,
    [userId, REFUND_CLOSED_BY_ERASURE_NOTE],
  );
}

async function anonymizeUserReference(
  db: { execute: (sql: string, params: unknown[]) => Promise<unknown> },
  table: string,
  column: string,
  userId: string,
): Promise<void> {
  if (table === ORGANIZATION_USAGE_LEDGER_TABLE) {
    await db.execute(
      `delete from public.${ORGANIZATION_USAGE_LEDGER_TABLE}
        where ${column} = $1 and organization_id is null`,
      [userId],
    );
    await db.execute(
      `update public.${ORGANIZATION_USAGE_LEDGER_TABLE}
          set ${column} = null
        where ${column} = $1 and organization_id is not null`,
      [userId],
    );
    return;
  }
  if (table === REFUND_REQUESTS_TABLE) {
    await detachRefundRequests(db, userId);
    return;
  }
  await db.execute(`update public.${table} set ${column} = null where ${column} = $1`, [userId]);
}

// Several passes can touch one table; a failure recorded by the first must not
// be overwritten by a later pass that deleted nothing it was looking for.
function recordTableOutcome(
  tables: AccountErasureReport['tables'],
  table: string,
  result: AccountErasureReport['tables'][string],
): void {
  const previous = tables[table];
  if (previous !== undefined && previous.deleted !== true && result.deleted === true) return;
  tables[table] = result;
}

async function deleteByProfileEmail(
  db: { execute: (sql: string, params: unknown[]) => Promise<unknown> },
  table: string,
  column: string,
  userId: string,
): Promise<void> {
  await db.execute(
    `delete from public.${table}
      where lower(${column}) in (
        select lower(email) from public.profiles where id = $1 and email is not null
      )`,
    [userId],
  );
}

/**
 * mcp_response_cache is keyed by a digest of the authorization context and has
 * no subject column, so the rows can only be reached by rebuilding each context
 * this account's connectors cached under. Deleting the connector rows first
 * would leave the cached bodies unreachable and permanent.
 */
async function eraseConnectorResponseCache(
  db: { query: <T>(sql: string, params: unknown[]) => Promise<T[]> },
  userId: string,
): Promise<number> {
  const contexts: string[] = [];

  const custom = await db.query<{ id: string; url: string }>(
    'select id, url from public.user_custom_connectors where user_id = $1',
    [userId],
  );
  for (const row of custom) {
    contexts.push(mcpAuthorizationContext.userCustomConnector(userId, row.id));
    contexts.push(mcpAuthorizationContext.userCustomUrl(userId, row.url));
  }

  const granted = await db.query<{ connector_id: string; account_key: string }>(
    'select connector_id, account_key from public.connector_oauth_grants where user_id = $1',
    [userId],
  );
  for (const row of granted) {
    contexts.push(mcpAuthorizationContext.userOauthConnector(userId, row.connector_id));
    contexts.push(
      mcpAuthorizationContext.userOauthConnector(userId, row.connector_id, row.account_key),
    );
    contexts.push(mcpAuthorizationContext.operatorConnector(row.connector_id));
  }

  return purgeMcpResponseCachePartitions(contexts);
}

export const ANONYMIZED_USER_COLUMNS: ReadonlyArray<{
  table: string;
  column: string;
  reason: string;
}> = [
  {
    table: 'content_reports',
    column: 'user_id',
    reason: 'Abuse reports are moderation evidence about OTHER users content.',
  },
  {
    table: 'organization_usage_ledger',
    column: 'user_id',
    reason: 'Organization billing history; the row survives, the reporter does not.',
  },
  {
    table: 'billing_refund_requests',
    column: 'user_id',
    reason:
      'A refund decision is a financial record kept for the statutory period (D-2026-12-13-12). A request still pending is closed as declined, then the row is detached and its free text cleared.',
  },
  {
    table: 'project_knowledge_files',
    column: 'added_by_user_id',
    reason: 'Files this user added to an organization-shared project owned by someone else.',
  },
  {
    table: 'slack_installations',
    column: 'installed_by_user_id',
    reason:
      'The Slack workspace keeps the app its other members linked to; the installer is detached.',
  },
  {
    table: 'provider_cost_events',
    column: 'user_id',
    reason:
      'What managed cloud paid a provider is a cost record; the spend survives, the subject does not.',
  },
  {
    table: 'cogs_adjustments',
    column: 'user_id',
    reason:
      'Processing fees, refunds and chargebacks are financial records; the amount survives, the subject does not.',
  },
  {
    table: 'billing_disputes',
    column: 'user_id',
    reason:
      'A chargeback is a financial record the card network and the processor keep as well; the dispute and its outcome survive, the subject does not.',
  },
  {
    table: 'improvement_issues',
    column: 'assignee_user_id',
    reason:
      'A product problem belongs to the company; it loses the colleague who had it in charge and waits for another. Who decided or changed what stays in its history, as in the audit log.',
  },
];

/**
 * Why the subject's own money rows are deleted while the platform's are only
 * anonymized. Both are financial records; only one of them is a record the
 * platform still owes anyone once the account is gone.
 */
export const FINANCIAL_ERASURE_DISPOSITION: Readonly<Record<string, string>> = {
  credit_transactions:
    "The subject's own ledger of credits bought and spent. 0126's credit_transactions_owner_immutable trigger refuses any update that moves user_id, so there is no anonymized form of this row to keep, and credit_account_id references a token_credits row that goes with the account. What the platform must still be able to prove, what it charged and what it paid, survives in provider_cost_events, cogs_adjustments and organization_usage_ledger with the subject removed, and the invoice itself sits with the payment processor.",
  token_credits:
    'The current balance and period window. Anonymizing it would leave an ownerless balance the reset and settlement paths would keep servicing; it is erased with the account, as the retention schedule already states.',
  subscriptions:
    'Current plan state, one row per account. A subscription without a subscriber is not a financial record, it is a live entitlement; it is erased with the account, as the retention schedule already states.',
};

export const UNDELETED_USER_TABLES: Readonly<Record<string, string>> = {
  project_knowledge_objects:
    'Retired-object cleanup ledger: provenance stays while physical removal is unconfirmed. Migration 0419 requires deleted rows to clear object_key, user_id and organization_id. A row with recorded storage targets is cleared by the receipt function once every target confirms removal; a row without them, which the cleanup dispatcher never takes, is settled and cleared by settleUntrackedKnowledgeLedger after this erasure deletes its bytes and the subject projects. Fingerprint-only tombstones prevent resurrection.',
  media_assets: 'Erased by eraseUserMedia(): bytes first, then rows.',
  cloud_agent_events: 'Cascades from cloud_agent_runs.',
  cloud_agent_approval_checkpoints: 'Cascades from cloud_agent_runs.',
  cloud_agent_execution_operations: 'Cascades from cloud_agent_runs.',
  cloud_agent_run_budgets: 'Cascades from cloud_agent_runs (0258).',
  councils: 'Cascades from cloud_agent_runs (0507) on (run_id, user_id).',
  council_agents: 'Cascades from councils (0507) on (run_id, user_id).',
  council_tasks: 'Cascades from councils (0507) on (run_id, user_id).',
  council_messages: 'Cascades from councils (0507) on (run_id, user_id).',
  council_artifacts: 'Cascades from councils (0507) on (run_id, user_id).',
  council_presets: 'Cascades from profiles (0507).',
  cloud_code_terminal_entries: 'Cascades from cloud_code_sessions.',
  image_generation_job_assets:
    'Cascades from image_generation_jobs (0226), and from media_assets via asset_id, so eraseUserMedia already takes it.',
  support_access_events:
    'Append-only break-glass trail (0229), hash-chained on previous_hash: changing or deleting a row breaks the chain verifySupportAccessTrail verifies, and a trigger refuses both. actor_user_id is the support agent who acted, not the subject. A request that rests on a customer consent also names the member who gave it by account id (detail.consentFrom), and that id stays after the account is erased, as the evidence of whose consent it was.',
  cloud_code_agent_turns: 'Cascades from cloud_code_sessions.',
  work_plan_steps: 'Cascades from work_plans (0237) on (plan_id, user_id).',
  work_plan_revisions: 'Cascades from work_plans (0237) on (plan_id, user_id).',
  managed_usage_request_extensions: 'Cascades from managed_usage_requests.',
  free_daily_usage_reservations: 'Cascades from profiles.',
  identities:
    'Cascades from profiles (0174). The provider-subject mapping is owner-only, so no scoped delete could reach it.',
  website_auto_economy_trial_usage: 'Cascades from profiles.',
  staff_roles:
    'Cascades from profiles (0470). granted_by and revoked_by name the platform operator who acted, not the subject, and stay as text; the grant itself stays in security_audit_logs.',
  staff_limit_usage: 'Cascades from profiles (0470).',
  improvement_tasks:
    'Engineering work on the product (0490), about no customer. cancel_requested_by names the colleague who stopped it, not the subject, as in the audit log.',
  test_accounts: 'Cascades from profiles (0470).',
  web_push_subscriptions: 'Cascades from profiles.',
  admin_account_actions:
    'Cascades from profiles on user_id (0405). requested_by_user_id is the platform operator who acted, not the subject; the action itself stays in security_audit_logs.',
  organization_project_access:
    'Cascades from organization_members. Grants this user issued to other members keep granted_by_user_id, which is not nullable.',
  erasure_tombstones:
    'The suppression list itself (0103). Deleting it would erase the record that this subject must stay erased.',
  security_audit_logs:
    'Append-only for the app role (0043_audit_log_immutability); only the SECURITY DEFINER delete_user_data() purges it.',
  enterprise_audit_events:
    'Append-only organization compliance trail (0087_enterprise_audit_event_writes).',
  credit_idempotency_keys: 'Double-charge protection outlives the account it protected.',
  credit_settlement_jobs: 'In-flight money movement; dropping a pending job loses a settlement.',
  beta_invites: 'created_by is invite provenance for invitees who still hold the code.',
  sso_connections: 'created_by is organization configuration, not personal content.',
  organization_roles:
    'created_by is organization configuration (0200): a custom role outlives the member who defined it.',
  organization_member_roles:
    'Cascades from organization_members (0200). Grants this user issued to other members keep granted_by_user_id as provenance.',
  organization_group_roles:
    'A directory group grant is organization configuration (0200); granted_by_user_id is provenance, not personal content.',
  organization_group_members:
    'Cascades from organization_members (0314). added_by_user_id on rows this user added is provenance.',
  organization_group_managers:
    'Cascades from organization_members (0200). Delegations this user issued keep granted_by_user_id as provenance.',
  organization_admin_api_keys:
    'created_by is organization configuration (0206): a workspace API key belongs to the workspace and outlives the admin who issued it.',
  organizations:
    'Deleting an organization because its creator left would erase every other member. Ownership transfer is a separate flow.',
  support_agent_presence: 'Support-staff roster, not customer data.',
  web_messages: 'Cascades from web_conversations (0001).',
  published_artifact_versions:
    'Cascades from published_artifacts (0257), which carries every version of an artifact this account published.',
  organization_admin_delegations:
    'Cascades from profiles (0256) on delegate_user_id and on granted_by_user_id. A delegation this user granted to somebody else is workspace configuration, and revoking it when the grantor leaves would drop the other member’s admin access.',
  legal_hold_custodians:
    'Legal preservation scope (0261). Active custodians block erasure; released-hold rows remain matter history, and added_by_user_id is legal provenance.',
  organization_plugins:
    'published_by is ON DELETE SET NULL (0326) and created_by is provenance: a workspace plugin belongs to the workspace and outlives the administrator who published it.',
  organization_plugin_files:
    'Cascades from organization_plugins (0326); created_by is provenance of workspace configuration.',
  organization_plugin_group_settings:
    'Workspace configuration (0327): who gets a workspace plugin belongs to the workspace, and created_by is provenance.',
  plugin_registry_lifecycle_events:
    'Global extension audit history (0259). actor_user_id identifies the operator behind a lifecycle change affecting other accounts.',
  cloud_waitlist:
    'Founder decision 2026-09-20: waitlist rows are the record of demand and are left as they are. Keyed by address, no subject column.',
  copyright_notices:
    'A rights-holder claim made ABOUT content by a third party. Erasing the accused account must not erase the record of the claim against it, so target_owner_id is plain text rather than a reference.',
  release_events:
    'Hash-chained release audit trail. actor names the operator or workflow behind a promotion, not a customer, and deleting a row breaks the chain.',
  account_security_settings: 'Cascades from profiles.',
  account_security_enrollments: 'Cascades from profiles.',
  account_security_credentials: 'Cascades from profiles.',
  account_security_sessions: 'Cascades from profiles.',
  account_security_challenges: 'Cascades from profiles.',
  support_ticket_escalations: 'Cascades from support_tickets.',
  support_ticket_notes:
    'Cascades from support_tickets. A staff author keeps their id here after their own erasure: the note is the record of their work on a customer case.',
  support_ticket_events:
    'Cascades from support_tickets. A staff actor keeps their id here after their own erasure: the case history records who changed it.',
  support_tool_runs: 'Cascades from support_handoff_sessions.',
  support_review_items:
    'Cascades from support_handoff_sessions. A staff reviewer keeps their id and note here after their own erasure: the review is the record of their work.',
  support_feedback: 'Cascades from support_handoff_sessions.',
  support_notifications:
    'Cascades from support_handoff_sessions. Holds no recipient address; it is resolved from the case at send time.',
};

export interface AccountErasureReport {
  userId: string;
  mediaObjectsDeleted: number;
  mediaObjectsFailed: number;
  mediaRowsDeleted: number;
  backupObjectsDeleted: number;
  backupObjectsFailed: number;
  knowledgeObjectsDeleted: number;
  knowledgeObjectsFailed: number;
  exportObjectsDeleted: number;
  exportObjectsFailed: number;
  avatarObjectsDeleted: number;
  avatarObjectsFailed: number;
  feedbackObjectsDeleted: number;
  feedbackObjectsFailed: number;
  cacheKeysDeleted: number;
  cacheKeysFailed: number;
  tables: Record<string, { deleted: boolean; retainedForRetry?: boolean; error?: string }>;
  anonymized: Record<string, { updated: boolean; error?: string }>;
  complete: boolean;
  profileRetained: boolean;
}

export type ErasureScope = 'account' | 'data' | 'tombstone';

export interface EraseUserAccountOptions {
  retainProfile?: boolean;
  scope?: ErasureScope;
}

async function releaseDataVideoErasureFence(userId: string, fenceToken: string): Promise<void> {
  try {
    await getNeonDb().execute(
      `update public.profiles
          set video_generation_erasure_fence_token = null,
              video_generation_erasure_fence_expires_at = null
        where id = $1
          and video_generation_erasure_fence_token = $2`,
      [userId, fenceToken],
    );
  } catch (error) {
    logger.error({ userId, error }, 'Could not release the data-only video erasure fence');
  }
}

/**
 * The image half of this fence has no profile columns of its own. 0226 gave
 * image jobs a cascade from managed_usage_requests rather than video's RESTRICT,
 * so nothing blocks the delete, but a job still queued or still owing a
 * settlement is unfinished paid work, and erasing the account mid-flight
 * abandons it exactly as it would for video. The job row's own status and
 * settlement columns are the whole signal: an image idempotency key comes from
 * the caller's header, so there is no server-side key pattern to match, and no
 * image settlement writes managed_usage_finalization metadata.
 */
const VIDEO_JOB_TABLE = 'video_generation_jobs';
const IMAGE_JOB_TABLE = 'image_generation_jobs';

/** An interrupted image is not work in flight: left open, it would hold the erasure for good. */
const CLOSE_ABANDONED_IMAGE_JOBS = `
  update public.image_generation_jobs
     set status = 'failed',
         retryable = false,
         public_error = coalesce(public_error, 'Erased with the account data.'),
         claim_token = null,
         claim_expires_at = null,
         terminal_at = now(),
         updated_at = now()
   where user_id = $1
     and ${ABANDONED_IMAGE_JOB}`;

const IMAGE_JOB_BLOCKING = `
         exists (
           select 1
             from public.image_generation_jobs
            where user_id = $1
              and (
                status in ('queued', 'processing')
                or billing_settlement_status = 'pending'
              )
         )`;

/**
 * An erased subject has no profile row to seal, so its fence is the tombstone
 * itself, read together with the absence of a profile: a tombstoned subject is
 * refused at authentication, video admission writes to the profile row and
 * cannot start without one, and a profile that is back belongs to the
 * resurrected-account path, which erases it as an account.
 */
const TOMBSTONED_SUBJECT_FENCE = `
  select tombstone.user_id as id
    from public.${TOMBSTONE_TABLE} as tombstone
   where tombstone.user_id = $1
     and not exists (
       select 1 from public.${PROFILE_TABLE} as profile where profile.id = tombstone.user_id
     )`;

const FENCE_REFUSALS: Record<ErasureScope, string> = {
  account: 'The profile deletion fence matched no account row.',
  data: 'The data-erasure fence could not be acquired without changing account-deletion state.',
  tombstone:
    'The tombstone fence matched no erased subject: no tombstone records it, or a profile row exists under it.',
};

async function sealAndCheckMediaJobsForErasure(
  userId: string,
  scope: ErasureScope,
): Promise<{
  blocked: boolean;
  blockedBy?: string;
  error?: string;
  dataFenceToken?: string;
}> {
  const db = getNeonDb();
  let dataFenceToken: string | undefined;
  try {
    const fenced =
      scope === 'tombstone'
        ? await db.query<{ id: string }>(TOMBSTONED_SUBJECT_FENCE, [userId])
        : scope === 'account'
          ? await db.query<{ id: string }>(
              `update public.profiles
                set deletion_requested_at = coalesce(deletion_requested_at, now()),
                    deletion_scheduled_for = coalesce(deletion_scheduled_for, now())
              where id = $1
                and (
                  video_generation_admission_token is null
                  or video_generation_admission_expires_at <= now()
                )
                and (
                  video_generation_erasure_fence_token is null
                  or video_generation_erasure_fence_expires_at <= now()
                )
            returning id`,
              [userId],
            )
          : await (async () => {
              dataFenceToken = randomUUID();
              return db.query<{ id: string }>(
                `update public.profiles
                  set video_generation_erasure_fence_token = $2,
                      video_generation_erasure_fence_expires_at = now() + interval '1 hour'
                where id = $1
                  and deletion_scheduled_for is null
                  and (
                    video_generation_admission_token is null
                    or video_generation_admission_expires_at <= now()
                  )
                  and (
                    video_generation_erasure_fence_token is null
                    or video_generation_erasure_fence_expires_at <= now()
                  )
              returning id`,
                [userId, dataFenceToken],
              );
            })();
    if (!fenced[0]) {
      return {
        blocked: true,
        ...(scope === 'tombstone' ? { blockedBy: TOMBSTONE_TABLE } : {}),
        error: FENCE_REFUSALS[scope],
      };
    }

    await db.query(CLOSE_ABANDONED_IMAGE_JOBS, [userId]);

    const videoBlocking = `
         exists (
           select 1
             from public.video_generation_jobs
            where user_id = $1
              and (
                status in ('submitting', 'queued', 'processing')
                or incident_alert_status in ('pending', 'exhausted')
              )
         )
         or exists (
           select 1
             from public.managed_usage_requests request_row
           where request_row.user_id = $1
              and request_row.idempotency_key like 'agi.media.%.video.%'
              and (
                request_row.status in ('reserving', 'reserved', 'provider_started')
                or request_row.final_settlement_status = 'pending'
              )
         )
         or exists (
           select 1
             from public.credit_settlement_jobs settlement
            where settlement.user_id = $1
              and settlement.status = 'pending'
              and settlement.metadata->>'type' = 'managed_usage_finalization'
              and settlement.metadata #>> '{usage,operation}' = 'video'
         )
         or exists (
           select 1
             from public.credit_settlement_jobs settlement
            where settlement.user_id = $1
              and settlement.status = 'terminal'
              and settlement.metadata->>'type' = 'managed_usage_finalization'
              and settlement.metadata #>> '{usage,operation}' = 'video'
              and (
                settlement.video_incident_alert_status is null
                or settlement.video_incident_alert_status in ('pending', 'exhausted')
              )
              and (
                settlement.metadata #>> '{usage,jobId}' is null
                or not exists (
                  select 1
                    from public.video_generation_jobs alert_job
                   where alert_job.id::text = settlement.metadata #>> '{usage,jobId}'
                     and alert_job.incident_alert_status = 'delivered'
                )
              )
         )`;

    const rows = await db.query<{ video_blocking: boolean; image_blocking: boolean }>(
      `select (${videoBlocking}) as video_blocking, (${IMAGE_JOB_BLOCKING}) as image_blocking`,
      [userId],
    );
    const blockedBy = rows[0]?.video_blocking
      ? VIDEO_JOB_TABLE
      : rows[0]?.image_blocking
        ? IMAGE_JOB_TABLE
        : null;
    const blocked = blockedBy !== null;
    if (blocked && dataFenceToken) {
      await releaseDataVideoErasureFence(userId, dataFenceToken);
      dataFenceToken = undefined;
    }
    return {
      blocked,
      ...(blockedBy ? { blockedBy } : {}),
      ...(dataFenceToken ? { dataFenceToken } : {}),
    };
  } catch (error) {
    if (dataFenceToken) await releaseDataVideoErasureFence(userId, dataFenceToken);
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ userId, error: message }, 'Could not prove media jobs terminal before erasure');
    return { blocked: true, error: message };
  }
}

export async function eraseUserMedia(
  userId: string,
): Promise<
  Pick<
    AccountErasureReport,
    | 'mediaObjectsDeleted'
    | 'mediaObjectsFailed'
    | 'mediaRowsDeleted'
    | 'backupObjectsDeleted'
    | 'backupObjectsFailed'
  >
> {
  const db = getNeonDb();
  const rows = await db.query<{ id: string; storage_pathname: string | null }>(
    `select id, storage_pathname from public.media_assets where user_id = $1`,
    [userId],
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
  // The row is the only record of the key, so it outlives any copy that survived.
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

async function deleteObjectKeys(
  keys: ReadonlyArray<string>,
  kind: string,
  options: {
    configured?: () => boolean;
    deleteKey?: (key: string) => Promise<void>;
  } = {},
): Promise<{ deleted: number; failed: number }> {
  if (keys.length === 0) return { deleted: 0, failed: 0 };
  const configured = options.configured ?? isObjectStorageConfigured;
  const deleteKey = options.deleteKey ?? deleteObject;
  if (!configured()) {
    logger.warn({ kind, count: keys.length }, 'Object storage is not configured; objects retained');
    return { deleted: 0, failed: keys.length };
  }

  let deleted = 0;
  let failed = 0;
  for (const key of keys) {
    try {
      await deleteKey(key);
      deleted++;
    } catch (error) {
      failed++;
      logger.warn({ kind, objectKey: key, error }, 'Failed to delete stored object');
    }
  }
  return { deleted, failed };
}

interface KnowledgeErasure {
  deleted: number;
  failed: number;
  backupObjectsDeleted: number;
  backupObjectsFailed: number;
  erasedKeys: string[];
}

const NO_KNOWLEDGE_ERASED: KnowledgeErasure = {
  deleted: 0,
  failed: 0,
  backupObjectsDeleted: 0,
  backupObjectsFailed: 0,
  erasedKeys: [],
};

/** How many live sources of this person's own projects use each stored file. */
const OWN_KNOWLEDGE_REFERENCES = `
  with own as (
    select k.storage_uri, count(*) filter (where k.deleted_at is null) as live
      from public.project_knowledge_files k
      join public.user_projects p on p.id = k.project_id
     where p.user_id = $1
       and k.storage_uri is not null
     group by k.storage_uri
  )`;

/**
 * A copy of a project shares its stored sources with the original. The ledger
 * counts every live use of a stored file, so a count above this person's own
 * means somebody else's project still needs it, whoever the ledger names.
 */
async function eraseUserKnowledgeObjects(userId: string): Promise<KnowledgeErasure> {
  const rows = await getNeonDb().query<{ storage_uri: string | null }>(
    `${OWN_KNOWLEDGE_REFERENCES}
     select own.storage_uri
       from own
       left join public.${KNOWLEDGE_LEDGER_TABLE} object
         on object.object_key = own.storage_uri and object.state = 'referenced'
      where object.reference_count is null
         or object.reference_count <= own.live`,
    [userId],
  );
  const untrackedLedgerKeys = await getNeonDb().query<{ object_key: string }>(
    `${OWN_KNOWLEDGE_REFERENCES}
     select ledger.object_key
       from public.${KNOWLEDGE_LEDGER_TABLE} ledger
       left join own on own.storage_uri = ledger.object_key
      where ledger.user_id = $1
        and not ledger.origin_known
        and ledger.state <> 'deleted'
        and ledger.object_key is not null
        and ledger.reference_count <= coalesce(own.live, 0)`,
    [userId],
  );

  const keys = new Set<string>();
  let unresolvedReferences = 0;
  for (const row of rows) {
    if (!row.storage_uri?.trim()) continue;
    const key = objectKeyFromStorageUri(row.storage_uri);
    if (key) keys.add(key);
    else unresolvedReferences++;
  }
  for (const row of untrackedLedgerKeys) keys.add(row.object_key);
  if (unresolvedReferences > 0) {
    logger.warn(
      { userId, count: unresolvedReferences },
      'Knowledge object references could not be resolved for erasure',
    );
  }
  const erasedKeys: string[] = [];
  const primary = await deleteObjectKeys([...keys], 'knowledge-file', {
    configured: isProjectKnowledgeObjectStorageConfigured,
    deleteKey: async (key) => {
      await deleteProjectKnowledgeObject(key);
      erasedKeys.push(key);
    },
  });
  const backup = await eraseBackupCopies(erasedKeys);
  const backupStillStored = new Set(backup.failedKeys);
  return {
    ...primary,
    failed: primary.failed + unresolvedReferences,
    backupObjectsDeleted: backup.deleted,
    backupObjectsFailed: backup.failedKeys.length,
    erasedKeys: erasedKeys.filter((key) => !backupStillStored.has(key)),
  };
}

/**
 * The cleanup dispatcher only takes ledger rows whose storage targets were
 * recorded (origin_known). A row 0419 backfilled has none, so nothing else ever
 * settles it: once this erasure has removed its bytes and the subject's projects
 * are gone, it is settled here and stripped of key, owner and workspace, as the
 * receipt function does for a dispatched row.
 */
async function settleUntrackedKnowledgeLedger(
  db: ReturnType<typeof getNeonDb>,
  userId: string,
  erasedKeys: readonly string[],
): Promise<void> {
  if (erasedKeys.length > 0) {
    await db.execute(
      `update public.${KNOWLEDGE_LEDGER_TABLE}
          set state = 'deleted', object_key = null, user_id = null, organization_id = null,
              targets = '{}'::jsonb, completed_at = now(), updated_at = now()
        where user_id = $1
          and not origin_known
          and state = 'queued'
          and reference_count = 0
          and object_key = any($2::text[])`,
      [userId, [...erasedKeys]],
    );
  }
  const [residual] = await db.query<{ unsettled: number }>(
    `select count(*)::int as unsettled
       from public.${KNOWLEDGE_LEDGER_TABLE}
      where user_id = $1
        and not origin_known
        and state <> 'deleted'`,
    [userId],
  );
  if ((residual?.unsettled ?? 0) > 0) {
    throw new Error(`${residual!.unsettled} untracked knowledge ledger rows are not settled`);
  }
}

/**
 * Every photo the account ever uploaded, not only the one on the profile: no row
 * records the earlier ones, and each stays readable at its public address.
 */
async function eraseUserAvatarObjects(
  userId: string,
): Promise<{ deleted: number; failed: number }> {
  const prefix = avatarKeyPrefix(userId);
  if (isObjectStorageConfigured() && prefix) {
    try {
      const swept = await deletePublicObjectsUnderPrefix(prefix);
      return { deleted: swept.deleted, failed: swept.supported ? swept.failed : 1 };
    } catch (error) {
      logger.warn({ kind: 'avatar', userId, error }, 'Stored avatars could not be listed');
      return { deleted: 0, failed: 1 };
    }
  }
  const rows = await getNeonDb().query<{ avatar_url: string | null }>(
    `select avatar_url from public.profiles where id = $1`,
    [userId],
  );

  const url = rows[0]?.avatar_url;
  const key = url ? ownAvatarObjectKey(userId, url) : null;
  return deleteObjectKeys(key ? [key] : [], 'avatar');
}

async function eraseUserFeedbackScreenshots(
  userId: string,
): Promise<{ deleted: number; failed: number }> {
  const rows = await getNeonDb().query<{ screenshot_key: string | null }>(
    `select metadata->>'screenshot_key' as screenshot_key
       from public.${FEEDBACK_TABLE}
      where user_id = $1
        and metadata->>'screenshot_key' is not null
      union
     select storage_key as screenshot_key
       from public.${FEEDBACK_SCREENSHOT_CLEANUP_TABLE}
      where user_id = $1`,
    [userId],
  );

  const keys = rows.map((row) => row.screenshot_key).filter((key): key is string => Boolean(key));
  return deleteObjectKeys(keys, 'feedback-screenshot', {
    configured: isPrivateObjectStorageConfigured,
    deleteKey: deletePrivateObject,
  });
}

/**
 * A person who left keeps the chats and files they made in the workspace, so a
 * hold on the whole workspace reaches them through those rows as well as through
 * a membership.
 */
async function isSubjectUnderLegalHold(userId: string): Promise<{ held: boolean; error?: string }> {
  try {
    const rows = await getNeonDb().query<{ held: boolean }>(
      `select exists (
         select 1
           from public.legal_holds hold
          where hold.released_at is null
            and (
              (hold.scope = 'member' and hold.subject_user_id = $1)
              or (
                hold.scope = 'custodian'
                and exists (
                  select 1
                    from public.legal_hold_custodians custodian
                   where custodian.hold_id = hold.id
                     and custodian.user_id = $1
                )
              )
              or (
                hold.scope = 'organization'
                and (
                  hold.organization_id in (
                    select organization_id
                      from public.organization_members
                     where user_id = $1
                  )
                  or ${organizationHoldReachesOwnerSql('hold', '$1')}
                )
              )
            )
       ) as held`,
      [userId],
    );
    return { held: rows[0]?.held === true };
  } catch (error) {
    // Fail closed: an unreadable hold set may be concealing an active hold, and
    // erasing under one destroys evidence that cannot be recovered.
    return { held: true, error: error instanceof Error ? error.message : String(error) };
  }
}

function heldReport(userId: string, error: string | undefined): AccountErasureReport {
  return {
    userId,
    mediaObjectsDeleted: 0,
    mediaObjectsFailed: 0,
    mediaRowsDeleted: 0,
    backupObjectsDeleted: 0,
    backupObjectsFailed: 0,
    knowledgeObjectsDeleted: 0,
    knowledgeObjectsFailed: 0,
    exportObjectsDeleted: 0,
    exportObjectsFailed: 0,
    avatarObjectsDeleted: 0,
    avatarObjectsFailed: 0,
    feedbackObjectsDeleted: 0,
    feedbackObjectsFailed: 0,
    cacheKeysDeleted: 0,
    cacheKeysFailed: 0,
    tables: {
      legal_holds: {
        deleted: false,
        retainedForRetry: true,
        error: error
          ? `Legal hold status could not be read, so nothing was erased: ${error}`
          : 'Subject is under an active legal hold; data preserved.',
      },
      [PROFILE_TABLE]: { deleted: false, retainedForRetry: true },
    },
    anonymized: {},
    complete: false,
    profileRetained: true,
  };
}

/**
 * The person's cloud computers go before their sandbox mappings: every home of
 * a `computer` agent they own (members' homes included, since the agent goes
 * with them; none while a shared agent still waits for its handover), then every
 * home of theirs on anyone's agent. A failure here does
 * not hold the erasure open: the mappings are deleted next, and the reclaim
 * sweep kills any unmapped home on its next run.
 */
async function destroyCloudComputersOf(
  db: ReturnType<typeof getNeonDb>,
  userId: string,
  agentsHandedOver: boolean,
): Promise<void> {
  try {
    const agents = agentsHandedOver
      ? await db.query<{ id: string }>(
          `select id from public.user_agents where user_id = $1 and environment = 'computer'`,
          [userId],
        )
      : [];
    for (const agent of agents) await destroyAgentHomesForAgent(agent.id);
    await destroyAgentHomesForUser(userId);
  } catch (error) {
    logger.error({ error, userId }, '[erasure] cloud computers not destroyed; reclaim follows');
  }
}

/**
 * The person's open live voice calls are ended at the provider and settled before their
 * `voice_sessions` rows go: a row deleted with its call open leaves nothing on our side that could
 * end the call or settle its reservation, so the tab would keep talking on the company's account.
 * Sessions are closed with the reason a conversation's deletion gives them (0435), since the
 * erasure deletes every conversation the sessions belong to, and a server close reason is what
 * keeps a failed provider end retried instead of assumed done. Returns whether any session is
 * still unfinished, which holds the rows, and so the account, open for the next run.
 */
async function finishVoiceSessionsOf(
  db: ReturnType<typeof getNeonDb>,
  userId: string,
): Promise<boolean> {
  try {
    await db.execute(
      `update public.voice_sessions
          set status = 'closed', close_reason = $2, closed_at = now(), last_seen_at = now()
        where user_id = $1 and status = 'active'`,
      [userId, VOICE_SESSION_ERASED_CLOSE_REASON],
    );
    const { reconcileVoiceSessions } =
      await import('@/app/api/voice/live/sessions/lib/voice-session-reconcile');
    const { voiceSessionSettlementBackend } =
      await import('@/app/api/voice/live/sessions/lib/voice-session-backend');
    await reconcileVoiceSessions({
      db,
      userId,
      claimOwner: true,
      backendModelFor: (record) => voiceSessionSettlementBackend(db, record),
    });
    const unfinished = await db.query<{ id: string }>(
      `select id from public.voice_sessions
        where user_id = $1 and (status = 'active' or provider_ended_at is null or settled_at is null)
        limit 1`,
      [userId],
    );
    return unfinished.length > 0;
  } catch (error) {
    logger.error(
      { error, userId },
      '[erasure] live voice sessions not finished; their rows stay for the next run',
    );
    return true;
  }
}

export async function eraseUserAccountData(
  userId: string,
  options: EraseUserAccountOptions = {},
): Promise<AccountErasureReport> {
  const db = getNeonDb();
  const legalHold = await isSubjectUnderLegalHold(userId);
  if (legalHold.held) {
    logger.warn(
      { userId, error: legalHold.error },
      'Account erasure declined: subject is under an active legal hold',
    );
    return heldReport(userId, legalHold.error);
  }
  const mediaGate = await sealAndCheckMediaJobsForErasure(userId, options.scope ?? 'account');
  if (mediaGate.blocked) {
    return {
      userId,
      mediaObjectsDeleted: 0,
      mediaObjectsFailed: 0,
      mediaRowsDeleted: 0,
      backupObjectsDeleted: 0,
      backupObjectsFailed: 0,
      knowledgeObjectsDeleted: 0,
      knowledgeObjectsFailed: 0,
      exportObjectsDeleted: 0,
      exportObjectsFailed: 0,
      avatarObjectsDeleted: 0,
      avatarObjectsFailed: 0,
      feedbackObjectsDeleted: 0,
      feedbackObjectsFailed: 0,
      cacheKeysDeleted: 0,
      cacheKeysFailed: 0,
      tables: {
        [mediaGate.blockedBy ?? VIDEO_JOB_TABLE]: {
          deleted: false,
          retainedForRetry: true,
          ...(mediaGate.error ? { error: mediaGate.error } : {}),
        },
        [PROFILE_TABLE]: { deleted: false, retainedForRetry: true },
      },
      anonymized: {},
      complete: false,
      profileRetained: true,
    };
  }
  try {
    // Chat files before media: a seal that commits meanwhile leaves a media row
    // this media erasure still finds; afterwards it finds no intake and cleans up.
    const chatFiles = await eraseChatFiles(db, { userId });
    const media = await eraseUserMedia(userId);
    const projectsHandedOver = await handOverSharedProjects(db, userId);
    const agentsHandedOver = await handOverSharedAgents(db, userId);
    const knowledge = projectsHandedOver
      ? await eraseUserKnowledgeObjects(userId)
      : NO_KNOWLEDGE_ERASED;
    const exportArchives = await eraseUserDataExportArchives(db, userId);
    const avatar = await eraseUserAvatarObjects(userId);
    const feedbackScreenshots = await eraseUserFeedbackScreenshots(userId);
    await destroyCloudComputersOf(db, userId, agentsHandedOver);
    const voiceSessionsUnfinished = await finishVoiceSessionsOf(db, userId);
    const cache = await deleteE2BSessionsForUser(userId);
    const tables: AccountErasureReport['tables'] = {};
    const anonymized: AccountErasureReport['anonymized'] = {};

    for (const { table, column } of EMAIL_SCOPED_USER_TABLES) {
      try {
        await deleteByProfileEmail(db, table, column, userId);
        recordTableOutcome(tables, table, { deleted: true });
      } catch (error) {
        recordTableOutcome(tables, table, {
          deleted: false,
          error: error instanceof Error ? error.message : String(error),
        });
        logger.error({ userId, table, error }, 'Account erasure failed to clear rows by address');
      }
    }
    await eraseConnectorResponseCache(db, userId);
    // Hand each connector credential back to its provider before the grant rows
    // go, as disconnect does. Best effort, so it never holds up the erasure.
    await revokeAllConnectorTokensAtProviders(userId).catch((error: unknown) => {
      logger.warn(
        { userId, error: error instanceof Error ? error.name : 'unknown' },
        'Account erasure could not revoke connector tokens upstream',
      );
    });
    await removeBankAccountsItem(userId).catch((error: unknown) => {
      logger.warn(
        { userId, error: error instanceof Error ? error.name : 'unknown' },
        'Account erasure could not end the Plaid item; its stored token is erased with the grants',
      );
    });

    for (const { table, column } of ANONYMIZED_USER_COLUMNS) {
      try {
        await anonymizeUserReference(db, table, column, userId);
        anonymized[table] = { updated: true };
      } catch (error) {
        anonymized[table] = {
          updated: false,
          error: error instanceof Error ? error.message : String(error),
        };
        logger.error({ userId, table, error }, 'Account erasure failed to anonymize table');
      }
    }

    for (const { table, column, alsoColumn, jsonKey, absentUntilMigrated } of USER_SCOPED_TABLES) {
      if (table === PROFILE_TABLE) continue;
      const chatFileTable = chatFileTableOutcome(chatFiles, table);
      if (chatFileTable !== undefined) {
        recordTableOutcome(tables, table, chatFileTable);
        continue;
      }
      if (SHARED_PROJECT_TABLES.has(table) && !projectsHandedOver) {
        tables[table] = { deleted: false, retainedForRetry: true };
        continue;
      }
      if (
        table === 'user_projects' &&
        (knowledge.failed > 0 || knowledge.backupObjectsFailed > 0)
      ) {
        tables[table] = { deleted: false, retainedForRetry: true };
        continue;
      }
      if (SHARED_AGENT_TABLES.has(table) && !agentsHandedOver) {
        tables[table] = { deleted: false, retainedForRetry: true };
        continue;
      }
      if (table === VOICE_SESSIONS_TABLE && voiceSessionsUnfinished) {
        tables[table] = { deleted: false, retainedForRetry: true };
        continue;
      }
      if (
        (table === FEEDBACK_TABLE || table === FEEDBACK_SCREENSHOT_CLEANUP_TABLE) &&
        feedbackScreenshots.failed > 0
      ) {
        tables[table] = { deleted: false, retainedForRetry: true };
        continue;
      }
      const retainExportJobs = table === 'background_jobs' && exportArchives.failed > 0;
      const target = jsonKey === undefined ? column : `${column} ->> '${jsonKey}'`;
      const subject =
        alsoColumn === undefined ? `${target} = $1` : `(${target} = $1 or ${alsoColumn} = $1)`;
      try {
        await db.execute(
          `delete from public.${table} where ${subject}${retainExportJobs ? ' and kind <> $2' : ''}`,
          retainExportJobs ? [userId, DATA_EXPORT_BUILD_ARCHIVE_JOB] : [userId],
        );
        recordTableOutcome(
          tables,
          table,
          retainExportJobs ? { deleted: false, retainedForRetry: true } : { deleted: true },
        );
      } catch (error) {
        // An ads table that is not there yet (the code shipped before migration 0469) holds
        // nothing of this person: it is disposed. Any other error still keeps the erasure open.
        if (absentUntilMigrated && isMissingRelation(error, table)) {
          recordTableOutcome(tables, table, { deleted: true });
          continue;
        }
        recordTableOutcome(tables, table, {
          deleted: false,
          error: error instanceof Error ? error.message : String(error),
        });
        logger.error({ userId, table, error }, 'Account erasure failed for table');
      }
    }

    if (tables['user_projects']?.deleted) {
      try {
        await settleUntrackedKnowledgeLedger(db, userId, knowledge.erasedKeys);
        anonymized[KNOWLEDGE_LEDGER_TABLE] = { updated: true };
      } catch (error) {
        anonymized[KNOWLEDGE_LEDGER_TABLE] = {
          updated: false,
          error: error instanceof Error ? error.message : String(error),
        };
        logger.error({ userId, error }, 'Account erasure failed to settle the knowledge ledger');
      }
    }

    const dataDisposed =
      media.mediaObjectsFailed === 0 &&
      media.backupObjectsFailed === 0 &&
      knowledge.failed === 0 &&
      knowledge.backupObjectsFailed === 0 &&
      exportArchives.failed === 0 &&
      avatar.failed === 0 &&
      feedbackScreenshots.failed === 0 &&
      cache.failed === 0 &&
      Object.values(tables).every((result) => result.deleted) &&
      Object.values(anonymized).every((result) => result.updated);

    let complete = dataDisposed;
    let profileRetained = true;
    if (dataDisposed && !options.retainProfile) {
      try {
        await eraseProfileRow(userId);
        tables[PROFILE_TABLE] = { deleted: true };
        profileRetained = false;
      } catch (error) {
        complete = false;
        tables[PROFILE_TABLE] = {
          deleted: false,
          error: error instanceof Error ? error.message : String(error),
        };
        logger.error({ userId, error }, 'Account erasure failed to delete the profile row');
      }
    } else {
      tables[PROFILE_TABLE] = { deleted: false, retainedForRetry: true };
    }

    return {
      userId,
      ...media,
      backupObjectsDeleted: media.backupObjectsDeleted + knowledge.backupObjectsDeleted,
      backupObjectsFailed: media.backupObjectsFailed + knowledge.backupObjectsFailed,
      knowledgeObjectsDeleted: knowledge.deleted,
      knowledgeObjectsFailed: knowledge.failed,
      exportObjectsDeleted: exportArchives.deleted,
      exportObjectsFailed: exportArchives.failed,
      avatarObjectsDeleted: avatar.deleted,
      avatarObjectsFailed: avatar.failed,
      feedbackObjectsDeleted: feedbackScreenshots.deleted,
      feedbackObjectsFailed: feedbackScreenshots.failed,
      cacheKeysDeleted: cache.deleted,
      cacheKeysFailed: cache.failed,
      tables,
      anonymized,
      complete,
      profileRetained,
    };
  } finally {
    if (mediaGate.dataFenceToken) {
      await releaseDataVideoErasureFence(userId, mediaGate.dataFenceToken);
    }
  }
}

export interface StripeBillingOwner {
  subscriptionReference: string | null;
  customerReference: string | null;
}

export async function readStripeBillingOwner(userId: string): Promise<StripeBillingOwner> {
  const db = getNeonDb();
  const row = await readBillingOwnerRow(db, userId);
  return {
    subscriptionReference: row?.stripe_subscription_id ?? null,
    customerReference: await resolveBillingCustomerId(db, userId, row),
  };
}

export async function eraseProfileRow(userId: string): Promise<void> {
  const db = getNeonDb();
  await db.execute(`delete from public.${PROFILE_TABLE} where id = $1`, [userId]);
}

export interface ErasureTombstoneResult {
  recorded: boolean;
  error?: string;
}

export async function openErasureTombstone(userId: string): Promise<ErasureTombstoneResult> {
  const db = getNeonDb();
  try {
    await db.execute(
      `insert into public.${TOMBSTONE_TABLE} (user_id)
       values ($1)
       on conflict (user_id) do update
          set last_swept_at = now()`,
      [userId],
    );
    return { recorded: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ userId, error: message }, 'Failed to record the erasure tombstone');
    return { recorded: false, error: message };
  }
}

/**
 * A resweep only moves an existing tombstone. Creating one here would let a
 * stray job manufacture the record the tombstone fence trusts as proof that
 * this subject was erased.
 */
export async function advanceErasureTombstone(userId: string): Promise<ErasureTombstoneResult> {
  const db = getNeonDb();
  try {
    const advanced = await db.query<{ user_id: string }>(
      `update public.${TOMBSTONE_TABLE}
          set last_swept_at = now()
        where user_id = $1
        returning user_id`,
      [userId],
    );
    if (advanced[0]) return { recorded: true };
    return { recorded: false, error: 'No erasure tombstone records this subject' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ userId, error: message }, 'Failed to advance the erasure tombstone');
    return { recorded: false, error: message };
  }
}

export async function closeErasureTombstone(userId: string): Promise<ErasureTombstoneResult> {
  const db = getNeonDb();
  try {
    await db.execute(
      `update public.${TOMBSTONE_TABLE}
          set erased_at = now()
        where user_id = $1
          and erased_at is null`,
      [userId],
    );
    return { recorded: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ userId, error: message }, 'Failed to settle the erasure tombstone');
    return { recorded: false, error: message };
  }
}
