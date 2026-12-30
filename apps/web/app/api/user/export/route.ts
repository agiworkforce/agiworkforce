import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { isMissingRelation } from '@/lib/ads/missing-relation';
import {
  getSecurityHeaders,
  getCorsHeaders,
  handleCorsPreflightRequest,
  withCorsRoute,
} from '@/lib/cors';
import { getClerkAuthUser } from '@/lib/api-auth';
import { readPrimaryEmailState } from '@/lib/auth/email-confirmation';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  BILLING_INVOICE_PAGE_LIMIT,
  readUserBillingInvoicePage,
} from '@/lib/services/billing-invoice-service';
import { getManagedUsageSummary } from '@/lib/services/managed-usage-summary-service';
import { recordAuditEvent } from '@/lib/security-audit';
import { authenticatedMediaUrl } from '@/lib/server/media-storage';
import { readRestrictedUserExportSections } from '@/lib/server/restricted-user-export-reader';
import { BETA_INVITE_EXPORT_SECTION } from '@/lib/server/beta-invite-export-section';
import { requestDataExportArchive } from '@/lib/server/data-export-archive';
import { requireExportDownloadSignIn } from '@/lib/server/data-export-access';
import { chatFileSchemaReady } from '@/lib/server/chat-file-intake/schema';
import { conversationContinuationSchemaReady } from '@/app/api/llm/v1/chat/completions/lib/conversation-continuation';
import { requireCsrfToken } from '@/lib/csrf';
import type {
  DataExportArchiveResponse,
  DataExportCompleteness,
  DataExportCompletenessStatus,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';
import { publicOrigin } from '@/lib/server/public-origin';

async function handleExportUserData(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'user-data-export');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const { userId, email, surfaceClass } = await getClerkAuthUser(request);
    // The archive request below stays open to a device token: `agi export-data` asks for one, and
    // the person downloads it in the browser.
    requireExportDownloadSignIn(surfaceClass);
    const serviceDb = getNeonDb();
    const scopedDbFor = (organizationId: string | null): DatabaseAdapter =>
      createClaimedUserScopedDb(serviceDb, { userId, organizationId });

    logger.info(
      {
        userId,
        action: 'gdpr_data_export_requested',
      },
      'User requested GDPR data export',
    );

    const exportData = await collectUserData(
      { id: userId, email },
      scopedDbFor,
      serviceDb,
      exportOrigin(request),
    );

    await recordAuditEvent({
      userId,
      eventType: 'data_exported',
      request,
      detail: {
        resourceType: 'user_data',
        source: 'gdpr_portability_export',
        count: Object.keys(exportData).length,
      },
    });

    return createExportResponse(request, userId, exportData);
  } catch (error) {
    logger.error(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      'Error in GET /api/user/export',
    );
    throw error;
  }
}

const timestampSchema = z
  .union([z.string().min(1), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString() : value));
const nullableTimestampSchema = timestampSchema.nullable();
// bigint and numeric arrive from Postgres as text; a bare z.number() would
// skip every row that carries one.
const numericSchema = z.union([z.number(), z.string()]);
const nullableNumericSchema = numericSchema.nullable();

const profileExportSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  terms_version: z.string().nullable(),
  terms_accepted_at: nullableTimestampSchema,
  terms_accepted_surface: z.string().nullable(),
  privacy_notice_version: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const subscriptionExportSchema = z.object({
  id: z.string(),
  plan_tier: z.string(),
  status: z.string(),
  current_period_start: nullableTimestampSchema,
  current_period_end: nullableTimestampSchema,
  cancel_at_period_end: z.boolean().nullable(),
  canceled_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const topUpPurchaseExportSchema = z.object({
  id: z.string(),
  created_at: timestampSchema,
});

const emailPreferencesExportSchema = z.object({
  email: z.string(),
  marketing_emails: z.boolean(),
  product_updates: z.boolean(),
  security_alerts: z.boolean(),
  weekly_digest: z.boolean(),
  unsubscribed_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const organizationMemberExportSchema = z.object({
  organization_id: z.string(),
  role: z.string(),
  provisioning_source: z.string().nullable(),
  provisioned_at: nullableTimestampSchema,
  joined_at: timestampSchema,
});

const organizationExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const betaRedemptionExportSchema = z.object({
  id: z.string(),
  invite_id: z.string(),
  redeemed_at: timestampSchema,
  surface: z.string().nullable(),
  source: z.string().nullable(),
});

const deviceAuthorizationExportSchema = z.object({
  id: z.string(),
  device_id: z.string(),
  device_name: z.string().nullable(),
  device_type: z.string().nullable(),
  status: z.string(),
  expires_at: timestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const desktopDeviceExportSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  platform: z.string().nullable(),
  version: z.string().nullable(),
  last_seen_at: nullableTimestampSchema,
  registered_at: timestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const mobileIntentTokenExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  install_id: z.string(),
  capability: z.string(),
  created_at: timestampSchema,
  last_used_at: timestampSchema.nullable(),
  revoked_at: timestampSchema.nullable(),
});

const deviceRegistrationExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  surface: z.string(),
  name: z.string().nullable(),
  os: z.string(),
  os_version: z.string().nullable(),
  architecture: z.string().nullable(),
  app_version: z.string().nullable(),
  shell: z.string().nullable(),
  browser_available: z.boolean(),
  computer_use_available: z.boolean(),
  local_models_available: z.boolean(),
  local_mcp_available: z.boolean(),
  remote_enabled: z.boolean(),
  last_seen_at: timestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const deviceInstallationExportSchema = z.object({
  id: z.string(),
  device_id: z.string(),
  surface: z.string(),
  app_version: z.string().nullable(),
  installed_at: timestampSchema,
  last_seen_at: timestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const referralMadeExportSchema = z.object({
  id: z.string(),
  referral_code: z.string(),
  referred_email: z.string().nullable(),
  status: z.string(),
  reward_type: z.string().nullable(),
  reward_amount: nullableNumericSchema,
  reward_issued_at: nullableTimestampSchema,
  hold_until: nullableTimestampSchema,
  clawed_back_at: nullableTimestampSchema,
  blocked_reason: z.string().nullable(),
  created_at: timestampSchema,
});

const referralReceivedExportSchema = z.object({
  id: z.string(),
  referral_code: z.string(),
  status: z.string(),
  clawed_back_at: nullableTimestampSchema,
  blocked_reason: z.string().nullable(),
  created_at: timestampSchema,
});

const referralCodeExportSchema = z.object({
  code: z.string(),
  created_at: timestampSchema,
});

const expiringCreditPurchaseExportSchema = z.object({
  id: z.string(),
  purchase_country: z.string(),
  purchased_microusd: numericSchema,
  remaining_microusd: numericSchema,
  expires_at: timestampSchema,
  reminded_at: nullableTimestampSchema,
  expired_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const bonusCreditGrantExportSchema = z.object({
  id: z.string(),
  source: z.string(),
  credits_granted: numericSchema,
  credits_remaining: numericSchema,
  expires_at: timestampSchema,
  revoked_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const usageLimitPromotionGrantExportSchema = z.object({
  id: z.string(),
  promotion_id: z.string(),
  granted_at: timestampSchema,
  expires_at: timestampSchema,
  applied_at: nullableTimestampSchema,
});

const cloudWaitlistExportSchema = z.object({
  id: z.string(),
  email: z.string(),
  country: z.string().nullable(),
  device_model: z.string().nullable(),
  device_tier: z.string().nullable(),
  created_at: timestampSchema,
  notified_at: nullableTimestampSchema,
});

const connectorCallEventExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  connector_id: z.string(),
  tool_name: z.string(),
  outcome: z.string(),
  duration_ms: z.number().nullable(),
  surface: z.string().nullable(),
  occurred_at: timestampSchema,
});

const mobileDeviceExportSchema = z.object({
  id: z.string(),
  platform: z.string().nullable(),
  name: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const syncDataExportSchema = z.object({
  id: z.string(),
  device_id: z.string(),
  sync_type: z.string(),
  data: z.unknown().nullable(),
  created_at: timestampSchema,
});

const conversationExportSchema = z.object({
  id: z.string(),
  title: z.string(),
  model: z.string().nullable(),
  project_id: z.string().nullable(),
  pinned: z.boolean(),
  // The unsent composer text (0219). It is the subject's own words held on
  // their row, so an export that omitted it would show every message they sent
  // and none of the one they were still writing.
  draft: z.string().nullable(),
  instructions: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  deleted_at: nullableTimestampSchema,
});

const conversationContinuationExportSchema = z.object({
  conversation_id: z.string(),
  continued_from_conversation_id: z.string().nullable(),
  continuation_summary: z.string().nullable(),
});

const messageExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  role: z.string(),
  content: z.string(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  created_at: timestampSchema,
});

const projectExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  instructions: z.string().nullable(),
  color: z.string().nullable(),
  is_archived: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  deleted_at: nullableTimestampSchema,
});

const projectKnowledgeFileExportSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  file_name: z.string(),
  mime_type: z.string().nullable(),
  byte_count: z.number().int().nonnegative(),
  checksum_sha256: z.string().nullable(),
  summary: z.string().nullable(),
  source_surface: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const externalResourceReferenceExportSchema = z.object({
  id: z.string(),
  kind: z.string(),
  provider: z.string(),
  uri: z.string(),
  external_id: z.string().nullable(),
  title: z.string().nullable(),
  version: z.string().nullable(),
  version_kind: z.string().nullable(),
  access: z.string(),
  connector_id: z.string().nullable(),
  account_key: z.string().nullable(),
  first_seen_at: timestampSchema,
  last_seen_at: timestampSchema,
});

/**
 * Metadata, not bytes. The export is a JSON download and inlining media would
 * make it unusable. `storage_url` is an object-storage key, or a public address
 * on rows stored before uploads moved to the private bucket, so each row is
 * served with a `download_url` on the account's authenticated media route, and
 * `export_metadata.media_downloads` states what that link needs and whether it
 * expires.
 */
const mediaAssetExportSchema = z.object({
  id: z.string(),
  kind: z.string(),
  mime_type: z.string(),
  byte_size: z.number().int().nonnegative().nullable(),
  storage_url: z.string(),
  prompt: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  source_surface: z.string().nullable(),
  // Why a file the subject uploaded is absent from their Library (0218): it
  // arrived in a temporary chat and is retired with that chat.
  temporary_chat: z.boolean(),
  created_at: timestampSchema,
  deleted_at: timestampSchema.nullable(),
});

const memoryExportSchema = z.object({
  id: z.string(),
  content: z.string(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  is_deleted: z.boolean(),
  // Which agent a memory belongs to; null is account memory.
  agent_id: z.string().nullable().default(null),
  agent_name: z.string().nullable().default(null),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const artifactExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  message_id: z.string().nullable(),
  title: z.string().nullable(),
  artifact_type: z.string(),
  language: z.string().nullable(),
  content: z.string(),
  current_version: z.number().int().positive(),
  pinned: z.boolean(),
  tags: z.array(z.string()),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  deleted_at: nullableTimestampSchema,
});

const artifactVersionExportSchema = z.object({
  artifact_id: z.string(),
  version: z.number().int().positive(),
  content: z.string(),
  change_description: z.string().nullable(),
  content_hash: z.string().nullable(),
  created_at: timestampSchema,
});

const userSettingsExportSchema = z.object({
  settings: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userConnectorExportSchema = z.object({
  id: z.string(),
  connector_id: z.string(),
  auth_type: z.string(),
  is_active: z.boolean(),
  connected_at: timestampSchema,
  updated_at: timestampSchema,
});

const userCustomConnectorExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  transport: z.string(),
  short_id: z.string(),
  sign_in_required: z.boolean(),
  oauth_client_id: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userSkillExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  body: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userSkillFileExportSchema = z.object({
  id: z.string(),
  skill_id: z.string(),
  path: z.string(),
  content: z.string(),
  byte_size: z.number().int().nonnegative(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userShortcutExportSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  sort_order: z.number().int(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const scheduledTaskExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  project_id: z.string().nullable(),
  schedule_type: z.string(),
  cron_expression: z.string().nullable(),
  execute_at: nullableTimestampSchema,
  interval_ms: nullableNumericSchema,
  timezone: z.string(),
  is_enabled: z.boolean(),
  expires_at: nullableTimestampSchema,
  max_executions: z.number().int().nullable(),
  execution_count: z.number().int(),
  action_type: z.string(),
  action_config: z.unknown().nullable(),
  prompt: z.string().nullable(),
  model: z.string().nullable(),
  status: z.string(),
  last_executed_at: nullableTimestampSchema,
  next_execution_at: nullableTimestampSchema,
  last_error: z.string().nullable(),
  metadata: z.unknown().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const scheduledTaskShareExportSchema = z.object({
  id: z.string(),
  task_id: z.string().nullable(),
  snapshot: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  revoked_at: nullableTimestampSchema,
});

const supportTicketExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  subject: z.string(),
  message: z.string(),
  status: z.string(),
  priority: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  resolved_at: nullableTimestampSchema,
});

const supportTicketReplyExportSchema = z.object({
  id: z.string(),
  ticket_id: z.string(),
  message: z.string(),
  is_staff: z.boolean(),
  created_at: timestampSchema,
});

const feedbackExportSchema = z.object({
  id: z.string(),
  subject: z.string().nullable(),
  message: z.string(),
  metadata: z.unknown().nullable(),
  created_at: timestampSchema,
});

const notificationExportSchema = z.object({
  id: z.string(),
  title: z.string(),
  message: z.string(),
  type: z.string(),
  link: z.string().nullable(),
  is_read: z.boolean(),
  created_at: timestampSchema,
});

const messageBookmarkExportSchema = z.object({
  id: z.string(),
  message_id: z.string(),
  note: z.string().nullable(),
  created_at: timestampSchema,
});

const messageReactionExportSchema = z.object({
  id: z.string(),
  message_id: z.string(),
  emoji: z.string(),
  created_at: timestampSchema,
});

const conversationTagExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  tag: z.string(),
  confidence: nullableNumericSchema,
  classified_at: timestampSchema,
});

const chatFolderExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  sort_order: z.number().int(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const researchReportExportSchema = z.object({
  id: z.string(),
  request_id: z.string(),
  conversation_id: z.string().nullable(),
  query: z.string(),
  title: z.string(),
  summary: z.string(),
  content: z.string(),
  citations: z.unknown(),
  steps: z.unknown(),
  key_findings: z.unknown(),
  status: z.string(),
  sources_consulted: z.number().int().nonnegative(),
  duration_ms: z.number().int().nullable(),
  error: z.string().nullable(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
  settled_cost_microusd: nullableNumericSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
  completed_at: nullableTimestampSchema,
});

const publishedArtifactExportSchema = z.object({
  id: z.string(),
  artifact_id: z.string(),
  conversation_id: z.string().nullable(),
  title: z.string(),
  kind: z.string(),
  language: z.string().nullable(),
  content: z.string(),
  visibility: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const publishedArtifactStorageExportSchema = z.object({
  published_artifact_id: z.string(),
  storage_key: z.string(),
  value: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const consentRecordExportSchema = z.object({
  id: z.string(),
  subject_email_sha256: z.string().nullable(),
  purpose: z.string(),
  granted: z.boolean(),
  notice_version: z.string(),
  surface: z.string(),
  recorded_at: timestampSchema,
});

const dataRightsRequestExportSchema = z.object({
  id: z.string(),
  reference: z.string(),
  contact_email: z.string(),
  request_type: z.string(),
  details: z.string().nullable(),
  status: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  resolved_at: nullableTimestampSchema,
});

const searchHistoryExportSchema = z.object({
  id: z.string(),
  query: z.string(),
  result_count: z.number().int().nullable(),
  created_at: timestampSchema,
});

const apiKeyExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  key_prefix: z.string(),
  scopes: z.array(z.string()),
  project_id: z.string().nullable(),
  last_used_at: nullableTimestampSchema,
  expires_at: nullableTimestampSchema,
  revoked_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const developerWebhookEndpointExportSchema = z.object({
  id: z.string(),
  url: z.string(),
  description: z.string().nullable(),
  event_types: z.array(z.string()),
  enabled: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const developerWebhookDeliveryExportSchema = z.object({
  id: z.string(),
  endpoint_id: z.string(),
  event_id: z.string(),
  event_type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: z.string(),
  attempts: z.number(),
  response_status: z.number().nullable(),
  error: z.string().nullable(),
  redelivery_of: z.string().nullable(),
  last_attempt_at: nullableTimestampSchema,
  delivered_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const developerProjectExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  monthly_credit_limit: nullableNumericSchema,
  archived_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const accountSecurityEnrollmentExportSchema = z.object({
  enrolled_at: nullableTimestampSchema,
  recovery_started_at: nullableTimestampSchema,
  recovery_unlocks_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const accountSecurityCredentialExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  device_type: z.string(),
  backed_up: z.boolean(),
  transports: z.array(z.string()),
  created_at: timestampSchema,
  last_used_at: nullableTimestampSchema,
});

const securityAuditLogExportSchema = z.object({
  id: z.string(),
  event_type: z.string(),
  severity: z.string(),
  ip_address: z.string().nullable(),
  user_agent: z.string().nullable(),
  endpoint: z.string().nullable(),
  created_at: timestampSchema,
});

export type ExportCompletenessStatus = DataExportCompletenessStatus;

export type ExportCompleteness = DataExportCompleteness;

/**
 * Row cap for the two highest-cardinality sections. An uncapped read of either
 * can make the download itself unusable, so they are capped and the cap is
 * declared in `truncated_sections` rather than left to look like the whole
 * history.
 */
const EXPORT_ROW_LIMIT = 1000;

const EXPORT_RETRY_INSTRUCTION =
  'Request the export again for unavailable sections. Skipped rows were present but could not be exported in this format. Truncated sections contain only a limited subset of their rows; repeating this bounded export does not retrieve the omitted rows.';

class ExportCompletenessLedger {
  private readonly unavailable = new Set<string>();
  private readonly skipped = new Map<string, number>();
  private readonly truncated = new Map<string, number>();

  sectionUnavailable(section: string): void {
    this.unavailable.add(section);
  }

  rowSkipped(section: string): void {
    this.skipped.set(section, (this.skipped.get(section) ?? 0) + 1);
  }

  /**
   * A capped section that came back full. Recording it keeps the export from
   * claiming 'complete' while it holds only the most recent rows, the one claim
   * an access request must not make loosely.
   */
  sectionTruncated(section: string, limit: number): void {
    this.truncated.set(section, limit);
  }

  summary(): ExportCompleteness {
    const unavailableSections = [...this.unavailable].sort();
    const skippedRows = [...this.skipped.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([section, count]) => ({ section, count }));
    const truncatedSections = [...this.truncated.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([section, limit]) => ({ section, limit }));
    return {
      status:
        unavailableSections.length === 0 &&
        skippedRows.length === 0 &&
        truncatedSections.length === 0
          ? 'complete'
          : 'partial',
      unavailable_sections: unavailableSections,
      skipped_rows: skippedRows,
      truncated_sections: truncatedSections,
      retry: EXPORT_RETRY_INSTRUCTION,
    };
  }
}

async function queryExportRows<T>(params: {
  db: DatabaseAdapter;
  sql: string;
  values: unknown[];
  schema: z.ZodType<T>;
  section: string;
  userId: string;
  ledger: ExportCompletenessLedger;
  rowLimit?: number;
  /**
   * The section's table arrives with a migration that may not be applied where this code runs: a
   * missing table holds nothing of the person, so the section is empty, not unavailable. Only the
   * sections that set this are read that way; any other error is still an unavailable section.
   */
  absentUntilMigrated?: boolean;
}): Promise<T[]> {
  const { db, sql, values, schema, section, userId, ledger, rowLimit, absentUntilMigrated } =
    params;
  try {
    const rows = await db.query<unknown>(sql, values);
    if (rowLimit !== undefined && rows.length >= rowLimit) {
      ledger.sectionTruncated(section, rowLimit);
    }
    const parsedRows: T[] = [];
    for (const row of rows) {
      const parsed = schema.safeParse(row);
      if (parsed.success) {
        parsedRows.push(parsed.data);
      } else {
        ledger.rowSkipped(section);
        logger.warn({ userId, section }, 'Skipping invalid row in user data export');
      }
    }
    return parsedRows;
  } catch (error) {
    // A table that is not there yet (the ads tables before migration 0469, the council tables before
    // 0507) holds none of this person's data: the section is empty, not unavailable. Any other error still is.
    if (absentUntilMigrated && isMissingRelation(error, section)) return [];
    ledger.sectionUnavailable(section);
    logger.warn({ error, userId, section }, 'User data export section unavailable');
    return [];
  }
}

/**
 * Tenant-scoped tables answer `app_row_is_visible(user_id, organization_id)`,
 * which matches the session's workspace exactly, so one connection bound to the
 * personal scope returns only the rows that carry no organization. A member's
 * workspace conversations, projects, files and memories are the bulk of what
 * Article 20 asks for, so the export reads each of those sections once per
 * workspace the user belongs to and concatenates the results.
 */
async function queryExportRowsAcrossWorkspaces<T>(params: {
  scopedDbFor: (organizationId: string | null) => DatabaseAdapter;
  workspaces: readonly (string | null)[];
  sql: string;
  values: unknown[];
  schema: z.ZodType<T>;
  section: string;
  userId: string;
  ledger: ExportCompletenessLedger;
  rowLimit?: number;
  absentUntilMigrated?: boolean;
}): Promise<T[]> {
  const { scopedDbFor, workspaces, ...query } = params;
  const collected: T[] = [];
  for (const organizationId of workspaces) {
    collected.push(...(await queryExportRows({ db: scopedDbFor(organizationId), ...query })));
  }
  return collected;
}

const gatewayConversationExportSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  model: z.string().nullable(),
  is_archived: z.boolean(),
  is_deleted: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const gatewayChatMessageExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string().nullable(),
  desktop_id: z.string().nullable(),
  role: z.string(),
  content: z.string(),
  source: z.string(),
  model: z.string().nullable(),
  metadata: z.unknown(),
  created_at: timestampSchema,
});

const eventTriggerExportSchema = z.object({
  id: z.string(),
  task_id: z.string(),
  name: z.string(),
  source: z.string(),
  event_types: z.array(z.string()),
  source_account: z.string().nullable(),
  conditions: z.unknown().nullable(),
  debounce_seconds: z.number(),
  max_attempts: z.number(),
  is_enabled: z.boolean(),
  verification_status: z.string(),
  verified_at: timestampSchema.nullable(),
  last_fired_at: timestampSchema.nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const eventTriggerDeliveryExportSchema = z.object({
  id: z.string(),
  trigger_id: z.string(),
  source: z.string(),
  event_type: z.string(),
  delivery_id: z.string(),
  outcome: z.string(),
  detail: z.string().nullable(),
  run_id: z.string().nullable(),
  received_at: timestampSchema,
});

const conversationBranchExportSchema = z.object({
  id: z.string(),
  source_conversation_id: z.string(),
  target_conversation_id: z.string(),
  branch_point_message_id: z.string().nullable(),
  request_id: z.string().nullable(),
  created_at: timestampSchema,
});

const sharedConversationExportSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  messages_json: z.string(),
  expires_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const sharedSessionExportSchema = z.object({
  id: z.string(),
  title: z.string(),
  model_id: z.string().nullable(),
  provider: z.string().nullable(),
  messages: z.unknown(),
  total_messages: z.number().int(),
  visibility: z.string(),
  expires_at: timestampSchema,
  created_at: timestampSchema,
});

const cloudAgentRunExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  request_id: z.string(),
  conversation_id: z.string().nullable(),
  origin_surface: z.string(),
  work_mode: z.string(),
  state: z.string(),
  provider: z.string(),
  model: z.string(),
  workflow_run_id: z.string().nullable(),
  settled_usage: z.unknown(),
  cancellation_requested_at: nullableTimestampSchema,
  completed_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

// A task's result is the person's own content and follows the conversation it belongs
// to: exported with the answers built from it, a result read from Google included and
// flagged google_user_data, and left out with that conversation's messages when the chat
// was temporary. Polling bookkeeping (poll counters, next poll time, interval, lifetime)
// is the server's own scheduling and says nothing about the person, so it stays out.
const mcpBackgroundTaskExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  connector_id: z.string(),
  tool_name: z.string(),
  task_id: z.string(),
  status: z.string(),
  status_message: z.string().nullable(),
  result_text: z.string().nullable(),
  result_is_error: z.boolean(),
  error_text: z.string().nullable(),
  google_user_data: z.boolean(),
  cancel_requested_at: nullableTimestampSchema,
  delivered_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const cloudCodeSessionExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  request_id: z.string(),
  title: z.string(),
  repository_url: z.string().nullable(),
  repository_branch: z.string().nullable(),
  base_branch: z.string().nullable(),
  working_branch: z.string().nullable(),
  pull_request_url: z.string().nullable(),
  pull_request_number: z.number().int().nullable(),
  network_access: z.string(),
  state: z.string(),
  workspace_path: z.string(),
  runtime_id: z.string().nullable(),
  last_error: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
  closed_at: nullableTimestampSchema,
  archived_at: nullableTimestampSchema,
});

const cloudCodeEnvironmentExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  request_id: z.string(),
  name: z.string(),
  network_access: z.string(),
  extra_hosts: z.array(z.string()),
  allow_package_managers: z.boolean(),
  setup_script: z.string(),
  env_var_names: z.array(z.string()),
  is_default: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const videoGenerationJobExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  asset_id: z.string().nullable(),
  provider: z.string(),
  model: z.string(),
  prompt: z.string(),
  duration_secs: z.number().int(),
  resolution: z.string(),
  aspect_ratio: z.string(),
  generate_audio: z.boolean(),
  source_surface: z.string(),
  status: z.string(),
  progress: z.number().int().nullable(),
  public_error: z.string().nullable(),
  provider_started_at: nullableTimestampSchema,
  cancel_requested_at: nullableTimestampSchema,
  terminal_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

// The lease token, idempotency key, request hash and claim token are live
// capabilities over a paid job, and the microUSD columns are cost accounting,
// not subject content; the same columns are withheld from the video section.
const imageGenerationJobExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  provider: z.string(),
  model: z.string(),
  operation: z.string(),
  prompt: z.string(),
  plan: z.unknown(),
  source_image_sha256: z.string().nullable(),
  mask_image_sha256: z.string().nullable(),
  image_count: z.number().int(),
  source_surface: z.string(),
  status: z.string(),
  attempts: z.number().int(),
  max_attempts: z.number().int(),
  retryable: z.boolean(),
  public_error: z.string().nullable(),
  cancel_requested_at: nullableTimestampSchema,
  terminal_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

// What a person asked a council, how they set it up and what its agents wrote. The council's own
// machinery (leases, input hashes, holds on money) is left out, and so is one that ran in a chat
// that was temporary.
const councilExportSchema = z.object({
  run_id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  user_message_id: z.string().nullable(),
  assistant_message_id: z.string().nullable(),
  continued_from_run_id: z.string().nullable(),
  objective: z.string(),
  context_text: z.string(),
  instructions_text: z.string(),
  config: z.unknown(),
  plan: z.unknown().nullable(),
  stage: z.string(),
  round: z.number().int(),
  plan_approved_at: nullableTimestampSchema,
  disagreements: z.unknown(),
  checks: z.unknown(),
  limitations: z.unknown(),
  answer: z.string().nullable(),
  outcome: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const councilTaskExportSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  agent_name: z.string(),
  agent_role: z.string(),
  agent_instructions: z.string(),
  agent_responsibility: z.string(),
  model: z.string(),
  kind: z.string(),
  stage: z.string(),
  round: z.number().int(),
  team: z.string().nullable(),
  title: z.string(),
  assignment: z.string(),
  status: z.string(),
  attempt: z.number().int(),
  output: z.string(),
  structured: z.unknown().nullable(),
  sources: z.unknown(),
  note: z.string().nullable(),
  tools_used: z.array(z.string()),
  started_at: nullableTimestampSchema,
  completed_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const councilMessageExportSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  kind: z.string(),
  author: z.string(),
  from_agent: z.string().nullable(),
  to_agent: z.string().nullable(),
  team: z.string().nullable(),
  task_id: z.string().nullable(),
  body: z.string(),
  created_at: timestampSchema,
});

const councilArtifactExportSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  agent_name: z.string(),
  task_id: z.string(),
  name: z.string(),
  version: z.number().int(),
  content: z.string(),
  created_at: timestampSchema,
});

const councilPresetExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  name: z.string(),
  config: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const workPlanExportSchema = z.object({
  id: z.string(),
  run_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  objective: z.string(),
  constraints: z.string().nullable(),
  deliverable: z.string().nullable(),
  version: numericSchema,
  status: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const workPlanStepExportSchema = z.object({
  plan_id: z.string(),
  step_id: z.string(),
  step_order: z.number().int(),
  description: z.string(),
  status: z.string(),
  depends_on: z.array(z.string()),
  started_at: nullableTimestampSchema,
  ended_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

// (plan_id, version) is the revision's own identity; the bigserial surrogate
// says nothing the subject asked for.
const workPlanRevisionExportSchema = z.object({
  plan_id: z.string(),
  version: numericSchema,
  revised_by: z.string(),
  operations: z.unknown(),
  snapshot: z.unknown(),
  created_at: timestampSchema,
});

const pluginInstallationExportSchema = z.object({
  id: z.string(),
  plugin_id: z.string(),
  installed_version: z.string(),
  enabled: z.boolean(),
  enabled_skills: z.unknown(),
  custom_example_prompts: z.unknown(),
  installed_at: timestampSchema,
  updated_at: timestampSchema,
});

const pluginMarketplaceSourceExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.string(),
  repository_url: z.string(),
  ref: z.string().nullable(),
  status: z.string(),
  last_error: z.string().nullable(),
  content_hash: z.string().nullable(),
  last_synced_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const pluginMarketplaceInstallationExportSchema = z.object({
  id: z.string(),
  entry_id: z.string(),
  installed_version: z.string(),
  enabled: z.boolean(),
  enabled_skills: z.unknown(),
  custom_example_prompts: z.unknown(),
  installed_at: timestampSchema,
  updated_at: timestampSchema,
});

const organizationPluginMemberExportSchema = z.object({
  plugin_id: z.string(),
  organization_id: z.string(),
  installed: z.boolean(),
  enabled: z.boolean(),
  enabled_skills: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const pluginSubmissionExportSchema = z.object({
  id: z.string(),
  plugin_key: z.string(),
  name: z.string(),
  description: z.string(),
  version: z.string(),
  category: z.string().nullable(),
  skills: z.unknown(),
  publisher_name: z.string(),
  status: z.string(),
  review_note: z.string().nullable(),
  reviewed_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const pluginSubmissionFileExportSchema = z.object({
  id: z.string(),
  submission_id: z.string(),
  path: z.string(),
  content: z.string(),
  byte_size: z.number().int().nonnegative(),
  created_at: timestampSchema,
});

const pluginSubmissionInstallExportSchema = z.object({
  submission_id: z.string(),
  enabled: z.boolean(),
  enabled_skills: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const agentToolExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: z.string(),
  integration_type: z.string(),
  invocation_pattern: z.string(),
  parameters: z.unknown(),
  is_active: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const agentApprovalRequestExportSchema = z.object({
  id: z.string(),
  desktop_id: z.string(),
  agent_id: z.string().nullable(),
  tool_name: z.string(),
  tool_args: z.unknown(),
  status: z.string(),
  denial_reason: z.string().nullable(),
  created_at: timestampSchema,
  resolved_at: nullableTimestampSchema,
});

const agentToolExecutionExportSchema = z.object({
  id: z.string(),
  tool_id: z.string(),
  parameters: z.unknown(),
  result: z.unknown(),
  success: z.boolean(),
  error_message: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  created_at: timestampSchema,
});

const connectorToolPermissionExportSchema = z.object({
  id: z.string(),
  connector_id: z.string(),
  tool_name: z.string(),
  level: z.string(),
  destructive: z.boolean(),
  updated_at: timestampSchema,
});

const connectorToolSessionGrantExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  connector_id: z.string(),
  tool_name: z.string(),
  trust_boundary: z.string(),
  destructive: z.boolean(),
  risk_tier: z.string(),
  created_at: timestampSchema,
});

const mcpTaskBindingExportSchema = z.object({
  connector_id: z.string(),
  task_id: z.string(),
  expires_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const messagingConnectionExportSchema = z.object({
  id: z.string(),
  platform: z.string(),
  is_active: z.boolean(),
  connected_at: timestampSchema,
  updated_at: timestampSchema,
});

const githubInstallationExportSchema = z.object({
  id: z.string(),
  installation_id: nullableNumericSchema,
  account_login: z.string(),
  account_type: z.string(),
  pr_review_enabled: z.boolean(),
  review_model: z.string().nullable(),
  verified_repositories: z.array(z.string()).nullable(),
  writable_repositories: z.array(z.string()).nullable(),
  linked_github_user_id: nullableNumericSchema,
  linked_github_login: z.string().nullable(),
  ownership_verified_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const slackAccountLinkExportSchema = z.object({
  id: z.string(),
  team_id: z.string(),
  team_name: z.string(),
  slack_user_id: z.string(),
  slack_user_name: z.string().nullable(),
  organization_id: z.string().nullable(),
  created_at: timestampSchema,
});

const slackAssistantRunExportSchema = z.object({
  id: z.string(),
  team_id: z.string().nullable(),
  channel_id: z.string(),
  surface: z.string(),
  mode: z.string(),
  status: z.string(),
  model: z.string().nullable(),
  error: z.string().nullable(),
  created_at: timestampSchema,
  completed_at: nullableTimestampSchema,
});

const featureFlagExportSchema = z.object({
  id: z.string(),
  flag_name: z.string(),
  enabled: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const waitlistExportSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  plan: z.string().nullable(),
  billing_interval: z.string().nullable(),
  source: z.string().nullable(),
  status: z.string().nullable(),
  joined_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: nullableTimestampSchema,
});

const cloudManagedWaitlistExportSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  email_prefix: z.string().nullable(),
  source: z.string(),
  joined_at: timestampSchema,
  updated_at: timestampSchema,
});

const betaApplicationExportSchema = z.object({
  id: z.string(),
  email: z.string(),
  full_name: z.string(),
  role: z.string(),
  company: z.string().nullable(),
  surfaces: z.array(z.string()),
  use_case: z.string().nullable(),
  discord_handle: z.string().nullable(),
  status: z.string(),
  source: z.string().nullable(),
  metadata: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const supportActionProposalExportSchema = z.object({
  id: z.string(),
  action_id: z.string(),
  params: z.unknown(),
  surface: z.string(),
  conversation_ref: z.string().nullable(),
  outcome: z.string(),
  expires_at: timestampSchema,
  consumed_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const usageEventExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  event_type: z.string(),
  quantity: z.number().int().nullable(),
  created_at: timestampSchema,
});

const billingRefundRequestExportSchema = z.object({
  id: z.string(),
  charge_id: z.string(),
  charge_kind: z.string(),
  charge_amount_cents: numericSchema,
  charge_currency: z.string(),
  charge_created_at: timestampSchema,
  reason: z.string(),
  details: z.string().nullable(),
  statutory_withdrawal: z.boolean(),
  billing_country: z.string().nullable(),
  assessment: z.string(),
  assessed_refund_cents: numericSchema.nullable(),
  status: z.string(),
  refund_amount_cents: numericSchema.nullable(),
  decision_note: z.string().nullable(),
  decided_at: nullableTimestampSchema,
  created_at: timestampSchema,
});

const billingDisputeExportSchema = z.object({
  id: z.string(),
  charge_id: z.string(),
  amount_cents: numericSchema,
  currency: z.string(),
  reason: z.string().nullable(),
  stripe_status: z.string(),
  outcome: z.string(),
  opened_at: timestampSchema,
  closed_at: nullableTimestampSchema,
  restored_at: nullableTimestampSchema,
});

const autoReloadSettingsExportSchema = z.object({
  enabled: z.boolean(),
  threshold_credits: numericSchema,
  amount_usd: numericSchema,
  last_attempt_at: nullableTimestampSchema,
  last_failure_at: nullableTimestampSchema,
  last_failure_reason: z.string().nullable(),
  consent_version: z.string().nullable(),
  consent_accepted_at: nullableTimestampSchema,
  consent_amount_usd: nullableNumericSchema,
  consent_threshold_credits: nullableNumericSchema,
  consent_card_brand: z.string().nullable(),
  consent_card_last4: z.string().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const bankAccountItemExportSchema = z.object({
  id: z.string(),
  plaid_item_id: z.string().nullable(),
  institution_name: z.string().nullable(),
  excluded_account_ids: z.array(z.string()),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const studySessionExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  topic: z.string(),
  mode: z.string(),
  level: z.string(),
  started_at: timestampSchema,
  ended_at: nullableTimestampSchema,
});

const notebookRunExportSchema = z.object({
  id: z.string(),
  session_id: z.string(),
  run_id: z.string(),
  cell_id: z.string(),
  cell_index: z.number(),
  language: z.string(),
  code: z.string(),
  network_access: z.string(),
  from_top: z.boolean(),
  ok: z.boolean(),
  error: z.string().nullable(),
  started_at: timestampSchema,
  finished_at: timestampSchema,
});

const voiceSessionExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string(),
  provider: z.string(),
  provider_session_id: z.string(),
  model_id: z.string(),
  surface: z.string(),
  voice: z.string(),
  language: z.string().nullable(),
  pace: numericSchema,
  active_tools: z.unknown(),
  last_turn_id: z.string().nullable(),
  status: z.string(),
  close_reason: z.string().nullable(),
  started_at: timestampSchema,
  last_seen_at: timestampSchema,
  closed_at: nullableTimestampSchema,
});

const automationAuditEventExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  run_id: z.string(),
  device_id: z.string().nullable(),
  surface: z.string(),
  action: z.string(),
  target: z.string().nullable(),
  session_kind: z.string().nullable(),
  profile_id: z.string().nullable(),
  status: z.string(),
  reason: z.string(),
  verified: z.boolean(),
  verification_check: z.string().nullable(),
  verification_passed: z.boolean().nullable(),
  started_at: timestampSchema,
  settled_at: timestampSchema,
  duration_ms: z.number().int(),
  client_event_id: z.string(),
  created_at: timestampSchema,
});

const accountCompromiseResponseExportSchema = z.object({
  id: z.string(),
  trigger: z.string(),
  sessions_revoked: z.number(),
  sessions_failed: z.number(),
  opened_at: timestampSchema,
  resolved_at: nullableTimestampSchema,
});

const artifactCommentExportSchema = z.object({
  id: z.string(),
  artifact_id: z.string(),
  parent_id: z.string().nullable(),
  anchor: z.unknown(),
  body: z.string(),
  author: z.string(),
  resolved_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const studioLibraryItemExportSchema = z.object({
  id: z.string(),
  kind: z.string(),
  name: z.string(),
  payload: z.unknown(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userAgentExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  icon: z.string(),
  accent_color: z.string(),
  instructions: z.string(),
  output_examples: z.string(),
  conversation_starters: z.array(z.string()),
  model: z.string().nullable(),
  web_search: z.boolean(),
  code_execution: z.boolean(),
  image_generation: z.boolean(),
  connector_ids: z.array(z.string()).nullable(),
  skill_names: z.array(z.string()).nullable(),
  effort: z.string().nullable(),
  allowed_web_domains: z.array(z.string()),
  blocked_web_domains: z.array(z.string()),
  daily_turn_limit: z.number().int().nullable(),
  status: z.string(),
  visibility: z.string(),
  kind: z.string(),
  template_id: z.string().nullable(),
  approval_policy: z.string().nullable(),
  environment: z.string(),
  published_version: z.number().int().nullable(),
  paused_at: nullableTimestampSchema,
  retired_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const userAgentThreadExportSchema = z.object({
  agent_id: z.string(),
  conversation_id: z.string(),
  notify_level: z.string(),
  memory_enabled: z.boolean(),
  uses_account_memory: z.boolean(),
  computer_rules: z.record(z.string(), z.string()),
  last_seen_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const adTurnFactExportSchema = z.object({
  message_id: z.string(),
  conversation_id: z.string(),
  surface: z.string(),
  plan_tier: z.string().nullable(),
  task_type: z.string().nullable(),
  workspace_turn: z.boolean().nullable(),
  temporary_chat: z.boolean().nullable(),
  work_mode: z.boolean().nullable(),
  agent_turn: z.boolean().nullable(),
  cloud_host: z.boolean().nullable(),
  research_mode: z.boolean().nullable(),
  cloud_run: z.boolean().nullable(),
  tool_used: z.boolean().nullable(),
  sources_cited: z.boolean().nullable(),
  google_user_data: z.boolean().nullable(),
  untrusted_context: z.boolean().nullable(),
  attachments_present: z.boolean().nullable(),
  large_file_turn: z.boolean().nullable(),
  project_sources_present: z.boolean().nullable(),
  health_space: z.boolean().nullable(),
  memory_in_context: z.boolean().nullable(),
  memory_cited: z.boolean().nullable(),
  past_chats_cited: z.boolean().nullable(),
  sensitive_context: z.boolean().nullable(),
  zero_data_retention_only: z.boolean().nullable(),
  no_training_only: z.boolean().nullable(),
  served_provider: z.string().nullable(),
  created_at: timestampSchema,
});

const adDecisionExportSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  message_id: z.string(),
  arm: z.string(),
  outcome: z.string(),
  reason: z.string(),
  topic: z.string().nullable(),
  provider: z.string().nullable(),
  ad_id: z.string().nullable(),
  ad_advertiser: z.string().nullable(),
  ad_title: z.string().nullable(),
  latency_ms: z.number().int().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const adEventExportSchema = z.object({
  id: z.string(),
  decision_id: z.string(),
  type: z.string(),
  report_reason: z.string().nullable(),
  created_at: timestampSchema,
});

const adPreferenceExportSchema = z.object({
  hidden_ad_ids: z.array(z.string()),
  hidden_topics: z.array(z.string()),
  updated_at: timestampSchema,
});

const userAgentFileExportSchema = z.object({
  id: z.string(),
  agent_id: z.string(),
  name: z.string(),
  mime_type: z.string(),
  content: z.string(),
  byte_size: z.number().int().nonnegative(),
  created_at: timestampSchema,
});

const agentSharedWithYouExportSchema = z.object({
  agent_id: z.string(),
  created_at: timestampSchema,
});

const developerPromptExportSchema = z.object({
  id: z.string(),
  name: z.string(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const developerPromptVersionExportSchema = z.object({
  id: z.string(),
  prompt_id: z.string(),
  version: z.number().int(),
  system_prompt: z.string(),
  template: z.string(),
  model: z.string(),
  temperature: nullableNumericSchema,
  note: z.string().nullable(),
  created_at: timestampSchema,
});

const developerEvalCaseExportSchema = z.object({
  id: z.string(),
  prompt_id: z.string(),
  variables: z.unknown(),
  expected_output: z.string().nullable(),
  position: z.number().int(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const developerEvalRunExportSchema = z.object({
  id: z.string(),
  prompt_id: z.string(),
  version: z.number().int(),
  check_kind: z.string(),
  case_count: z.number().int(),
  created_at: timestampSchema,
});

const developerEvalRunCaseExportSchema = z.object({
  run_id: z.string(),
  case_id: z.string(),
  position: z.number().int(),
  variables: z.unknown(),
  expected_output: z.string().nullable(),
});

const developerEvalResultExportSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  case_id: z.string().nullable(),
  rendered_input: z.string(),
  output: z.string().nullable(),
  error: z.string().nullable(),
  expected_output: z.string().nullable(),
  latency_ms: z.number().int().nullable(),
  passed: z.boolean().nullable(),
  grade: z.number().int().nullable(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const liveArtifactExportSchema = z.object({
  artifact_id: z.string(),
  conversation_id: z.string(),
  message_id: z.string(),
  connectors: z.array(z.string()),
  allowed_tools: z.array(z.string()),
  refresh_policy: z.string(),
  last_refreshed_at: nullableTimestampSchema,
  readiness: z.string(),
  missing_connectors: z.array(z.string()),
  checked_at: nullableTimestampSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const personalSpendLimitExportSchema = z.object({
  monthly_cap_microusd: numericSchema,
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const connectorAccountStateExportSchema = z.object({
  connector_id: z.string(),
  enabled: z.boolean(),
  created_at: timestampSchema,
  updated_at: timestampSchema,
});

const chatFileIntakeExportSchema = z.object({
  id: z.string(),
  organization_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  temporary_chat: z.boolean(),
  file_name: z.string(),
  mime_type: z.string(),
  byte_count: numericSchema,
  declared_sha256: z.string(),
  state: z.string(),
  refusal_code: z.string().nullable(),
  failure_code: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  media_asset_id: z.string().nullable(),
  created_at: timestampSchema,
  state_changed_at: timestampSchema,
  updated_at: timestampSchema,
});

const ADDITIONAL_EXPORT_SECTIONS: ReadonlyArray<{
  section: string;
  table: string;
  sql: string;
  schema: z.ZodType<unknown>;
  rowLimit?: number;
  acrossWorkspaces?: boolean;
  requiresChatFileSchema?: boolean;
  /** See `queryExportRows`: set on the ads and council sections only. */
  absentUntilMigrated?: true;
}> = [
  // Two roles, two sections. Each one carries what this person supplied or was
  // given, and never the other party's account id.
  {
    section: 'account_security',
    table: 'account_security_enrollments',
    sql: `select enrolled_at, recovery_started_at, recovery_unlocks_at, created_at, updated_at
          from account_security_enrollments
          where user_id = $1`,
    schema: accountSecurityEnrollmentExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'account_security_sign_in_methods',
    table: 'account_security_credentials',
    sql: `select id, name, device_type, backed_up, transports, created_at, last_used_at
          from account_security_credentials
          where user_id = $1
          order by created_at asc`,
    schema: accountSecurityCredentialExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'developer_webhook_deliveries',
    table: 'developer_webhook_deliveries',
    sql: `select id, endpoint_id, event_id, event_type, payload, status, attempts, response_status,
                 error, redelivery_of, last_attempt_at, delivered_at, created_at
          from developer_webhook_deliveries
          where user_id = $1
          order by created_at asc`,
    schema: developerWebhookDeliveryExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'referrals_made',
    table: 'referrals',
    sql: `select id, referral_code, referred_email, status, reward_type, reward_amount,
                 reward_issued_at, hold_until, clawed_back_at, blocked_reason, created_at
          from referrals
          where referrer_id = $1
          order by created_at asc`,
    schema: referralMadeExportSchema,
  },
  {
    section: 'referral_received',
    table: 'referrals',
    sql: `select id, referral_code, status, clawed_back_at, blocked_reason, created_at
          from referrals
          where referred_user_id = $1
          order by created_at asc`,
    schema: referralReceivedExportSchema,
  },
  {
    section: 'referral_code',
    table: 'referral_codes',
    sql: `select code, created_at
          from referral_codes
          where user_id = $1`,
    schema: referralCodeExportSchema,
  },
  {
    section: 'bonus_credit_grants',
    table: 'bonus_credit_grants',
    sql: `select id, source, credits_granted, credits_remaining, expires_at, revoked_at, created_at
          from bonus_credit_grants
          where user_id = $1
          order by created_at asc`,
    schema: bonusCreditGrantExportSchema,
  },
  {
    section: 'usage_limit_promotion_grants',
    table: 'usage_limit_promotion_grants',
    sql: `select id, promotion_id, granted_at, expires_at, applied_at
          from usage_limit_promotion_grants
          where user_id = $1
          order by granted_at asc`,
    schema: usageLimitPromotionGrantExportSchema,
  },
  {
    section: 'published_app_saved_data',
    table: 'published_artifact_storage',
    sql: `select published_artifact_id, storage_key, value, created_at, updated_at
          from published_artifact_storage
          where owner_user_id = $1
          order by published_artifact_id asc, storage_key asc`,
    schema: publishedArtifactStorageExportSchema,
  },
  {
    section: 'expiring_credit_purchases',
    table: 'expiring_credit_purchases',
    sql: `select id, purchase_country, purchased_microusd, remaining_microusd, expires_at,
                 reminded_at, expired_at, created_at
          from expiring_credit_purchases
          where user_id = $1
          order by created_at asc`,
    schema: expiringCreditPurchaseExportSchema,
  },
  {
    section: 'cloud_waitlist',
    table: 'cloud_waitlist',
    sql: `select id, email, country, device_model, device_tier, created_at, notified_at
          from cloud_waitlist
          where lower(email) in (
            select lower(email) from profiles where id = $1 and email is not null
          )
          order by created_at asc`,
    schema: cloudWaitlistExportSchema,
  },
  {
    section: 'gateway_conversations',
    table: 'conversations',
    sql: `select id, title, model, is_archived, is_deleted, created_at, updated_at
          from conversations
          where user_id = $1
          order by created_at asc`,
    schema: gatewayConversationExportSchema,
  },
  {
    section: 'gateway_chat_messages',
    table: 'chat_messages',
    sql: `select id, conversation_id, desktop_id, role, content, source, model, metadata, created_at
          from chat_messages
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: gatewayChatMessageExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'event_triggers',
    table: 'event_triggers',
    sql: `select id, task_id, name, source, event_types, source_account, conditions,
                 debounce_seconds, max_attempts, is_enabled, verification_status, verified_at,
                 last_fired_at, created_at, updated_at
          from event_triggers
          where user_id = $1
          order by created_at asc`,
    schema: eventTriggerExportSchema,
  },
  {
    section: 'event_trigger_deliveries',
    table: 'event_trigger_events',
    sql: `select id, trigger_id, source, event_type, delivery_id, outcome, detail, run_id,
                 received_at
          from event_trigger_events
          where user_id = $1
          order by received_at desc
          limit 1000`,
    schema: eventTriggerDeliveryExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'conversation_branches',
    table: 'conversation_branches',
    sql: `select id, source_conversation_id, target_conversation_id, branch_point_message_id,
                 request_id, created_at
          from conversation_branches
          where user_id = $1
          order by created_at asc`,
    schema: conversationBranchExportSchema,
  },
  {
    section: 'shared_conversations',
    table: 'shared_conversations',
    sql: `select id, title, messages_json, expires_at, created_at
          from shared_conversations
          where user_id = $1
          order by created_at asc`,
    schema: sharedConversationExportSchema,
  },
  {
    section: 'shared_sessions',
    table: 'shared_sessions',
    sql: `select id, title, model_id, provider, messages, total_messages, visibility,
                 expires_at, created_at
          from shared_sessions
          where owner_id = $1
          order by created_at asc`,
    schema: sharedSessionExportSchema,
  },
  {
    section: 'cloud_agent_runs',
    table: 'cloud_agent_runs',
    sql: `select id, organization_id, request_id, conversation_id, origin_surface, work_mode,
                 state, provider, model, workflow_run_id, settled_usage,
                 cancellation_requested_at, completed_at, created_at, updated_at
          from cloud_agent_runs
          where user_id = $1
          order by created_at asc`,
    schema: cloudAgentRunExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'cloud_code_sessions',
    table: 'cloud_code_sessions',
    sql: `select id, organization_id, request_id, title, repository_url, repository_branch,
                 base_branch, working_branch, pull_request_url, pull_request_number,
                 network_access, state, workspace_path, runtime_id, last_error,
                 created_at, updated_at, closed_at, archived_at
          from cloud_code_sessions
          where user_id = $1
          order by created_at asc`,
    schema: cloudCodeSessionExportSchema,
    acrossWorkspaces: true,
  },
  // `env_vars_encrypted` is withheld: it holds the variable values sealed at
  // rest, which are the secrets a session authenticates with, and a secret in
  // this file stays valid wherever the file goes. The variable names are
  // exported so the person can see what they stored.
  {
    section: 'cloud_code_environments',
    table: 'cloud_code_environments',
    sql: `select id, organization_id, request_id, name, network_access, extra_hosts,
                 allow_package_managers, setup_script, env_var_names, is_default,
                 created_at, updated_at
          from cloud_code_environments
          where user_id = $1
          order by created_at asc`,
    schema: cloudCodeEnvironmentExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'mcp_background_tasks',
    table: 'mcp_background_tasks',
    sql: `select t.id, t.organization_id, t.conversation_id, t.connector_id, t.tool_name,
                 t.task_id, t.status, t.status_message, t.result_text, t.result_is_error,
                 t.error_text, t.google_user_data, t.cancel_requested_at, t.delivered_at,
                 t.created_at, t.updated_at
          from mcp_background_tasks t
          left join web_conversations c on c.id = t.conversation_id
          where t.user_id = $1 and (c.id is null or c.is_temporary = false)
          order by t.created_at asc`,
    schema: mcpBackgroundTaskExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'video_generation_jobs',
    table: 'video_generation_jobs',
    sql: `select id, organization_id, conversation_id, asset_id, provider, model, prompt,
                 duration_secs, resolution, aspect_ratio, generate_audio, source_surface,
                 status, progress, public_error, provider_started_at, cancel_requested_at,
                 terminal_at, created_at, updated_at
          from video_generation_jobs
          where user_id = $1
          order by created_at asc`,
    schema: videoGenerationJobExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'image_generation_jobs',
    table: 'image_generation_jobs',
    sql: `select id, organization_id, conversation_id, provider, model, operation, prompt,
                 plan, source_image_sha256, mask_image_sha256, image_count, source_surface,
                 status, attempts, max_attempts, retryable, public_error,
                 cancel_requested_at, terminal_at, created_at, updated_at
          from image_generation_jobs
          where user_id = $1
          order by created_at asc`,
    schema: imageGenerationJobExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'work_plans',
    table: 'work_plans',
    sql: `select id, run_id, conversation_id, objective, constraints, deliverable,
                 version, status, created_at, updated_at
          from work_plans
          where user_id = $1
          order by created_at asc`,
    schema: workPlanExportSchema,
  },
  {
    section: 'work_plan_steps',
    table: 'work_plan_steps',
    sql: `select plan_id, step_id, step_order, description, status, depends_on,
                 started_at, ended_at, created_at, updated_at
          from work_plan_steps
          where user_id = $1
          order by plan_id asc, step_order asc`,
    schema: workPlanStepExportSchema,
  },
  {
    section: 'work_plan_revisions',
    table: 'work_plan_revisions',
    sql: `select plan_id, version, revised_by, operations, snapshot, created_at
          from work_plan_revisions
          where user_id = $1
          order by plan_id asc, version asc`,
    schema: workPlanRevisionExportSchema,
  },
  {
    section: 'councils',
    table: 'councils',
    sql: `select k.run_id, r.organization_id, r.conversation_id, k.user_message_id,
                 k.assistant_message_id, k.continued_from_run_id, k.objective, k.context_text,
                 k.instructions_text, k.config, k.plan, k.stage, k.round, k.plan_approved_at, k.disagreements,
                 k.checks, k.limitations, k.answer, k.outcome, k.created_at, k.updated_at
          from councils k
          join cloud_agent_runs r on r.id = k.run_id and r.user_id = k.user_id
          left join web_conversations c on c.id = r.conversation_id
          where k.user_id = $1 and (c.id is null or c.is_temporary = false)
          order by k.created_at asc`,
    schema: councilExportSchema,
    acrossWorkspaces: true,
    absentUntilMigrated: true,
  },
  {
    section: 'council_tasks',
    table: 'council_tasks',
    sql: `select t.id, t.run_id, a.name as agent_name, a.role as agent_role,
                 a.instructions as agent_instructions, a.responsibility as agent_responsibility,
                 a.model, t.kind, t.stage, t.round, t.team, t.title, t.assignment, t.status,
                 t.attempt, t.output, t.structured, t.sources, t.note, t.tools_used,
                 t.started_at, t.completed_at, t.created_at, t.updated_at
          from council_tasks t
          join council_agents a on a.run_id = t.run_id and a.id = t.agent_id
          join cloud_agent_runs r on r.id = t.run_id and r.user_id = t.user_id
          left join web_conversations c on c.id = r.conversation_id
          where t.user_id = $1 and (c.id is null or c.is_temporary = false)
          order by t.run_id asc, t.created_at asc, t.id asc`,
    schema: councilTaskExportSchema,
    acrossWorkspaces: true,
    absentUntilMigrated: true,
  },
  {
    section: 'council_messages',
    table: 'council_messages',
    sql: `select m.id, m.run_id, m.kind, m.author, sender.name as from_agent,
                 reader.name as to_agent, m.team, m.task_id, m.body, m.created_at
          from council_messages m
          left join council_agents sender
                 on sender.run_id = m.run_id and sender.id = m.from_agent_id
          left join council_agents reader
                 on reader.run_id = m.run_id and reader.id = m.to_agent_id
          join cloud_agent_runs r on r.id = m.run_id and r.user_id = m.user_id
          left join web_conversations c on c.id = r.conversation_id
          where m.user_id = $1 and (c.id is null or c.is_temporary = false)
          order by m.run_id asc, m.created_at asc, m.id asc`,
    schema: councilMessageExportSchema,
    acrossWorkspaces: true,
    absentUntilMigrated: true,
  },
  {
    section: 'council_artifacts',
    table: 'council_artifacts',
    sql: `select f.id, f.run_id, a.name as agent_name, f.task_id, f.name, f.version, f.content,
                 f.created_at
          from council_artifacts f
          join council_agents a on a.run_id = f.run_id and a.id = f.agent_id
          join cloud_agent_runs r on r.id = f.run_id and r.user_id = f.user_id
          left join web_conversations c on c.id = r.conversation_id
          where f.user_id = $1 and (c.id is null or c.is_temporary = false)
          order by f.run_id asc, f.name asc, f.version asc`,
    schema: councilArtifactExportSchema,
    acrossWorkspaces: true,
    absentUntilMigrated: true,
  },
  {
    section: 'council_presets',
    table: 'council_presets',
    sql: `select id, organization_id, name, config, created_at, updated_at
          from council_presets
          where user_id = $1
          order by created_at asc`,
    schema: councilPresetExportSchema,
    acrossWorkspaces: true,
    absentUntilMigrated: true,
  },
  {
    section: 'plugin_installations',
    table: 'plugin_installations',
    sql: `select id, plugin_id, installed_version, enabled, enabled_skills,
                 custom_example_prompts, installed_at, updated_at
          from plugin_installations
          where user_id = $1
          order by installed_at asc`,
    schema: pluginInstallationExportSchema,
  },
  {
    section: 'plugin_marketplace_sources',
    table: 'plugin_marketplace_sources',
    sql: `select id, name, kind, repository_url, ref, status, last_error, content_hash,
                 last_synced_at, created_at, updated_at
          from plugin_marketplace_sources
          where user_id = $1
          order by created_at asc`,
    schema: pluginMarketplaceSourceExportSchema,
  },
  {
    section: 'plugin_marketplace_installations',
    table: 'plugin_marketplace_installations',
    sql: `select id, entry_id, installed_version, enabled, enabled_skills,
                 custom_example_prompts, installed_at, updated_at
          from plugin_marketplace_installations
          where user_id = $1
          order by installed_at asc`,
    schema: pluginMarketplaceInstallationExportSchema,
  },
  {
    section: 'organization_plugin_members',
    table: 'organization_plugin_members',
    sql: `select plugin_id, organization_id, installed, enabled, enabled_skills,
                 created_at, updated_at
          from organization_plugin_members
          where user_id = $1
          order by created_at asc`,
    schema: organizationPluginMemberExportSchema,
  },
  {
    section: 'plugin_submissions',
    table: 'plugin_submissions',
    sql: `select id, plugin_key, name, description, version, category, skills,
                 publisher_name, status, review_note, reviewed_at, created_at, updated_at
          from plugin_submissions
          where user_id = $1
          order by created_at asc`,
    schema: pluginSubmissionExportSchema,
  },
  {
    section: 'plugin_submission_files',
    table: 'plugin_submission_files',
    sql: `select id, submission_id, path, content, byte_size, created_at
          from plugin_submission_files
          where user_id = $1
          order by submission_id asc, path asc`,
    schema: pluginSubmissionFileExportSchema,
  },
  {
    section: 'plugin_submission_installs',
    table: 'plugin_submission_installs',
    sql: `select submission_id, enabled, enabled_skills, created_at, updated_at
          from plugin_submission_installs
          where user_id = $1
          order by created_at asc`,
    schema: pluginSubmissionInstallExportSchema,
  },
  {
    section: 'agent_tools',
    table: 'agent_tools',
    sql: `select id, name, description, type, integration_type, invocation_pattern,
                 parameters, is_active, created_at, updated_at
          from agent_tools
          where user_id = $1
          order by created_at asc`,
    schema: agentToolExportSchema,
  },
  {
    section: 'agent_approval_requests',
    table: 'agent_approval_requests',
    sql: `select id, desktop_id, agent_id, tool_name, tool_args, status, denial_reason,
                 created_at, resolved_at
          from agent_approval_requests
          where user_id = $1
          order by created_at asc`,
    schema: agentApprovalRequestExportSchema,
  },
  {
    section: 'agent_tool_executions',
    table: 'agent_tool_executions',
    sql: `select id, tool_id, parameters, result, success, error_message, duration_ms, created_at
          from agent_tool_executions
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: agentToolExecutionExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'connector_tool_permissions',
    table: 'connector_tool_permissions',
    sql: `select id, connector_id, tool_name, level, destructive, updated_at
          from connector_tool_permissions
          where user_id = $1
          order by connector_id asc, tool_name asc`,
    schema: connectorToolPermissionExportSchema,
  },
  {
    section: 'connector_tool_session_grants',
    table: 'connector_tool_session_grants',
    sql: `select id, conversation_id, connector_id, tool_name, trust_boundary, destructive, risk_tier, created_at
          from connector_tool_session_grants
          where user_id = $1
          order by created_at asc`,
    schema: connectorToolSessionGrantExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'mcp_task_bindings',
    table: 'mcp_task_bindings',
    sql: `select connector_id, task_id, expires_at, created_at
          from mcp_task_bindings
          where user_id = $1
          order by created_at asc`,
    schema: mcpTaskBindingExportSchema,
  },
  {
    section: 'messaging_connections',
    table: 'messaging_connections',
    sql: `select id, platform, is_active, connected_at, updated_at
          from messaging_connections
          where user_id = $1
          order by connected_at asc`,
    schema: messagingConnectionExportSchema,
  },
  {
    section: 'github_installations',
    table: 'github_installations',
    sql: `select id, installation_id, account_login, account_type, pr_review_enabled,
                 review_model, verified_repositories, writable_repositories, linked_github_user_id,
                 linked_github_login, ownership_verified_at, created_at
          from github_installations
          where user_id = $1
          order by created_at asc`,
    schema: githubInstallationExportSchema,
  },
  {
    section: 'slack_account_links',
    table: 'slack_account_links',
    sql: `select link.id, installation.team_id, installation.team_name, link.slack_user_id,
                 link.slack_user_name, link.organization_id, link.created_at
          from slack_account_links as link
          join slack_installations as installation on installation.id = link.installation_id
          where link.user_id = $1
          order by link.created_at asc`,
    schema: slackAccountLinkExportSchema,
  },
  {
    section: 'slack_assistant_runs',
    table: 'slack_assistant_runs',
    sql: `select run.id, installation.team_id, run.channel_id, run.surface, run.mode, run.status,
                 run.model, run.error, run.created_at, run.completed_at
          from slack_assistant_runs as run
          left join slack_installations as installation on installation.id = run.installation_id
          where run.user_id = $1
          order by run.created_at desc
          limit 1000`,
    schema: slackAssistantRunExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'feature_flags',
    table: 'feature_flags',
    sql: `select id, flag_name, enabled, created_at, updated_at
          from feature_flags
          where user_id = $1
          order by flag_name asc`,
    schema: featureFlagExportSchema,
  },
  {
    section: 'waitlist',
    table: 'waitlist',
    sql: `select id, email, plan, billing_interval, source, status, joined_at,
                 created_at, updated_at
          from waitlist
          where user_id = $1
          order by created_at asc`,
    schema: waitlistExportSchema,
  },
  {
    section: 'cloud_managed_waitlist',
    table: 'cloud_managed_waitlist',
    sql: `select id, email, email_prefix, source, joined_at, updated_at
          from cloud_managed_waitlist
          where user_id = $1
          order by joined_at asc`,
    schema: cloudManagedWaitlistExportSchema,
  },
  {
    section: 'beta_applications',
    table: 'beta_applications',
    sql: `select id, email, full_name, role, company, surfaces, use_case, discord_handle,
                 status, source, metadata, created_at, updated_at
          from beta_applications
          where user_id = $1
          order by created_at asc`,
    schema: betaApplicationExportSchema,
  },
  {
    section: 'support_action_proposals',
    table: 'support_action_proposals',
    sql: `select id, action_id, params, surface, conversation_ref, outcome, expires_at,
                 consumed_at, created_at
          from support_action_proposals
          where user_id = $1
          order by created_at asc`,
    schema: supportActionProposalExportSchema,
  },
  {
    section: 'usage_events',
    table: 'usage_events',
    sql: `select id, organization_id, event_type, quantity, created_at
          from usage_events
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: usageEventExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
    acrossWorkspaces: true,
  },
  {
    section: 'billing_refund_requests',
    table: 'billing_refund_requests',
    sql: `select id, charge_id, charge_kind, charge_amount_cents, charge_currency,
                 charge_created_at, reason, details, statutory_withdrawal, billing_country,
                 assessment, assessed_refund_cents, status, refund_amount_cents, decision_note,
                 decided_at, created_at
          from billing_refund_requests
          where user_id = $1`,
    schema: billingRefundRequestExportSchema,
  },
  {
    section: 'billing_disputes',
    table: 'billing_disputes',
    sql: `select id, charge_id, amount_cents, currency, reason, stripe_status, outcome,
                 opened_at, closed_at, restored_at
          from billing_disputes
          where user_id = $1`,
    schema: billingDisputeExportSchema,
  },
  {
    section: 'auto_reload_settings',
    table: 'auto_reload_settings',
    sql: `select enabled, threshold_credits, amount_usd, last_attempt_at, last_failure_at,
                 last_failure_reason, consent_version, consent_accepted_at, consent_amount_usd,
                 consent_threshold_credits, consent_card_brand, consent_card_last4,
                 created_at, updated_at
          from auto_reload_settings
          where user_id = $1`,
    schema: autoReloadSettingsExportSchema,
  },
  {
    section: 'bank_account_items',
    table: 'bank_account_items',
    sql: `select id, plaid_item_id, institution_name, excluded_account_ids, created_at, updated_at
          from bank_account_items
          where user_id = $1
          order by created_at asc`,
    schema: bankAccountItemExportSchema,
  },
  {
    section: 'study_sessions',
    table: 'study_sessions',
    sql: `select id, conversation_id, topic, mode, level, started_at, ended_at
          from study_sessions
          where user_id = $1
          order by started_at asc`,
    schema: studySessionExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'notebook_runs',
    table: 'notebook_runs',
    sql: `select id, session_id, run_id, cell_id, cell_index, language, code,
                 network_access, from_top, ok, error, started_at, finished_at
          from notebook_runs
          where user_id = $1
          order by started_at desc
          limit 1000`,
    schema: notebookRunExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
    acrossWorkspaces: true,
  },
  {
    section: 'voice_sessions',
    table: 'voice_sessions',
    sql: `select id, organization_id, conversation_id, provider, provider_session_id,
                 model_id, surface, voice, language, pace, active_tools, last_turn_id,
                 status, close_reason, started_at, last_seen_at, closed_at
          from voice_sessions
          where user_id = $1
          order by started_at desc`,
    schema: voiceSessionExportSchema,
  },
  {
    section: 'automation_audit_events',
    table: 'automation_audit_events',
    sql: `select id, organization_id, run_id, device_id, surface, action, target,
                 session_kind, profile_id, status, reason, verified, verification_check,
                 verification_passed, started_at, settled_at, duration_ms,
                 client_event_id, created_at
          from automation_audit_events
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: automationAuditEventExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'account_compromise_responses',
    table: 'account_compromise_responses',
    sql: `select id, trigger, sessions_revoked, sessions_failed, opened_at, resolved_at
          from account_compromise_responses
          where user_id = $1
          order by opened_at desc`,
    schema: accountCompromiseResponseExportSchema,
    acrossWorkspaces: true,
  },
  {
    section: 'artifact_comments',
    table: 'artifact_comments',
    sql: `select id, artifact_id, parent_id, anchor, body, author, resolved_at, created_at,
                 updated_at
          from artifact_comments
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: artifactCommentExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'studio_library_items',
    table: 'studio_library_items',
    sql: `select id, kind, name, payload, created_at, updated_at
          from studio_library_items
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: studioLibraryItemExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'user_agents',
    table: 'user_agents',
    sql: `select id, organization_id, name, description, icon, accent_color, instructions,
                 output_examples, conversation_starters, model, web_search, code_execution,
                 image_generation, connector_ids, skill_names, effort, allowed_web_domains,
                 blocked_web_domains, daily_turn_limit, status, visibility, kind, template_id,
                 approval_policy, environment, published_version, paused_at, retired_at,
                 created_at, updated_at
          from user_agents
          where user_id = $1
          order by created_at asc`,
    schema: userAgentExportSchema,
  },
  {
    section: 'user_agent_threads',
    table: 'user_agent_threads',
    sql: `select agent_id, conversation_id, notify_level, memory_enabled, uses_account_memory,
                 computer_rules, last_seen_at, created_at, updated_at
          from user_agent_threads
          where user_id = $1
          order by created_at asc`,
    schema: userAgentThreadExportSchema,
  },
  {
    section: 'user_agent_files',
    table: 'user_agent_files',
    sql: `select id, agent_id, name, mime_type, content, byte_size, created_at
          from user_agent_files
          where user_id = $1
          order by agent_id asc, name asc
          limit 1000`,
    schema: userAgentFileExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  // A grant row names the person it was granted to and the owner who granted
  // it. Only the subject's own grants are exported, without the granter's
  // account id; the people an owner shared with are other accounts.
  {
    section: 'agents_shared_with_you',
    table: 'user_agent_access',
    sql: `select agent_id, created_at
          from user_agent_access
          where user_id = $1
          order by created_at asc`,
    schema: agentSharedWithYouExportSchema,
  },
  // Ads data is exported as its own sections and never inside a conversation: it is not part of
  // one. The rows are the last 30 days at most, plus the ads and topics the person hid.
  {
    section: 'ad_turn_facts',
    table: 'ad_turn_facts',
    sql: `select message_id, conversation_id, surface, plan_tier, task_type, workspace_turn,
                 temporary_chat, work_mode, agent_turn, cloud_host, research_mode, cloud_run,
                 tool_used, sources_cited, google_user_data, untrusted_context,
                 attachments_present, large_file_turn, project_sources_present, health_space,
                 memory_in_context, memory_cited, past_chats_cited, sensitive_context,
                 zero_data_retention_only, no_training_only, served_provider, created_at
          from ad_turn_facts
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: adTurnFactExportSchema,
    absentUntilMigrated: true,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'ad_decisions',
    table: 'ad_decisions',
    sql: `select id, conversation_id, message_id, arm, outcome, reason, topic, provider, ad_id,
                 ad_advertiser, ad_title, latency_ms, created_at, updated_at
          from ad_decisions
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: adDecisionExportSchema,
    absentUntilMigrated: true,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'ad_events',
    table: 'ad_events',
    sql: `select id, decision_id, type, report_reason, created_at
          from ad_events
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: adEventExportSchema,
    absentUntilMigrated: true,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'ad_preferences',
    table: 'ad_preferences',
    sql: `select hidden_ad_ids, hidden_topics, updated_at
          from ad_preferences
          where user_id = $1`,
    schema: adPreferenceExportSchema,
    absentUntilMigrated: true,
  },
  {
    section: 'developer_prompts',
    table: 'developer_prompts',
    sql: `select id, name, created_at, updated_at
          from developer_prompts
          where user_id = $1
          order by created_at asc`,
    schema: developerPromptExportSchema,
  },
  {
    section: 'developer_prompt_versions',
    table: 'developer_prompt_versions',
    sql: `select id, prompt_id, version, system_prompt, template, model, temperature, note,
                 created_at
          from developer_prompt_versions
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: developerPromptVersionExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'developer_eval_cases',
    table: 'developer_eval_cases',
    sql: `select id, prompt_id, variables, expected_output, position, created_at, updated_at
          from developer_eval_cases
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: developerEvalCaseExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'developer_eval_runs',
    table: 'developer_eval_runs',
    sql: `select id, prompt_id, version, check_kind, case_count, created_at
          from developer_eval_runs
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: developerEvalRunExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'developer_eval_run_cases',
    table: 'developer_eval_run_cases',
    sql: `select run_id, case_id, position, variables, expected_output
          from developer_eval_run_cases
          where user_id = $1
          order by run_id, position
          limit 1000`,
    schema: developerEvalRunCaseExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'developer_eval_results',
    table: 'developer_eval_results',
    sql: `select id, run_id, case_id, rendered_input, output, error, expected_output, latency_ms,
                 passed, grade, created_at, updated_at
          from developer_eval_results
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: developerEvalResultExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
  },
  {
    section: 'live_artifacts',
    table: 'live_artifacts',
    sql: `select artifact_id, conversation_id, message_id, connectors, allowed_tools,
                 refresh_policy, last_refreshed_at, readiness, missing_connectors, checked_at,
                 created_at, updated_at
          from live_artifacts
          where user_id = $1
          order by created_at asc`,
    schema: liveArtifactExportSchema,
  },
  {
    section: 'personal_spend_limits',
    table: 'personal_spend_limits',
    sql: `select monthly_cap_microusd, created_at, updated_at
          from personal_spend_limits
          where user_id = $1`,
    schema: personalSpendLimitExportSchema,
  },
  {
    section: 'connector_account_states',
    table: 'connector_account_states',
    sql: `select connector_id, enabled, created_at, updated_at
          from connector_account_states
          where user_id = $1
          order by connector_id asc`,
    schema: connectorAccountStateExportSchema,
  },
  {
    section: 'chat_file_intakes',
    table: 'chat_file_intakes',
    sql: `select id, organization_id, conversation_id, temporary_chat, file_name, mime_type,
                 byte_count, declared_sha256, state, refusal_code, failure_code, cancel_reason,
                 media_asset_id, created_at, state_changed_at, updated_at
          from chat_file_intakes
          where user_id = $1
          order by created_at desc
          limit 1000`,
    schema: chatFileIntakeExportSchema,
    rowLimit: EXPORT_ROW_LIMIT,
    acrossWorkspaces: true,
    requiresChatFileSchema: true,
  },
];

export const UNEXPORTED_USER_TABLES: Readonly<Record<string, string>> = {
  chat_file_preparations:
    'Derived text and progress for a chat file; the original file is exported and the text is regenerated from it.',
  signaling_sessions:
    'Remote Control pairing records: the pairing code, the paired device ids and the rotating relay credential. A live credential, not subject content, and the relay deletes each one an hour after it expires.',
  token_credits:
    "The internal credit ledger: allocation, consumption, flagship caps and the microUSD columns behind them. That is this product's cost accounting, not the subject's personal data. What the subject actually did is exported as top_up_purchases and the managed usage summary.",
  managed_usage_plan_breaker_holds:
    "The plan spend breaker's open admission holds: what each in-flight turn was allowed to commit against its plan's daily total. Provider cost accounting, not subject content; the subject's own managed usage is exported as the managed usage summary.",
  managed_usage_plan_daily_accounts:
    "The plan spend breaker's per-day ledger of what each account could legitimately spend, used to trip the breaker on a plan-wide anomaly. Provider cost accounting, not subject content; the subject's own managed usage is exported as the managed usage summary.",
  free_usage_external_spend:
    'What AGI paid a provider for Free live voice, which feeds the global Free budget. Provider cost accounting, not subject content; the voice sessions themselves are exported as voice_sessions.',
  live_voice_admissions:
    'The lock that keeps one live voice session talking per account, released when the session ends; admission plumbing, not subject content. The sessions are exported as voice_sessions.',
  managed_usage_requests:
    "Per-turn cost accounting: estimated and actual cost, reservation and settlement state, and a usage blob carrying each provider observation's own cost. Exporting it would hand every requester this product's provider economics. The subject's own managed usage is exported as the managed usage summary.",
  user_two_factor:
    'Holds the live second factor. This download is a file handed to whoever ends up with it, and a credential in it stays valid.',
  connector_oauth_grants:
    'Holds the live tokens a connector authenticates with. The connection itself is exported as user_connectors.',
  connector_oauth_authorizations:
    'In-flight authorization codes and verifiers for a connector handshake; a live credential, not subject content.',
  github_install_authorizations:
    'In-flight GitHub App install states and a sealed PKCE verifier, kept for ten minutes; a live credential, not subject content. The linked installation is exported with github_installations.',
  desktop_sign_in_grants:
    'One-time desktop sign-in handoffs, stored as hashes and redeemable for about a minute; sign-in plumbing, not subject content. The signed-in computers are exported as desktop_devices.',
  account_sessions:
    'Session state, not subject content. The devices that hold those sessions are exported as desktop_devices and mobile_devices.',
  account_lockout_attempts:
    'Failed sign-in counters kept to slow an attacker down, not a record of what the subject did.',
  device_pairings:
    'The pairing secret a device redeems. The device it belongs to is exported as desktop_devices, mobile_devices or device_authorizations.',
  device_refresh_tokens:
    'Live refresh credentials. What the subject would want, which device and when it was registered, is exported as desktop_devices and mobile_devices.',
  connector_permission_generations:
    'A counter of how many times a connector permission changed, used to refuse approvals made against an older setting; the settings themselves are exported as connector_tool_permissions and connector_account_states.',
  device_refresh_token_families:
    'Which refresh credential families have been ended; token state, not subject content. The devices themselves are exported as desktop_devices and mobile_devices.',
  mobile_push_session_lifetimes:
    'Which sign-in session on which phone may still register for push, and when it ended; session state, not subject content. The phones themselves are exported as mobile_devices.',
  feedback_screenshot_cleanups:
    'A short-lived record of a screenshot upload that has not yet been attached to a report, kept so the file can be removed; storage housekeeping, not subject content. Submitted reports are exported as feedback.',
  revoked_jwts:
    'The deny list a signed-out token is checked against; token state, not subject content.',
  mcp_app_payloads:
    'Transient cache in front of a connector call (0147 names it a stateless cache); nothing is held here that is not read back from the connector.',
  web_artifact_index:
    'Derived lookup rebuilt from web_artifacts, which is exported in full alongside every version.',
  routing_decision_traces:
    "Operational telemetry about which model answered each request and how the router chose it, kept for rollout alerting for a bounded window. It records this product's routing policy and provider economics rather than anything the subject wrote; the models that answered the subject's turns are exported with the conversations themselves.",
  retrieval_documents:
    'Search index state derived from chats, project files, library files, artifacts, research reports and developer sessions, each exported in full in its own section.',
  retrieval_chunks:
    'Passages and embeddings cut from those same exported sources for search; an embedding is a numeric derivative of text the export already contains.',
  context_manifests:
    'A per-turn digest of which sources were put in front of the model, kept so a turn can be explained. The sources themselves are the conversations, projects, files and memories the export already carries in full; the manifest is a hash-keyed index over them, not content of its own.',
  file_lineage:
    'Derived parent-to-child links between files the export already carries. A lineage row holds two file ids and how one came from the other; both files are exported in their own sections.',
  identity_risk_observations:
    'The signals and scores behind account-takeover detection, kept so an attacker cannot read back which of their attempts the product noticed and how close it came to acting. What the product did about a risk it acted on is exported as account_compromise_responses, and the sign-ins themselves as authentication_attempts.',
  background_jobs:
    'Background work still queued or recently finished for this account, such as the notification a scheduled run owes you or an upload cleanup. It is transient plumbing that carries no content of its own: what the work produces is exported in the section it belongs to, and a job that has done its work is deleted on its queue retention.',
};

const MEDIA_DOWNLOAD_FIELD = 'download_url';

const MEDIA_DOWNLOADS_DOCUMENTATION = {
  url_field: MEDIA_DOWNLOAD_FIELD,
  authorization:
    'Open the link while signed in as this account. Media that belongs to a workspace also needs membership of that workspace.',
  expires_at: null,
  expiry:
    'These links do not expire. Each request is authorised on its own, so the export stays usable and stays private if the file is copied.',
  storage_url:
    'An object-storage key kept for reference. It is not a download link: use download_url. Rows stored before uploads moved to the private bucket may hold a public address instead of a key.',
} as const;

function exportOrigin(request: NextRequest): string {
  const configured = (process.env['NEXT_PUBLIC_APP_URL'] ?? '').trim().replace(/\/$/, '');
  return configured || publicOrigin(request);
}

async function readExportAccountEmail(
  user: { id: string; email?: string },
  ledger: ExportCompletenessLedger,
): Promise<string | undefined> {
  if (user.email) return user.email;
  try {
    return (await readPrimaryEmailState(user.id)).email ?? undefined;
  } catch {
    ledger.sectionUnavailable('account');
    return undefined;
  }
}

async function collectUserData(
  user: { id: string; email?: string },
  scopedDbFor: (organizationId: string | null) => DatabaseAdapter,
  restrictedDb: DatabaseAdapter,
  origin: string,
): Promise<Record<string, unknown>> {
  const db = scopedDbFor(null);
  const ledger = new ExportCompletenessLedger();
  const accountEmail = await readExportAccountEmail(user, ledger);
  let workspaces: (string | null)[] = [null];
  const exportData: Record<string, unknown> = {
    export_metadata: {
      user_id: user.id,
      export_timestamp: new Date().toISOString(),
      gdpr_article: 'Article 20 - Right to Data Portability',
      format_version: '1.0',
      media_downloads: MEDIA_DOWNLOADS_DOCUMENTATION,
    },
    account: {
      id: user.id,
      email: accountEmail,
    },
  };

  const profileRows = await queryExportRows({
    db,
    sql: `select id, email, display_name, avatar_url, terms_version, terms_accepted_at,
                 terms_accepted_surface, privacy_notice_version, created_at, updated_at
          from profiles where id = $1 limit 1`,
    values: [user.id],
    schema: profileExportSchema,
    section: 'profile',
    userId: user.id,
    ledger,
  });
  if (profileRows.length > 0) exportData['profile'] = profileRows[0];

  const subscriptionRows = await queryExportRows({
    db,
    sql: `select id, plan_tier, status, current_period_start, current_period_end,
                 cancel_at_period_end, canceled_at, created_at, updated_at
          from subscriptions where user_id = $1 limit 1`,
    values: [user.id],
    schema: subscriptionExportSchema,
    section: 'subscription',
    userId: user.id,
    ledger,
  });
  if (subscriptionRows.length > 0) exportData['subscription'] = subscriptionRows[0];

  const topUpPurchases = await queryExportRows({
    db,
    sql: `select id, created_at
          from credit_transactions
          where user_id = $1 and transaction_type = 'purchase'
          order by created_at desc
          limit 1000`,
    values: [user.id],
    schema: topUpPurchaseExportSchema,
    section: 'top_up_purchases',
    userId: user.id,
    ledger,
    rowLimit: EXPORT_ROW_LIMIT,
  });
  if (topUpPurchases.length > 0) {
    exportData['top_up_purchases'] = topUpPurchases.map((purchase) => ({
      id: purchase.id,
      purchased_at: purchase.created_at,
    }));
  }

  const emailRows = await queryExportRows({
    db,
    sql: `select email, marketing_emails, product_updates, security_alerts,
                 weekly_digest, unsubscribed_at, created_at, updated_at
          from email_preferences where user_id = $1 limit 1`,
    values: [user.id],
    schema: emailPreferencesExportSchema,
    section: 'email_preferences',
    userId: user.id,
    ledger,
  });
  if (emailRows.length > 0) exportData['email_preferences'] = emailRows[0];

  const userSettingsRows = await queryExportRows({
    db,
    sql: `select settings, created_at, updated_at
          from user_settings where user_id = $1 limit 1`,
    values: [user.id],
    schema: userSettingsExportSchema,
    section: 'user_settings',
    userId: user.id,
    ledger,
  });
  if (userSettingsRows.length > 0) exportData['user_settings'] = userSettingsRows[0];

  const orgMemberRows = await queryExportRows({
    db,
    sql: `select organization_id, role, provisioning_source, provisioned_at, joined_at
          from organization_members where user_id = $1`,
    values: [user.id],
    schema: organizationMemberExportSchema,
    section: 'organization_memberships',
    userId: user.id,
    ledger,
  });
  if (orgMemberRows.length > 0) {
    const orgIds = orgMemberRows
      .map((row) => row.organization_id)
      .filter((id): id is string => typeof id === 'string');
    workspaces = [null, ...orgIds];
    let orgsById: Record<string, z.infer<typeof organizationExportSchema>> = {};
    if (orgIds.length > 0) {
      const orgRows = await queryExportRows({
        db,
        sql: `select id, name, slug, created_at, updated_at
              from organizations where id = any($1::uuid[])`,
        values: [orgIds],
        schema: organizationExportSchema,
        section: 'organizations',
        userId: user.id,
        ledger,
      });
      orgsById = Object.fromEntries(orgRows.map((organization) => [organization.id, organization]));
    }
    exportData['organization_memberships'] = orgMemberRows.map((membership) => ({
      ...membership,
      organization: orgsById[membership.organization_id] ?? null,
    }));
  }

  const betaRows = await queryExportRows({
    db,
    sql: `select id, invite_id, redeemed_at, surface, source
          from beta_redemptions where user_id = $1`,
    values: [user.id],
    schema: betaRedemptionExportSchema,
    section: 'beta_redemptions',
    userId: user.id,
    ledger,
  });
  if (betaRows.length > 0) {
    const inviteIds = betaRows
      .map((row) => row.invite_id)
      .filter((id): id is string => typeof id === 'string');
    let invitesById: Record<string, z.infer<typeof BETA_INVITE_EXPORT_SECTION.schema>> = {};
    if (inviteIds.length > 0) {
      const inviteRows = await queryExportRows({
        db,
        ...BETA_INVITE_EXPORT_SECTION,
        values: [inviteIds],
        userId: user.id,
        ledger,
      });
      invitesById = Object.fromEntries(inviteRows.map((invite) => [invite.id, invite]));
    }
    exportData['beta_redemptions'] = betaRows.map((redemption) => ({
      ...redemption,
      beta_invite: invitesById[redemption.invite_id] ?? null,
    }));
  }

  const deviceAuthRows = await queryExportRows({
    db,
    sql: `select id, device_id, device_name, device_type, status, expires_at,
                 created_at, updated_at
          from device_authorization_codes
          where user_id = $1
          order by created_at desc`,
    values: [user.id],
    schema: deviceAuthorizationExportSchema,
    section: 'device_authorizations',
    userId: user.id,
    ledger,
  });
  if (deviceAuthRows.length > 0) exportData['device_authorizations'] = deviceAuthRows;

  const desktopRows = await queryExportRows({
    db,
    sql: `select id, name, platform, version, last_seen_at, registered_at, created_at, updated_at
          from desktop_devices where user_id = $1`,
    values: [user.id],
    schema: desktopDeviceExportSchema,
    section: 'desktop_devices',
    userId: user.id,
    ledger,
  });
  if (desktopRows.length > 0) exportData['desktop_devices'] = desktopRows;

  const mobileRows = await queryExportRows({
    db,
    sql: `select id, platform, name, created_at, updated_at
          from mobile_devices where user_id = $1`,
    values: [user.id],
    schema: mobileDeviceExportSchema,
    section: 'mobile_devices',
    userId: user.id,
    ledger,
  });
  if (mobileRows.length > 0) exportData['mobile_devices'] = mobileRows;

  const registeredDeviceRows = await queryExportRows({
    db,
    sql: `select id, organization_id, surface, name, os, os_version, architecture, app_version,
                 shell, browser_available, computer_use_available, local_models_available,
                 local_mcp_available, remote_enabled, last_seen_at, created_at, updated_at
          from device_registrations where user_id = $1`,
    values: [user.id],
    schema: deviceRegistrationExportSchema,
    section: 'device_registrations',
    userId: user.id,
    ledger,
  });
  if (registeredDeviceRows.length > 0) exportData['device_registrations'] = registeredDeviceRows;

  const intentTokenRows = await queryExportRows({
    db,
    sql: `select id, organization_id, install_id, capability, created_at, last_used_at, revoked_at
          from mobile_intent_tokens where user_id = $1`,
    values: [user.id],
    schema: mobileIntentTokenExportSchema,
    section: 'mobile_intent_tokens',
    userId: user.id,
    ledger,
  });
  if (intentTokenRows.length > 0) exportData['mobile_intent_tokens'] = intentTokenRows;

  const installationRows = await queryExportRows({
    db,
    sql: `select id, device_id, surface, app_version, installed_at, last_seen_at, created_at,
                 updated_at
          from device_installations where account_id = $1`,
    values: [user.id],
    schema: deviceInstallationExportSchema,
    section: 'device_installations',
    userId: user.id,
    ledger,
  });
  if (installationRows.length > 0) exportData['device_installations'] = installationRows;

  const connectorCallRows = await queryExportRows({
    db,
    sql: `select id, organization_id, connector_id, tool_name, outcome, duration_ms, surface,
                 occurred_at
          from connector_call_events where user_id = $1`,
    values: [user.id],
    schema: connectorCallEventExportSchema,
    section: 'connector_call_events',
    userId: user.id,
    ledger,
  });
  if (connectorCallRows.length > 0) exportData['connector_call_events'] = connectorCallRows;

  const syncRows = await queryExportRows({
    db,
    sql: `select id, device_id, sync_type, data, created_at
          from sync_data where user_id = $1`,
    values: [user.id],
    schema: syncDataExportSchema,
    section: 'sync_data',
    userId: user.id,
    ledger,
  });
  if (syncRows.length > 0) exportData['sync_data'] = syncRows;

  const conversations = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, title, model, project_id, pinned, draft, instructions, created_at, updated_at, deleted_at
          from web_conversations
          where user_id = $1 and is_temporary = false
          order by created_at asc`,
    values: [user.id],
    schema: conversationExportSchema,
    section: 'conversations',
    userId: user.id,
    ledger,
  });
  exportData['conversations'] = conversations;

  // The summary a New chat with a summary carries (0464) is the subject's own
  // conversation content, so it is exported with its link. Asked uncached, and
  // a probe that fails still runs the read, so a missing section is reported
  // as incomplete rather than skipped.
  if (await conversationContinuationSchemaReady(db).catch(() => true)) {
    const continuations = await queryExportRowsAcrossWorkspaces({
      scopedDbFor,
      workspaces,
      sql: `select id as conversation_id, continued_from_conversation_id, continuation_summary
            from web_conversations
            where user_id = $1 and is_temporary = false
              and (continued_from_conversation_id is not null or continuation_summary is not null)
            order by created_at asc`,
      values: [user.id],
      schema: conversationContinuationExportSchema,
      section: 'conversation_continuations',
      userId: user.id,
      ledger,
    });
    if (continuations.length > 0) exportData['conversation_continuations'] = continuations;
  }

  exportData['chat_folders'] = await queryExportRows({
    db,
    sql: `select id, name, color, sort_order, created_at, updated_at
          from chat_folders
          where user_id = $1
          order by sort_order asc, created_at asc`,
    values: [user.id],
    schema: chatFolderExportSchema,
    section: 'chat_folders',
    userId: user.id,
    ledger,
  });

  exportData['conversation_tags'] = await queryExportRows({
    db,
    sql: `select id, conversation_id, tag, confidence, classified_at
          from conversation_tags
          where user_id = $1
          order by classified_at asc`,
    values: [user.id],
    schema: conversationTagExportSchema,
    section: 'conversation_tags',
    userId: user.id,
    ledger,
  });

  const messages = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select m.id, m.conversation_id, m.role, m.content, m.model, m.provider, m.created_at
          from web_messages m
          inner join web_conversations c on c.id = m.conversation_id
          where c.user_id = $1 and c.is_temporary = false
          order by m.created_at asc`,
    values: [user.id],
    schema: messageExportSchema,
    section: 'messages',
    userId: user.id,
    ledger,
  });
  exportData['messages'] = messages;

  exportData['message_bookmarks'] = await queryExportRows({
    db,
    sql: `select id, message_id, note, created_at
          from message_bookmarks
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: messageBookmarkExportSchema,
    section: 'message_bookmarks',
    userId: user.id,
    ledger,
  });

  exportData['message_reactions'] = await queryExportRows({
    db,
    sql: `select id, message_id, emoji, created_at
          from message_reactions
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: messageReactionExportSchema,
    section: 'message_reactions',
    userId: user.id,
    ledger,
  });

  const projects = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, name, description, instructions, color, is_archived,
                 created_at, updated_at, deleted_at
          from user_projects
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: projectExportSchema,
    section: 'projects',
    userId: user.id,
    ledger,
  });
  exportData['projects'] = projects;

  const projectKnowledgeFiles = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select f.id, f.project_id, f.file_name, f.mime_type, f.byte_count,
                 f.checksum_sha256, f.summary, f.source_surface, f.created_at, f.updated_at
          from project_knowledge_files f
          inner join user_projects p on p.id = f.project_id
          where p.user_id = $1
          order by f.created_at asc`,
    values: [user.id],
    schema: projectKnowledgeFileExportSchema,
    section: 'project_knowledge_files',
    userId: user.id,
    ledger,
  });
  exportData['project_knowledge_files'] = projectKnowledgeFiles;

  exportData['external_resource_references'] = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, kind, provider, uri, external_id, title, version, version_kind, access,
                 connector_id, account_key, first_seen_at, last_seen_at
          from external_resource_references
          where user_id = $1
          order by first_seen_at asc`,
    values: [user.id],
    schema: externalResourceReferenceExportSchema,
    section: 'external_resource_references',
    userId: user.id,
    ledger,
  });

  // Files the user uploaded and media generated for them. Account erasure
  // deletes them, so the access export must show them.
  const mediaAssets = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, kind, mime_type, byte_size, storage_url, prompt, provider, model,
                 width, height, source_surface, temporary_chat, created_at, deleted_at
          from public.media_assets
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: mediaAssetExportSchema,
    section: 'media_assets',
    userId: user.id,
    ledger,
  });
  exportData['media_assets'] = mediaAssets.map((asset) => ({
    ...asset,
    [MEDIA_DOWNLOAD_FIELD]: `${origin}${authenticatedMediaUrl(asset.id)}`,
  }));

  const memories = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select m.id, m.content, m.category, m.source, m.is_deleted,
                 m.agent_id::text as agent_id, a.name as agent_name,
                 m.created_at, m.updated_at
          from user_memories m
          left join user_agents a on a.id = m.agent_id
          where m.user_id = $1
          order by m.created_at asc`,
    values: [user.id],
    schema: memoryExportSchema,
    section: 'memories',
    userId: user.id,
    ledger,
  });
  exportData['memories'] = memories;

  const artifacts = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, conversation_id, message_id, title, artifact_type, language, content,
                 current_version, pinned, tags, created_at, updated_at, deleted_at
          from web_artifacts
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: artifactExportSchema,
    section: 'artifacts',
    userId: user.id,
    ledger,
  });
  exportData['artifacts'] = artifacts;

  const artifactVersions = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select v.artifact_id, v.version, v.content, v.change_description,
                 v.content_hash, v.created_at
          from web_artifact_versions v
          inner join web_artifacts a on a.id = v.artifact_id
          where a.user_id = $1
          order by v.artifact_id asc, v.version asc`,
    values: [user.id],
    schema: artifactVersionExportSchema,
    section: 'artifact_versions',
    userId: user.id,
    ledger,
  });
  exportData['artifact_versions'] = artifactVersions;

  // `token` is withheld: it is the unguessable capability in the publish URL,
  // so anyone holding it can read the page. The artifact itself is exported.
  exportData['published_artifacts'] = await queryExportRows({
    db,
    sql: `select id, artifact_id, conversation_id, title, kind, language, content,
                 visibility, created_at, updated_at
          from published_artifacts
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: publishedArtifactExportSchema,
    section: 'published_artifacts',
    userId: user.id,
    ledger,
  });

  exportData['research_reports'] = await queryExportRows({
    db,
    sql: `select id, request_id, conversation_id, query, title, summary, content,
                 citations, steps, key_findings, status, sources_consulted, duration_ms,
                 error, model, provider, settled_cost_microusd,
                 created_at, updated_at, completed_at
          from research_reports
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: researchReportExportSchema,
    section: 'research_reports',
    userId: user.id,
    ledger,
  });

  exportData['user_skills'] = await queryExportRows({
    db,
    sql: `select id, name, description, body, created_at, updated_at
          from user_skills
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: userSkillExportSchema,
    section: 'user_skills',
    userId: user.id,
    ledger,
  });

  exportData['user_skill_files'] = await queryExportRows({
    db,
    sql: `select id, skill_id, path, content, byte_size, created_at, updated_at
          from user_skill_files
          where user_id = $1
          order by skill_id asc, path asc`,
    values: [user.id],
    schema: userSkillFileExportSchema,
    section: 'user_skill_files',
    userId: user.id,
    ledger,
  });

  exportData['user_shortcuts'] = await queryExportRows({
    db,
    sql: `select id, title, content, sort_order, created_at, updated_at
          from user_shortcuts
          where user_id = $1
          order by sort_order asc, created_at asc`,
    values: [user.id],
    schema: userShortcutExportSchema,
    section: 'user_shortcuts',
    userId: user.id,
    ledger,
  });

  exportData['user_connectors'] = await queryExportRows({
    db,
    sql: `select id, connector_id, auth_type, is_active, connected_at, updated_at
          from user_connectors
          where user_id = $1
          order by connected_at asc`,
    values: [user.id],
    schema: userConnectorExportSchema,
    section: 'user_connectors',
    userId: user.id,
    ledger,
  });

  // `auth_header_enc` and the OAuth client secret are withheld: they are the
  // credentials the connector authenticates with, not something the account
  // needs back.
  exportData['user_custom_connectors'] = await queryExportRows({
    db,
    sql: `select id, name, url, transport, short_id, sign_in_required, oauth_client_id,
                 created_at, updated_at
          from user_custom_connectors
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: userCustomConnectorExportSchema,
    section: 'user_custom_connectors',
    userId: user.id,
    ledger,
  });

  exportData['scheduled_tasks'] = await queryExportRows({
    db,
    sql: `select id, name, description, project_id, schedule_type, cron_expression,
                 execute_at, interval_ms, timezone, is_enabled, expires_at,
                 max_executions, execution_count, action_type, action_config, prompt,
                 model, status, last_executed_at, next_execution_at, last_error,
                 metadata, created_at, updated_at
          from scheduled_tasks
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: scheduledTaskExportSchema,
    section: 'scheduled_tasks',
    userId: user.id,
    ledger,
  });

  exportData['scheduled_task_shares'] = await queryExportRows({
    db,
    sql: `select id, task_id, snapshot, created_at, updated_at, revoked_at
          from scheduled_task_shares
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: scheduledTaskShareExportSchema,
    section: 'scheduled_task_shares',
    userId: user.id,
    ledger,
  });

  exportData['search_history'] = await queryExportRowsAcrossWorkspaces({
    scopedDbFor,
    workspaces,
    sql: `select id, query, result_count, created_at
          from search_history
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: searchHistoryExportSchema,
    section: 'search_history',
    userId: user.id,
    ledger,
  });

  exportData['notifications'] = await queryExportRows({
    db,
    sql: `select id, title, message, type, link, is_read, created_at
          from notifications
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: notificationExportSchema,
    section: 'notifications',
    userId: user.id,
    ledger,
  });

  // The account's own cases only: a recovery request filed by somebody signed out names the
  // account but belongs to its requester. app_rls may not read the conversation that says so.
  exportData['support_tickets'] = await queryExportRows({
    db: restrictedDb,
    sql: `select t.id, t.name, t.email, t.subject, t.message, t.status, t.priority,
                 t.created_at, t.updated_at, t.resolved_at
          from public.support_tickets t
          join public.support_handoff_sessions s on s.id = t.handoff_session_id
          where t.user_id = $1 and s.owner_user_id = $1
          order by t.created_at asc`,
    values: [user.id],
    schema: supportTicketExportSchema,
    section: 'support_tickets',
    userId: user.id,
    ledger,
  });

  // The whole thread on the account's own tickets, staff answers included. The
  // replying staff member's user id is not the requester's personal data.
  exportData['support_ticket_replies'] = await queryExportRows({
    db: restrictedDb,
    sql: `select r.id, r.ticket_id, r.message, r.is_staff, r.created_at
          from public.support_ticket_replies r
          join public.support_tickets t on t.id = r.ticket_id
          join public.support_handoff_sessions s on s.id = t.handoff_session_id
          where t.user_id = $1 and s.owner_user_id = $1
          order by r.created_at asc`,
    values: [user.id],
    schema: supportTicketReplyExportSchema,
    section: 'support_ticket_replies',
    userId: user.id,
    ledger,
  });

  exportData['feedback'] = await queryExportRows({
    db,
    sql: `select id, subject, message, metadata, created_at
          from feedback
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: feedbackExportSchema,
    section: 'feedback',
    userId: user.id,
    ledger,
  });

  exportData['consent_records'] = await queryExportRows({
    db,
    sql: `select id, subject_email_sha256, purpose, granted, notice_version,
                 surface, recorded_at
          from consent_records
          where user_id = $1
          order by recorded_at asc`,
    values: [user.id],
    schema: consentRecordExportSchema,
    section: 'consent_records',
    userId: user.id,
    ledger,
  });

  // `resolution_note` is withheld: 0114 defines it as an internal working note
  // that is never shown to the requester without review.
  exportData['data_rights_requests'] = await queryExportRows({
    db,
    sql: `select id, reference, contact_email, request_type, details, status,
                 created_at, updated_at, resolved_at
          from data_rights_requests
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: dataRightsRequestExportSchema,
    section: 'data_rights_requests',
    userId: user.id,
    ledger,
  });

  // `key_hash` is withheld: it is the verifier for a live credential, and the
  // key itself was only ever shown once, at creation.
  exportData['api_keys'] = await queryExportRows({
    db,
    sql: `select id, name, key_prefix, scopes, project_id, last_used_at, expires_at,
                 revoked_at, created_at
          from api_keys
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: apiKeyExportSchema,
    section: 'api_keys',
    userId: user.id,
    ledger,
  });

  exportData['developer_projects'] = await queryExportRows({
    db,
    sql: `select id, name, monthly_credit_limit, archived_at, created_at, updated_at
          from developer_projects
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: developerProjectExportSchema,
    section: 'developer_projects',
    userId: user.id,
    ledger,
  });

  exportData['developer_webhook_endpoints'] = await queryExportRows({
    db,
    sql: `select id, url, description, event_types, enabled, created_at, updated_at
          from developer_webhook_endpoints
          where user_id = $1
          order by created_at asc`,
    values: [user.id],
    schema: developerWebhookEndpointExportSchema,
    section: 'developer_webhook_endpoints',
    userId: user.id,
    ledger,
  });

  // `details` is withheld: it is a free-form bag written from ~96 call sites,
  // and an admin action logs the acted-on account in it (admin/security
  // route.ts), so it would put another user's identifier in this download.
  exportData['security_audit_logs'] = await queryExportRows({
    db,
    sql: `select id, event_type, severity, ip_address, user_agent, endpoint, created_at
          from security_audit_logs
          where user_id = $1
          order by created_at desc
          limit 1000`,
    values: [user.id],
    schema: securityAuditLogExportSchema,
    section: 'security_audit_logs',
    userId: user.id,
    ledger,
    rowLimit: EXPORT_ROW_LIMIT,
  });

  let chatFileSchema: boolean | null = null;
  for (const {
    section,
    sql,
    schema,
    rowLimit,
    acrossWorkspaces,
    requiresChatFileSchema,
    absentUntilMigrated,
  } of ADDITIONAL_EXPORT_SECTIONS) {
    if (requiresChatFileSchema) {
      try {
        chatFileSchema ??= await chatFileSchemaReady(db);
      } catch (error) {
        ledger.sectionUnavailable(section);
        logger.warn({ error, userId: user.id, section }, 'User data export section unavailable');
        continue;
      }
      if (!chatFileSchema) continue;
    }
    const query = {
      sql,
      values: [user.id],
      schema,
      section,
      userId: user.id,
      ledger,
      ...(rowLimit === undefined ? {} : { rowLimit }),
      ...(absentUntilMigrated ? { absentUntilMigrated } : {}),
    };
    const rows = acrossWorkspaces
      ? await queryExportRowsAcrossWorkspaces({ scopedDbFor, workspaces, ...query })
      : await queryExportRows({ db, ...query });
    if (rows.length > 0) exportData[section] = rows;
  }

  for (const result of await readRestrictedUserExportSections(restrictedDb, user.id)) {
    if (result.error) {
      ledger.sectionUnavailable(result.section);
      logger.warn(
        { error: result.error, userId: user.id, section: result.section },
        'Restricted section unavailable for user export',
      );
      continue;
    }
    for (let index = 0; index < result.skippedRows; index += 1) {
      ledger.rowSkipped(result.section);
    }
    if (result.truncated && result.rowLimit !== undefined) {
      ledger.sectionTruncated(result.section, result.rowLimit);
    }
    if (result.rows.length > 0) exportData[result.section] = result.rows;
  }

  try {
    const invoices = await readUserBillingInvoicePage(db, user.id);
    exportData['billing_invoices'] = invoices.invoices;
    if (!invoices.available) ledger.sectionUnavailable('billing_invoices');
    if (invoices.hasMore) {
      ledger.sectionTruncated('billing_invoices', BILLING_INVOICE_PAGE_LIMIT);
    }
    for (const lines of invoices.truncatedLineItems) {
      ledger.sectionTruncated(
        `billing_invoices.${lines.invoiceId}.line_items`,
        lines.returnedCount,
      );
    }
  } catch (error) {
    ledger.sectionUnavailable('billing_invoices');
    logger.warn({ error, userId: user.id }, 'Billing invoices unavailable for user export');
    exportData['billing_invoices'] = [];
  }

  try {
    exportData['managed_usage'] = await getManagedUsageSummary(db, user.id);
  } catch (error) {
    ledger.sectionUnavailable('managed_usage');
    logger.warn({ error, userId: user.id }, 'Managed usage summary unavailable for user export');
  }

  const completeness = ledger.summary();
  (exportData['export_metadata'] as Record<string, unknown>)['completeness'] = completeness;

  logger.info(
    { userId: user.id, dataSections: Object.keys(exportData).length },
    'User data export completed from reviewed export DTOs',
  );

  return exportData;
}

function createExportResponse(request: NextRequest, userId: string, data: unknown): NextResponse {
  const acceptHeader = request.headers.get('accept') || '';
  const isDownload =
    acceptHeader.includes('application/octet-stream') ||
    request.nextUrl.searchParams.get('download') === 'true';

  const jsonData = JSON.stringify(data, null, 2);
  const timestamp = new Date().toISOString().split('T')[0];
  const completeness = (data as { export_metadata?: { completeness?: ExportCompleteness } })
    .export_metadata?.completeness;
  const status: ExportCompletenessStatus = completeness?.status ?? 'partial';

  if (isDownload) {
    return new NextResponse(jsonData, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'private, no-store',
        'X-Export-Status': status,
        'Content-Disposition': `attachment; filename="user-data-export-${timestamp}.json"`,
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      },
    });
  }

  return NextResponse.json(
    {
      success: status === 'complete',
      status,
      export_timestamp: new Date().toISOString(),
      user_id: userId,
      data,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store',
        'X-Export-Status': status,
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      },
    },
  );
}

async function handleRequestExportArchive(request: NextRequest): Promise<NextResponse> {
  const { userId, email } = await getClerkAuthUser(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'user-data-export', userId);
  if (rateLimitResponse) return rateLimitResponse;

  const serviceDb = getNeonDb();
  const scopedDbFor = (organizationId: string | null): DatabaseAdapter =>
    createClaimedUserScopedDb(serviceDb, { userId, organizationId });
  const origin = exportOrigin(request);

  const { archive, created } = await requestDataExportArchive({
    db: scopedDbFor(null),
    serviceDb,
    userId,
    origin,
    collect: () => collectUserData({ id: userId, email }, scopedDbFor, serviceDb, origin),
  });
  if (created) {
    await recordAuditEvent({
      userId,
      eventType: 'data_exported',
      request,
      detail: {
        resourceType: 'user_data',
        resourceId: archive.id,
        source: 'gdpr_portability_archive',
      },
    });
  }

  const body: DataExportArchiveResponse = { archive };
  return NextResponse.json(body, {
    status: 202,
    headers: {
      'Cache-Control': 'private, no-store',
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  });
}

export const GET = withCorsRoute(withErrorHandler(handleExportUserData));

export const POST = withCorsRoute(withErrorHandler(handleRequestExportArchive));

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, {
      status: 204,
      headers: {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      },
    })
  );
}
