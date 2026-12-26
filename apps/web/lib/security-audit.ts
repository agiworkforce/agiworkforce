import 'server-only';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { AUDIT_EVENT_SCHEMA_VERSION, type AuditRetentionClass } from '@agiworkforce/types';
import { resourceUriFor } from './identity/resource-uri';
import { getNeonDb } from './server/neon-db';
import { logger } from './logger';
import { createError } from './errors';
import { getRequestId } from './observability/trace-context';
import { getKeyValueStore } from './server/key-value';
import { trackAuditedProductEvent } from './server/product-analytics';
import { auditDomainEvent, domainEventAuditFields } from './audit-domain-events';
import { AUDIT_DETAIL_ARRAY_LIMIT } from './audit-detail-limits';

/**
 * Counts writes to `security_audit_logs` since the last anomaly check, so the
 * page-security-anomalies cron can skip Postgres entirely when nothing new was
 * written. Best-effort: a marker failure never blocks the audit write it rides
 * along with.
 */
export const SECURITY_EVENT_ACTIVITY_REDIS_KEY = 'agi-security-audit:pending-anomaly-check';
const SECURITY_EVENT_ACTIVITY_TTL_SECONDS = 3_600;

export async function markSecurityEventActivity(): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    await store.increment(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    await store.expire(SECURITY_EVENT_ACTIVITY_REDIS_KEY, SECURITY_EVENT_ACTIVITY_TTL_SECONDS);
  } catch (error) {
    logger.error({ error }, 'Security event activity marker update failed');
  }
}

/**
 * `true`: events landed since the last check, consumed by resetting the
 * counter, so the anomaly cron should evaluate the alerts, and mark the
 * activity again if that run could not finish. `false`: nothing new, safe to
 * skip Postgres. `null`: redis could not answer, so the caller should fall
 * through to evaluating the alerts as it always has.
 */
export async function consumePendingSecurityAnomalyCheck(): Promise<boolean | null> {
  try {
    const store = getKeyValueStore();
    if (!store) return null;
    const pending = await store.get<number>(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    if (!pending) return false;
    await store.delete(SECURITY_EVENT_ACTIVITY_REDIS_KEY);
    return true;
  } catch (error) {
    logger.error({ error }, 'Security event activity marker check failed');
    return null;
  }
}

export type SecurityEventType =
  | 'auth_failed'
  | 'rate_limit_exceeded'
  | 'authorization_failed'
  | 'suspicious_activity'
  | 'admin_action'
  | 'csrf_validation_failed'
  | 'invalid_signature'
  | 'content_notice'
  | 'retention_purge';

export type SecurityEventSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface SecurityAuditEvent {
  userId?: string;
  eventType: SecurityEventType;
  severity?: SecurityEventSeverity;
  ipAddress?: string;
  userAgent?: string;
  endpoint?: string;
  details?: Record<string, unknown>;
}

// `required` is for a response that must not be served unless its audit row exists: the write
// failure is rethrown instead of swallowed, so the caller refuses.
export async function logSecurityEvent(
  event: SecurityAuditEvent,
  options: { required?: boolean; db?: DatabaseAdapter } = {},
): Promise<void> {
  const {
    userId,
    eventType,
    severity = 'medium',
    ipAddress,
    userAgent,
    endpoint,
    details = {},
  } = event;

  try {
    // `options.db` is the transaction of the change this record describes, so both commit or neither does.
    const db = options.db ?? getNeonDb();
    await db.execute(
      `INSERT INTO security_audit_logs (user_id, event_type, severity, ip_address, user_agent, endpoint, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId || null,
        eventType,
        severity,
        ipAddress || null,
        userAgent || null,
        endpoint || null,
        JSON.stringify(details),
      ],
    );
    logger.info({ eventType, severity, userId, endpoint }, 'Security event logged to audit table');
    await markSecurityEventActivity();
  } catch (err) {
    logger.error({ error: err, eventType }, 'Exception while logging security event');
    if (options.required) throw err;
  }
}

export function getClientIp(request: Request): string | undefined {
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    return forwardedFor.split(',').at(-1)?.trim();
  }

  return undefined;
}

export async function logAuthFailure(
  request: Request,
  reason: string,
  userId?: string,
): Promise<void> {
  await logSecurityEvent({
    userId,
    eventType: 'auth_failed',
    severity: 'medium',
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') || undefined,
    endpoint: new URL(request.url).pathname,
    details: { reason },
  });
}

// Every automated block names the page a user can appeal it on; a block with
// no route out is indistinguishable from a bug.
export const BLOCK_APPEAL_PATH = '/support';

export async function logRateLimitExceeded(
  request: Request,
  identifier: string,
  userId?: string,
  reason?: string,
): Promise<void> {
  await logSecurityEvent({
    userId,
    eventType: 'rate_limit_exceeded',
    severity: 'medium',
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') || undefined,
    endpoint: new URL(request.url).pathname,
    details: { identifier, ...(reason ? { reason, appealPath: BLOCK_APPEAL_PATH } : {}) },
  });
}

export async function logCsrfFailure(request: Request, userId?: string): Promise<void> {
  await logSecurityEvent({
    userId,
    eventType: 'csrf_validation_failed',
    severity: 'high',
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') || undefined,
    endpoint: new URL(request.url).pathname,
    details: {},
  });
}

export async function logInvalidSignature(
  request: Request,
  source: string,
  userId?: string,
): Promise<void> {
  await logSecurityEvent({
    userId,
    eventType: 'invalid_signature',
    severity: 'critical',
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') || undefined,
    endpoint: new URL(request.url).pathname,
    details: { source },
  });
}

export type AuditEventType =
  | 'login'
  | 'logout'
  | 'session_revoked'
  | 'device_authorization_approved'
  | 'device_authorization_denied'
  | 'api_key_created'
  | 'api_key_revoked'
  | 'connector_added'
  | 'connector_removed'
  | 'connector_authorization_started'
  /**
   * A setting on an already-connected connector changed. Distinct from adding
   * or removing one: the grant is unchanged, but what the product does with it
   * is not, and enabling an automation that posts to a third party on the
   * account's behalf is exactly what the trail has to show.
   */
  | 'connector_setting_changed'
  | 'code_session_lifecycle_changed'
  | 'agent_run_lifecycle_changed'
  /**
   * The person acted on an agent's cloud computer: paused or rebuilt it, took
   * or returned control, opened the live view, typed a credential into it or
   * replaced its rules. Kept apart from `computer_use_action`, which counts the
   * steps an automation took and feeds tool health and product analytics.
   */
  | 'agent_computer_changed'
  | 'member_invited'
  | 'member_role_changed'
  | 'member_removed'
  | 'member_joined'
  | 'member_invitation_declined'
  | 'plan_changed'
  | 'refund_requested'
  | 'mobile_purchase_verified'
  | 'waitlist_access_redeemed'
  | 'checkout_started'
  | 'billing_portal_opened'
  | 'auto_reload_changed'
  | 'spend_limit_changed'
  | 'data_exported'
  | 'account_deletion_requested'
  | 'account_deletion_cancelled'
  | 'organization_deletion_requested'
  | 'organization_deletion_cancelled'
  | 'organization_deletion_blocked'
  | 'organization_deletion_completed'
  | 'two_factor_enabled'
  | 'two_factor_disabled'
  | 'two_factor_backup_codes_regenerated'
  | 'admin_policy_changed'
  | 'retention_sweep_completed'
  | 'legal_hold_created'
  | 'legal_hold_released'
  | 'deletion_blocked_by_legal_hold'
  /**
   * A deletion somebody already asked for reached its end: the recovery window
   * ran out and no hold still covered the content, so the bytes and the row
   * went. Written per workspace and store, counted rather than named.
   */
  | 'deleted_content_purged'
  | 'secret_detected'
  | 'spend_cap_exceeded'
  | 'ip_not_allowed'
  | 'sso_connection_created'
  | 'sso_connection_updated'
  | 'sso_connection_activated'
  | 'sso_connection_deactivated'
  | 'sso_connection_deleted'
  | 'scim_token_created'
  | 'scim_token_revoked'
  | 'directory_sync_connection_created'
  | 'directory_sync_connection_deleted'
  | 'scim_membership_granted'
  | 'scim_membership_revoked'
  | 'scim_user_provisioned'
  | 'scim_user_updated'
  | 'scim_user_deprovisioned'
  | 'scim_group_provisioned'
  | 'scim_group_updated'
  | 'scim_group_deprovisioned'
  | 'scim_group_role_mapping_changed'
  | 'workspace_group_changed'
  | 'project_shared'
  | 'agent_shared'
  | 'agent_ownership_transferred'
  | 'project_unshared'
  | 'project_member_access_changed'
  | 'plugin_installed'
  | 'plugin_removed'
  | 'plugin_setting_changed'
  | 'plugin_marketplace_changed'
  | 'skill_installed'
  | 'skill_uninstalled'
  | 'remote_pairing_initiated'
  /**
   * The pairing code was redeemed by a device. Distinct from initiation: the
   * trail has to say which side completed the link, not only that one was asked
   * for, because an unclaimed code is not access and a claimed one is.
   */
  | 'remote_pairing_claimed'
  /**
   * A named high-risk action demanded a fresh second factor. All three outcomes
   * are recorded: the demand, the proof that satisfied it, and every rejected
   * attempt, so a failed run at an irreversible action is visible on its own.
   */
  | 'step_up_challenged'
  | 'step_up_satisfied'
  | 'step_up_failed'
  | 'encryption_key_rotated'
  /**
   * A workspace brought its own key, retired the one it was using, or withdrew
   * the association. Revocation is the one an auditor looks for: after it, this
   * product can no longer open that workspace's data, and the trail has to say
   * when that became true and which key version it was true of.
   */
  | 'encryption_key_provisioned'
  | 'encryption_key_revoked'
  | 'data_region_change_requested'
  | 'data_region_change_cancelled'
  | 'data_region_changed'
  /**
   * A provider call was refused because it would have crossed the trust
   * boundary the caller chose: a platform key on a BYOK account, an
   * unapproved fallback in Local, or a credential found in the payload.
   */
  | 'provider_egress_refused'
  | 'tool_executed'
  | 'tool_approval_decided'
  | 'browser_action'
  | 'computer_use_action'
  | 'data_accessed'
  | 'audit_destination_configured'
  | 'audit_destination_deleted'
  | 'developer_webhook_configured'
  | 'developer_webhook_deleted'
  | 'developer_project_created'
  | 'account_security_enabled'
  | 'account_security_disabled'
  | 'account_security_credential_added'
  | 'account_security_credential_removed'
  | 'account_security_recovery_keys_replaced'
  | 'account_security_recovery_started'
  | 'account_security_recovery_cancelled'
  | 'account_security_recovery_completed'
  | 'account_security_session_verified'
  | 'account_security_verification_failed'
  | 'sso_jit_membership_granted'
  | 'sso_jit_membership_refused'
  | 'retention_policy_changed'
  | 'domain_retention_sweep_completed'
  | 'admin_api_key_created'
  | 'admin_api_key_revoked'
  | 'ediscovery_export'
  | 'dlp_content_blocked'
  | 'privacy_request_submitted'
  | 'organization_share_granted'
  | 'organization_share_revoked'
  | 'share_link_created'
  | 'share_link_updated'
  | 'share_link_revoked'
  | 'support_action_proposed'
  | 'support_action_confirmed'
  | 'device_renamed'
  | 'device_trust_revoked'
  /**
   * The account id outlives every identity mapped onto it, so which provider
   * subject could reach it, and when that changed, is its own trail.
   */
  | 'identity_linked'
  | 'identity_unlinked'
  | 'refresh_family_compromised'
  | 'schedule_missed_execution'
  | 'event_trigger_created'
  | 'event_trigger_updated'
  | 'event_trigger_deleted'
  | 'background_job_retried'
  | 'feature_flag_changed'
  | 'feature_flag_override_changed'
  | 'usage_promotion_changed'
  | 'usage_limit_reset_applied'
  /**
   * The identity events a user is notified about. They are distinct from the
   * credential they changed: a rotated password and a replaced passkey are not
   * the same answer to "how did they get in".
   */
  | 'password_changed'
  | 'email_changed'
  | 'passkey_added'
  | 'passkey_removed'
  | 'new_location_sign_in'
  | 'account_recovery_requested'
  | 'account_recovery_completed'
  | 'support_appeal_submitted'
  /**
   * The risk engine fired, the account holder said they were compromised, the
   * guided response finished, and the hold it left was lifted. All four are
   * separate: a signal nobody acted on, a contained account and an account
   * released back to its owner are different states.
   */
  | 'risk_signal_detected'
  | 'account_compromise_reported'
  | 'account_compromise_contained'
  | 'account_compromise_resolved';

export type AuditOutcome = 'success' | 'failure' | 'denied';

export type AuditEventSeverity = 'info' | 'warning' | 'critical';

export interface AuditEventDetail {
  resourceType?: string;
  resourceId?: string;
  resourceName?: string;
  /** The acting staff member's console role, or `platform_admin` for the CEO. */
  actorRole?: string;
  role?: string;
  previousRole?: string;
  planTier?: string;
  previousPlanTier?: string;
  billingInterval?: string;
  connectorId?: string;
  transport?: string;
  source?: string;
  organizationId?: string;
  targetUserId?: string;
  sessionId?: string;
  conversationId?: string;
  subjectRef?: string;
  scopes?: string[];
  changedKeys?: string[];
  changesBefore?: string[];
  changesAfter?: string[];
  ipAllowListBefore?: string[];
  ipAllowListAfter?: string[];
  count?: number;
  reason?: string;
  status?: string;
  isCurrent?: boolean;
  deleted?: number;
  held?: number;
  routineRunsDeleted?: number;
  googleUserDataWithheld?: number;
  purpose?: string;
  dryRun?: boolean;
  scope?: string;
  enabled?: boolean;
  durationMs?: number;
  keyVersion?: string;
  expiresAt?: string;
  version?: string;
  variant?: string;
  region?: string;
  previousRegion?: string;
  keyProvider?: string;
  provider?: string;
  surface?: string;
  trusted?: boolean;
  amountUsd?: number;
  thresholdCredits?: number;
}

export interface AuditEvent {
  userId?: string | null;
  eventType: AuditEventType;
  outcome?: AuditOutcome;
  severity?: AuditEventSeverity;
  request?: Request;
  endpoint?: string;
  detail?: AuditEventDetail;
  organizationId?: string | null;
  surface?: string;
  /** Joins this record to the request and span that caused it. */
  correlationId?: string;
  /** The event this one is a consequence of, absent when it starts a chain. */
  causationId?: string;
  operationRef?: string;
  retentionClass?: AuditRetentionClass;
  requireWorkspaceTrail?: boolean;
  /**
   * Write the record on this handle, normally the transaction of the change it
   * describes, so the change and its record commit or roll back together.
   */
  db?: DatabaseAdapter;
  /**
   * Throw when the record cannot be written instead of logging and going on.
   * With `db` set to a transaction, the change is then refused with it.
   */
  required?: boolean;
}

/**
 * Obligations that outlive the security record of the same subject: an export,
 * a deletion, a legal hold and a retention sweep are what a compliance reader
 * asks for years later. Everything else this module writes is security.
 */
const COMPLIANCE_AUDIT_EVENT_TYPES: ReadonlySet<AuditEventType> = new Set<AuditEventType>([
  'data_exported',
  'account_deletion_requested',
  'account_deletion_cancelled',
  'organization_deletion_requested',
  'organization_deletion_cancelled',
  'organization_deletion_blocked',
  'organization_deletion_completed',
  'legal_hold_created',
  'legal_hold_released',
  'deletion_blocked_by_legal_hold',
  'deleted_content_purged',
  'retention_sweep_completed',
  'domain_retention_sweep_completed',
  'retention_policy_changed',
  'data_region_change_requested',
  'data_region_change_cancelled',
  'data_region_changed',
  'privacy_request_submitted',
]);

export function auditRetentionClassFor(eventType: AuditEventType): AuditRetentionClass {
  return COMPLIANCE_AUDIT_EVENT_TYPES.has(eventType) ? 'compliance' : 'security';
}

export function auditEnvelopeFields(event: AuditEvent): Record<string, unknown> {
  const correlationId = event.correlationId ?? getRequestId() ?? undefined;
  return {
    schema_version: AUDIT_EVENT_SCHEMA_VERSION,
    retention_class: event.retentionClass ?? auditRetentionClassFor(event.eventType),
    ...(correlationId ? { correlation_id: correlationId } : {}),
    ...(event.causationId ? { causation_id: event.causationId } : {}),
    ...(event.operationRef ? { operation_ref: event.operationRef } : {}),
  };
}

const AUDIT_DETAIL_KEYS: ReadonlySet<string> = new Set<keyof AuditEventDetail & string>([
  'resourceType',
  'resourceId',
  'resourceName',
  'actorRole',
  'role',
  'previousRole',
  'planTier',
  'previousPlanTier',
  'billingInterval',
  'connectorId',
  'transport',
  'source',
  'organizationId',
  'targetUserId',
  'sessionId',
  'conversationId',
  'subjectRef',
  'scopes',
  'changedKeys',
  'changesBefore',
  'changesAfter',
  'ipAllowListBefore',
  'ipAllowListAfter',
  'deleted',
  'held',
  'routineRunsDeleted',
  'googleUserDataWithheld',
  'purpose',
  'dryRun',
  'scope',
  'count',
  'reason',
  'status',
  'isCurrent',
  'enabled',
  'durationMs',
  'keyVersion',
  'expiresAt',
  'version',
  'variant',
  'region',
  'previousRegion',
  'keyProvider',
  'provider',
  'surface',
  'trusted',
  'amountUsd',
  'thresholdCredits',
]);

const SECRET_KEY_NAME_RE =
  /(token|secret|password|passphrase|api[-_]?key|private|credential|assertion|authorization|cookie|jwt|signature|hash|salt|seed)/i;

const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /sk_(live|test)_/i, // Stripe / AGI API keys
  /\bwhsec_/i, // Stripe webhook signing secret
  /\brk_(live|test)_/i, // Stripe restricted key
  /\bgh[pousr]_[A-Za-z0-9]{16,}/, // GitHub tokens
  /\bgithub_pat_/i,
  /\bxox[abposr]-/i, // Slack tokens
  /\bey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./, // JWT (three-part)
  /-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)/,
  /\b(bearer|basic)\s+\S{8,}/i,
  /\bAKIA[0-9A-Z]{16}\b/, // AWS access key id
  /[A-Za-z0-9_-]{40,}/, // any long opaque blob (UUIDs and Clerk ids are shorter)
];

const REDACTED = '[redacted]';
const MAX_DETAIL_STRING = 256;

function scrubString(value: string): string {
  const trimmed = value.length > MAX_DETAIL_STRING ? value.slice(0, MAX_DETAIL_STRING) : value;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    if (pattern.test(trimmed)) return REDACTED;
  }
  return trimmed;
}

export function sanitizeAuditDetail(detail: AuditEventDetail | undefined): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  if (!detail || typeof detail !== 'object') return safe;

  for (const [key, value] of Object.entries(detail as Record<string, unknown>)) {
    if (!AUDIT_DETAIL_KEYS.has(key)) continue;
    if (SECRET_KEY_NAME_RE.test(key)) continue;
    if (value === undefined || value === null) continue;

    if (typeof value === 'string') {
      safe[key] = scrubString(value);
    } else if (typeof value === 'number') {
      if (Number.isFinite(value)) safe[key] = value;
    } else if (typeof value === 'boolean') {
      safe[key] = value;
    } else if (Array.isArray(value)) {
      safe[key] = value
        .slice(0, AUDIT_DETAIL_ARRAY_LIMIT)
        .filter((item): item is string => typeof item === 'string')
        .map(scrubString);
    }
  }

  return safe;
}

export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  const eventType = event.eventType;
  const outcome: AuditOutcome = event.outcome ?? 'success';
  const severity: AuditEventSeverity =
    event.severity ?? (outcome === 'success' ? 'info' : 'warning');

  let detail: Record<string, unknown> = {};
  let endpoint = event.endpoint;
  let ipAddress: string | undefined;
  let userAgent: string | undefined;

  try {
    detail = sanitizeAuditDetail(event.detail);
    const request = event.request;
    if (request) {
      if (!endpoint) {
        try {
          endpoint = new URL(request.url).pathname;
        } catch {
          endpoint = undefined;
        }
      }
      ipAddress = getClientIp(request);
      userAgent = request.headers.get('user-agent') ?? undefined;
    }
  } catch (err) {
    logger.error({ error: err, eventType }, 'Failed to prepare audit event');
  }

  const resourceType =
    typeof detail['resourceType'] === 'string'
      ? detail['resourceType']
      : inferResourceType(eventType);
  const resourceUri = resourceUriFor({
    kind: resourceType,
    id: typeof detail['resourceId'] === 'string' ? detail['resourceId'] : null,
    workspaceId: event.organizationId ?? null,
  });
  const domainEventFields = domainEventAuditFields(mintAuditDomainEvent(event, outcome, detail));

  try {
    const detailsForSecurityLog: Record<string, unknown> = {
      ...detail,
      ...auditEnvelopeFields(event),
      ...domainEventFields,
    };
    if (typeof detail['resourceType'] === 'string') {
      detailsForSecurityLog['resource_type'] = detail['resourceType'];
    }
    if (typeof detail['resourceId'] === 'string') {
      detailsForSecurityLog['resource_id'] = detail['resourceId'];
    }
    if (resourceUri) detailsForSecurityLog['resource_uri'] = resourceUri;
    if (outcome !== 'success') {
      detailsForSecurityLog['outcome'] = outcome;
      detailsForSecurityLog['description'] = eventType;
    }

    await (event.db ?? getNeonDb()).execute(
      `INSERT INTO security_audit_logs (user_id, event_type, severity, ip_address, user_agent, endpoint, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        event.userId ?? null,
        eventType,
        severity,
        ipAddress ?? null,
        userAgent ?? null,
        endpoint ?? null,
        JSON.stringify(detailsForSecurityLog),
      ],
    );
    await markSecurityEventActivity();
  } catch (err) {
    logger.error({ error: err, eventType }, 'Failed to record audit event');
    if (event.required) throw err;
  }

  trackAuditedProductEvent({
    userId: event.userId,
    organizationId: event.organizationId ?? null,
    eventType,
    surface: event.surface ?? null,
    outcome,
    detail,
  });

  if (!event.organizationId) return;

  try {
    const enterpriseMetadata: Record<string, unknown> = {
      ...detail,
      ...auditEnvelopeFields(event),
      ...domainEventFields,
    };
    if (ipAddress) enterpriseMetadata['ipAddress'] = ipAddress;
    if (userAgent) enterpriseMetadata['userAgent'] = userAgent;
    if (resourceUri) enterpriseMetadata['resourceUri'] = resourceUri;

    await getNeonDb().query(
      `select public.record_enterprise_audit_event($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        event.organizationId,
        event.userId ?? null,
        event.surface ?? 'web',
        eventType,
        resourceType,
        detail['resourceId'] ?? null,
        outcome,
        severity,
        JSON.stringify(enterpriseMetadata),
      ],
    );
  } catch (err) {
    logger.error({ error: err, eventType }, 'Failed to record enterprise audit event');
    if (event.requireWorkspaceTrail) {
      throw createError
        .serviceUnavailable('The workspace audit trail is unavailable. Try again.')
        .asUserSafe();
    }
  }
}

function mintAuditDomainEvent(
  event: AuditEvent,
  outcome: AuditOutcome,
  detail: Record<string, unknown>,
): ReturnType<typeof auditDomainEvent> {
  try {
    const correlationId = event.correlationId ?? getRequestId() ?? undefined;
    return auditDomainEvent({
      eventType: event.eventType,
      outcome,
      userId: event.userId ?? null,
      organizationId: event.organizationId ?? null,
      resourceId: typeof detail['resourceId'] === 'string' ? detail['resourceId'] : null,
      occurredAt: new Date().toISOString(),
      ...(correlationId ? { correlationId } : {}),
      ...(event.causationId ? { causationId: event.causationId } : {}),
      ...(event.operationRef ? { operationRef: event.operationRef } : {}),
    });
  } catch (err) {
    logger.error(
      { error: err, eventType: event.eventType },
      'Failed to mint the audit domain event',
    );
    return null;
  }
}

function inferResourceType(eventType: AuditEventType): string {
  switch (eventType) {
    case 'login':
    case 'logout':
    case 'session_revoked':
    case 'device_authorization_approved':
    case 'device_authorization_denied':
      return 'session';
    case 'api_key_created':
    case 'api_key_revoked':
      return 'api_key';
    case 'connector_added':
    case 'connector_removed':
    case 'connector_authorization_started':
    case 'connector_setting_changed':
      return 'connector';
    case 'code_session_lifecycle_changed':
      return 'code_session';
    case 'agent_run_lifecycle_changed':
      return 'agent_run';
    case 'agent_computer_changed':
      return 'agent_computer';
    case 'member_invited':
    case 'member_role_changed':
    case 'member_removed':
    case 'member_joined':
    case 'member_invitation_declined':
      return 'organization_member';
    case 'plan_changed':
    case 'waitlist_access_redeemed':
    case 'checkout_started':
    case 'billing_portal_opened':
      return 'subscription';
    case 'mobile_purchase_verified':
      return 'mobile_iap_purchase';
    case 'refund_requested':
      return 'refund_request';
    case 'data_exported':
      return 'user_data';
    case 'account_deletion_requested':
    case 'account_deletion_cancelled':
      return 'account';
    case 'organization_deletion_requested':
    case 'organization_deletion_cancelled':
    case 'organization_deletion_blocked':
    case 'organization_deletion_completed':
      return 'organization';
    case 'two_factor_enabled':
    case 'two_factor_disabled':
    case 'two_factor_backup_codes_regenerated':
      return 'two_factor';
    case 'admin_policy_changed':
      return 'organization_policy';
    case 'sso_connection_created':
    case 'sso_connection_updated':
    case 'sso_connection_activated':
    case 'sso_connection_deactivated':
    case 'sso_connection_deleted':
      return 'sso_connection';
    case 'scim_token_created':
    case 'scim_token_revoked':
      return 'scim_token';
    case 'directory_sync_connection_created':
    case 'directory_sync_connection_deleted':
      return 'directory_sync_connection';
    case 'scim_membership_granted':
    case 'scim_membership_revoked':
      return 'organization_member';
    case 'scim_user_provisioned':
    case 'scim_user_updated':
    case 'scim_user_deprovisioned':
      return 'scim_provisioned_user';
    case 'scim_group_provisioned':
    case 'scim_group_updated':
    case 'scim_group_deprovisioned':
    case 'scim_group_role_mapping_changed':
    case 'workspace_group_changed':
      return 'scim_group';
    case 'project_shared':
    case 'project_unshared':
    case 'project_member_access_changed':
      return 'project';
    case 'agent_shared':
    case 'agent_ownership_transferred':
      return 'agent';
    case 'plugin_installed':
    case 'plugin_removed':
    case 'plugin_setting_changed':
      return 'plugin';
    case 'plugin_marketplace_changed':
      return 'plugin_marketplace';
    case 'privacy_request_submitted':
      return 'privacy_request';
    case 'organization_share_granted':
    case 'organization_share_revoked':
      return 'organization_share';
    case 'share_link_created':
    case 'share_link_updated':
    case 'share_link_revoked':
      return 'share_link';
    case 'support_action_proposed':
    case 'support_action_confirmed':
      return 'support_action';
    case 'skill_installed':
    case 'skill_uninstalled':
      return 'skill';
    case 'remote_pairing_initiated':
    case 'remote_pairing_claimed':
      return 'remote_pairing';
    case 'step_up_challenged':
    case 'step_up_satisfied':
    case 'step_up_failed':
      return 'step_up';
    case 'identity_linked':
    case 'identity_unlinked':
      return 'identity';
    case 'device_renamed':
    case 'device_trust_revoked':
      return 'device';
    case 'refresh_family_compromised':
      return 'refresh_token_family';
    case 'encryption_key_rotated':
    case 'encryption_key_provisioned':
    case 'encryption_key_revoked':
      return 'encryption_key';
    case 'data_region_change_requested':
    case 'data_region_change_cancelled':
    case 'data_region_changed':
      return 'data_region';
    case 'provider_egress_refused':
      return 'provider_egress';
    case 'tool_executed':
    case 'tool_approval_decided':
      return 'tool';
    case 'browser_action':
      return 'browser';
    case 'computer_use_action':
      return 'computer_use';
    case 'data_accessed':
      return 'user_data';
    case 'audit_destination_configured':
    case 'audit_destination_deleted':
      return 'audit_destination';
    case 'developer_webhook_configured':
    case 'developer_webhook_deleted':
      return 'developer_webhook';
    case 'developer_project_created':
      return 'developer_project';
    case 'account_security_enabled':
    case 'account_security_disabled':
    case 'account_security_credential_added':
    case 'account_security_credential_removed':
    case 'account_security_recovery_keys_replaced':
    case 'account_security_recovery_started':
    case 'account_security_recovery_cancelled':
    case 'account_security_recovery_completed':
    case 'account_security_session_verified':
    case 'account_security_verification_failed':
      return 'account_security';
    case 'sso_jit_membership_granted':
    case 'sso_jit_membership_refused':
      return 'organization_member';
    case 'retention_policy_changed':
    case 'domain_retention_sweep_completed':
      return 'organization_retention';
    case 'admin_api_key_created':
    case 'admin_api_key_revoked':
      return 'admin_api_key';
    case 'ediscovery_export':
    case 'deletion_blocked_by_legal_hold':
      return 'legal_hold';
    case 'dlp_content_blocked':
      return 'dlp';
    case 'feature_flag_changed':
    case 'feature_flag_override_changed':
      return 'feature_flag';
    case 'usage_promotion_changed':
    case 'usage_limit_reset_applied':
      return 'usage_promotion';
    case 'schedule_missed_execution':
      return 'scheduled_task';
    case 'event_trigger_created':
    case 'event_trigger_updated':
    case 'event_trigger_deleted':
      return 'event_trigger';
    case 'background_job_retried':
      return 'background_job';
    default:
      return 'unknown';
  }
}
