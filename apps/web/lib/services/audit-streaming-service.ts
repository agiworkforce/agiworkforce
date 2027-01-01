import 'server-only';

import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { openEnvelope, sealEnvelope } from '@/lib/crypto/envelope';
import { logger } from '@/lib/logger';
import { assertResolvedPublicHostname } from '@/lib/egress-policy';
import { commitOrderCeiling } from '@/lib/server/commit-order';
import { getKeyValueStore } from '@/lib/server/key-value';
import {
  organizationKeyRing,
  withOrganizationKeyFence,
} from '@/lib/server/organization-encryption-keys';
import { buildBoundedDeliveryBody, deliverAuditBatch } from '@/lib/services/audit-streaming-proxy';

export const AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY = 'agi-audit-stream:active-organizations';

const NO_ACTIVE_DESTINATIONS = 0;

async function markAuditStreamActive(organizationId: string): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    await store.setAdd(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, organizationId);
  } catch (error) {
    logger.error({ error, organizationId }, 'Audit stream active-org marker set failed');
  }
}

async function markAuditStreamInactive(organizationId: string): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    await store.setRemove(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, organizationId);
  } catch (error) {
    logger.error({ error, organizationId }, 'Audit stream active-org marker clear failed');
  }
}

/** Whether a workspace streams its audit events. Null when the marker cannot answer. */
export async function hasActiveAuditStreamDestinations(): Promise<boolean | null> {
  try {
    const store = getKeyValueStore();
    if (!store) return null;
    return (await store.setSize(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY)) > NO_ACTIVE_DESTINATIONS;
  } catch (error) {
    logger.error({ error }, 'Audit stream active-org membership check failed');
    return null;
  }
}

/** Repairs the marker from what the database just listed: a write that failed, or a gone workspace. */
export async function rememberActiveAuditStreams(
  organizationIds: readonly string[],
): Promise<void> {
  try {
    const store = getKeyValueStore();
    if (!store) return;
    if (organizationIds.length === 0) {
      await store.delete(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY);
      return;
    }
    for (const organizationId of organizationIds) {
      await store.setAdd(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, organizationId);
    }
  } catch (error) {
    logger.error({ error }, 'Audit stream active-org marker repair failed');
  }
}

export interface AuditDestination {
  organizationId: string;
  endpointUrl: string;
  secretPrefix: string;
  enabled: boolean;
  lastDeliveredAt: string | null;
  lastAttemptAt: string | null;
  lastStatus: string | null;
  consecutiveFailures: number;
  createdAt: string;
}

/** Events per delivery, so one busy workspace cannot make a single POST enormous. */
export const AUDIT_STREAM_BATCH = 100;

/**
 * The contract a receiver is parsing against.
 *
 * Stamped on the envelope AND on every event, because a SIEM commonly splits
 * the batch and stores each event on its own; a version that lives only on the
 * envelope is lost the moment the record is separated from it, which is exactly
 * when a field change becomes unreadable. Additive changes keep this number;
 * removing or repurposing a field raises it.
 */
export const AUDIT_STREAM_SCHEMA = 'agiworkforce.enterprise-audit';
export const AUDIT_STREAM_SCHEMA_VERSION = 1;

/**
 * Failures before a destination is skipped for the run.
 *
 * A dead endpoint retried forever would consume the drain and starve every
 * other workspace. It is skipped, not disabled: an administrator's
 * configuration is not ours to switch off, and the console shows the failure
 * count so they can see why nothing is arriving.
 */
export const AUDIT_STREAM_FAILURE_CEILING = 20;

interface DestinationRow {
  organization_id: string;
  endpoint_url: string;
  secret_prefix: string;
  enabled: boolean;
  last_delivered_at: string | Date | null;
  last_delivered_id: string | null;
  last_attempt_at: string | Date | null;
  last_status: string | null;
  consecutive_failures: number;
  created_at: string | Date;
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function format(row: DestinationRow): AuditDestination {
  return {
    organizationId: row.organization_id,
    endpointUrl: row.endpoint_url,
    secretPrefix: row.secret_prefix,
    enabled: row.enabled,
    lastDeliveredAt: toIso(row.last_delivered_at),
    lastAttemptAt: toIso(row.last_attempt_at),
    lastStatus: row.last_status,
    consecutiveFailures: row.consecutive_failures,
    createdAt: toIso(row.created_at) ?? new Date(0).toISOString(),
  };
}

const PUBLIC_COLUMNS = `organization_id, endpoint_url, secret_prefix, enabled,
  last_delivered_at, last_delivered_id, last_attempt_at, last_status,
  consecutive_failures, created_at`;

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export interface GeneratedSecret {
  secret: string;
  hash: string;
  prefix: string;
}

/**
 * Mints a signing secret.
 *
 * Returned in full exactly once. Only the hash and an eight-character prefix
 * are stored, so the console can identify which secret is in use without being
 * able to show it, a secret a UI can re-display is a secret in a screenshot.
 */
export function generateSigningSecret(): GeneratedSecret {
  const secret = randomBytes(32).toString('hex');
  return { secret, hash: hashSecret(secret), prefix: secret.slice(0, 8) };
}

function auditSigningSecretContext(organizationId: string): string {
  return `organization-audit-destination:${organizationId}`;
}

async function sealAuditSigningSecret(
  db: DatabaseAdapter,
  organizationId: string,
  secret: string,
): Promise<string> {
  const { ring } = await organizationKeyRing(db, organizationId);
  return sealEnvelope(ring, secret, 'versioned', auditSigningSecretContext(organizationId));
}

async function openAuditSigningSecret(
  db: DatabaseAdapter,
  organizationId: string,
  ciphertext: string,
): Promise<string> {
  const { ring } = await organizationKeyRing(db, organizationId);
  return openEnvelope(ring, ciphertext, 'hex-triple', {
    value: auditSigningSecretContext(organizationId),
    acceptUnbound: false,
  }).plaintext;
}

export async function readAuditDestination(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<AuditDestination | null> {
  const [row] = await db.query<DestinationRow>(
    `select ${PUBLIC_COLUMNS} from public.organization_audit_destinations
      where organization_id = $1 limit 1`,
    [organizationId],
  );
  return row ? format(row) : null;
}

/**
 * Saves a destination, validating the URL as an egress target first.
 *
 * A customer-supplied URL points wherever they say. `assertResolvedPublicHostname`
 * resolves it and refuses any address that is private, loopback, or
 * link-local, so a workspace cannot use this to make the server fetch its own
 * internal network.
 */
export async function upsertAuditDestination(
  db: DatabaseAdapter,
  organizationId: string,
  input: { endpointUrl: string; enabled: boolean; createdByUserId: string },
): Promise<{ destination: AuditDestination; secret: string }> {
  await assertResolvedPublicHostname(input.endpointUrl);

  const minted = generateSigningSecret();
  const [row] = await withOrganizationKeyFence(db, organizationId, 'sealing', async (tx) => {
    const ciphertext = await sealAuditSigningSecret(tx, organizationId, minted.secret);
    return tx.query<DestinationRow>(
      `insert into public.organization_audit_destinations
         (organization_id, endpoint_url, secret_hash, secret_ciphertext, secret_prefix, enabled,
          created_by_user_id)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (organization_id) do update set
         endpoint_url         = excluded.endpoint_url,
         secret_hash          = excluded.secret_hash,
         secret_ciphertext    = excluded.secret_ciphertext,
         secret_prefix        = excluded.secret_prefix,
         enabled              = excluded.enabled,
         consecutive_failures = 0
       returning ${PUBLIC_COLUMNS}`,
      [
        organizationId,
        input.endpointUrl,
        minted.hash,
        ciphertext,
        minted.prefix,
        input.enabled,
        input.createdByUserId,
      ],
    );
  });
  if (!row) {
    throw new Error(`organization_audit_destinations upsert returned no row for ${organizationId}`);
  }
  if (input.enabled) {
    await markAuditStreamActive(organizationId);
  } else {
    await markAuditStreamInactive(organizationId);
  }
  return { destination: format(row), secret: minted.secret };
}

export async function setAuditDestinationEnabled(
  db: DatabaseAdapter,
  organizationId: string,
  enabled: boolean,
): Promise<AuditDestination | null> {
  const [row] = await db.query<DestinationRow>(
    `update public.organization_audit_destinations
        set enabled = $2,
            consecutive_failures = case when $2 then 0 else consecutive_failures end
      where organization_id = $1
      returning ${PUBLIC_COLUMNS}`,
    [organizationId, enabled],
  );
  if (!row) return null;
  if (enabled) {
    await markAuditStreamActive(organizationId);
  } else {
    await markAuditStreamInactive(organizationId);
  }
  return format(row);
}

export async function deleteAuditDestination(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<boolean> {
  await markAuditStreamInactive(organizationId);
  const rows = await db.query<{ organization_id: string }>(
    `delete from public.organization_audit_destinations
      where organization_id = $1 returning organization_id`,
    [organizationId],
  );
  return rows.length > 0;
}

export interface StreamableEvent {
  id: string;
  organization_id: string;
  actor_user_id: string | null;
  surface: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  outcome: string;
  severity: string;
  metadata: Record<string, unknown> | null;
  created_at: string | Date;
}

export interface DrainResult {
  organizationId: string;
  delivered: number;
  status: 'delivered' | 'nothing_due' | 'skipped' | 'failed';
  error: string | null;
  /** Events held for this destination because delivery has not succeeded. */
  buffered?: number;
}

/**
 * How long a destination may be behind before the outage is worth waking
 * someone for. Events are never dropped while it is down, so the alert is about
 * a receiver that has stopped reading, not about data loss.
 */
export const AUDIT_STREAM_CONTINUITY_ALERT_MINUTES = 60;

export interface AuditStreamContinuity {
  organizationId: string;
  buffered: number;
  oldestUndeliveredAt: string | null;
  behindMinutes: number | null;
  consecutiveFailures: number;
  /** Always true: a failed delivery holds the cursor instead of advancing it. */
  eventsRetained: boolean;
  alerting: boolean;
}

interface ContinuityRow {
  organization_id: string;
  buffered: string | number | null;
  oldest_undelivered_at: string | Date | null;
  consecutive_failures: number;
}

const MINUTE_MS = 60 * 1_000;

/**
 * An event written before migration 0512 has no position. All of those were committed when the
 * migration took its lock, so (created_at, id) reaches every one of them.
 */
const EVENT_BEFORE_POSITIONS_IS_DUE = `(
              d.last_delivered_at is null
              or d.last_delivered_id is null
              or (e.created_at, e.id) > (d.last_delivered_at, d.last_delivered_id)
            )`;

/**
 * What each destination is holding. A SIEM that stopped answering shows as a
 * growing backlog here rather than as silence, and the backlog is what proves
 * the events were buffered instead of dropped.
 */
export async function auditStreamContinuity(
  db: DatabaseAdapter,
  now: Date = new Date(),
  organizationId?: string,
): Promise<AuditStreamContinuity[]> {
  const rows = await db.query<ContinuityRow>(
    `select d.organization_id,
            count(e.id)::bigint as buffered,
            min(e.created_at) as oldest_undelivered_at,
            d.consecutive_failures
       from public.organization_audit_destinations d
       left join public.enterprise_audit_events e
         on e.organization_id = d.organization_id
        and (
          e.stream_position > coalesce(d.last_delivered_position, 0)
          or (
            e.stream_position is null
            and d.last_delivered_position is null
            and ${EVENT_BEFORE_POSITIONS_IS_DUE}
          )
        )
      where d.enabled = true
        ${organizationId === undefined ? '' : 'and d.organization_id = $1'}
      group by d.organization_id, d.consecutive_failures`,
    organizationId === undefined ? [] : [organizationId],
  );

  return rows.map((row) => {
    const parsed = typeof row.buffered === 'string' ? Number(row.buffered) : (row.buffered ?? 0);
    const buffered = Number.isFinite(parsed) ? Number(parsed) : 0;
    const oldest = toIso(row.oldest_undelivered_at);
    const behindMinutes =
      oldest === null ? null : Math.floor((now.getTime() - Date.parse(oldest)) / MINUTE_MS);
    return {
      organizationId: row.organization_id,
      buffered,
      oldestUndeliveredAt: oldest,
      behindMinutes,
      consecutiveFailures: row.consecutive_failures,
      eventsRetained: true,
      alerting:
        buffered > 0 &&
        behindMinutes !== null &&
        behindMinutes >= AUDIT_STREAM_CONTINUITY_ALERT_MINUTES,
    };
  });
}

interface CursorRow {
  endpoint_url: string;
  secret_hash: string;
  secret_ciphertext: string | null;
  last_delivered_position: string | null;
  consecutive_failures: number;
}

const EVENT_COLUMNS = `e.id, e.organization_id, e.actor_user_id, e.surface, e.action,
            e.resource_type, e.resource_id, e.outcome, e.severity, e.metadata, e.created_at`;

/**
 * The next events of one destination: those from before positions first, then by position up to
 * what is certainly committed. While a write of this workspace stays open, only the first kind.
 *
 * The old cursor is compared inside the database and never round-trips through JS. `timestamptz`
 * holds microseconds and a JS Date holds milliseconds, so passing it back as a parameter would
 * select its own row again on every drain.
 */
async function nextStreamEvents(
  db: DatabaseAdapter,
  organizationId: string,
  destination: CursorRow,
): Promise<StreamableEvent[]> {
  if (destination.last_delivered_position === null) {
    const unnumbered = await db.query<StreamableEvent>(
      `select ${EVENT_COLUMNS}
         from public.enterprise_audit_events e
         cross join public.organization_audit_destinations d
        where e.organization_id = $1
          and e.stream_position is null
          and d.organization_id = $1
          and d.secret_hash = $3
          and ${EVENT_BEFORE_POSITIONS_IS_DUE}
        order by e.created_at asc, e.id asc
        limit $2`,
      [organizationId, AUDIT_STREAM_BATCH, destination.secret_hash],
    );
    if (unnumbered.length > 0) return unnumbered;
  }

  const ceiling = await commitOrderCeiling(db, 'enterprise_audit', organizationId);
  if (ceiling === null) return [];
  return db.query<StreamableEvent>(
    `select ${EVENT_COLUMNS}
       from public.enterprise_audit_events e
       cross join public.organization_audit_destinations d
      where e.organization_id = $1
        and d.organization_id = $1
        and d.secret_hash = $3
        and e.stream_position > coalesce(d.last_delivered_position, 0)
        and e.stream_position <= $4::bigint
      order by e.stream_position asc
      limit $2`,
    [organizationId, AUDIT_STREAM_BATCH, destination.secret_hash, ceiling],
  );
}

/**
 * Sends one batch of new events to a workspace's destination.
 *
 * The cursor is the event's stream_position, drawn under a lock its writer holds
 * until it commits. A creation time is taken when the write starts, so an event
 * that commits late lands below a time the stream has already passed and would
 * never be sent.
 *
 * The cursor advances ONLY on a 2xx. A failed delivery leaves it where it was
 * so the same events are retried; an audit stream that drops events on a
 * transient error is worse than one that repeats them, because a receiver can
 * deduplicate on the event id and cannot recover what never arrived.
 *
 * Every read and write of a delivery is fenced by `secret_hash`, which each save
 * re-mints. A delivery that outlived its destination, because an administrator
 * removed it and added another meanwhile, therefore cannot move the
 * replacement's cursor or health past events it never received.
 *
 * The signing key is opened only for a delivery. The one-way hash is retained
 * for identification and integrity checks, but cannot sign a payload the
 * receiver can verify with the secret it was shown.
 */
export async function drainAuditDestination(
  db: DatabaseAdapter,
  organizationId: string,
  options: { now?: Date; fetchImpl?: typeof fetch } = {},
): Promise<DrainResult> {
  const now = options.now ?? new Date();

  const [row] = await db.query<CursorRow>(
    `select endpoint_url, secret_hash, secret_ciphertext,
            last_delivered_position::text as last_delivered_position, consecutive_failures
       from public.organization_audit_destinations
      where organization_id = $1 and enabled = true
      limit 1`,
    [organizationId],
  );

  if (!row) {
    return { organizationId, delivered: 0, status: 'skipped', error: 'No enabled destination.' };
  }

  if (row.consecutive_failures >= AUDIT_STREAM_FAILURE_CEILING) {
    return {
      organizationId,
      delivered: 0,
      status: 'skipped',
      error: `Skipped after ${row.consecutive_failures} failures in a row. Fix the endpoint and save the destination again.`,
    };
  }

  const events = await nextStreamEvents(db, organizationId, row);

  if (events.length === 0) {
    // Stamped even though nothing was sent: `last_attempt_at` is what rotates
    // the drain's fixed per-run budget across destinations, so a quiet
    // workspace that never advanced it would hold the head of the queue
    // forever and starve everyone behind it. `last_status` is left alone so
    // the console still shows the last real delivery outcome.
    await db.query(
      `update public.organization_audit_destinations
          set last_attempt_at = now()
        where organization_id = $1 and secret_hash = $2`,
      [organizationId, row.secret_hash],
    );
    return { organizationId, delivered: 0, status: 'nothing_due', error: null };
  }

  const timestamp = now.toISOString();
  const { body, sent } = buildBoundedDeliveryBody({
    schema: AUDIT_STREAM_SCHEMA,
    schemaVersion: AUDIT_STREAM_SCHEMA_VERSION,
    organizationId,
    deliveredAt: timestamp,
    events: events.map((event) => ({
      schema_version: AUDIT_STREAM_SCHEMA_VERSION,
      ...event,
      created_at: toIso(event.created_at),
    })),
  });

  let signingSecret: string;
  try {
    if (!row.secret_ciphertext) {
      throw new Error('The audit destination predates encrypted signing keys; rotate its secret.');
    }
    signingSecret = await openAuditSigningSecret(db, organizationId, row.secret_ciphertext);
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : String(caught);
    await db.query(
      `update public.organization_audit_destinations
          set last_attempt_at = now(), last_status = $2,
              consecutive_failures = consecutive_failures + 1
        where organization_id = $1 and secret_hash = $3`,
      [organizationId, error.slice(0, 300), row.secret_hash],
    );
    return { organizationId, delivered: 0, status: 'failed', error };
  }

  const { status, error, succeeded } = await deliverAuditBatch({
    endpointUrl: row.endpoint_url,
    secret: signingSecret,
    timestamp,
    body,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });

  // The cursor advances to the last event actually sent, never to the last one
  // read: a batch the ceiling shortened leaves the remainder for the next drain.
  const last = sent[sent.length - 1];

  if (succeeded && last) {
    await db.query(
      `update public.organization_audit_destinations
          set last_delivered_at = coalesce(
                (select created_at from public.enterprise_audit_events where id = $2),
                last_delivered_at),
              last_delivered_id = $2,
              last_delivered_position = greatest(
                last_delivered_position,
                (select stream_position from public.enterprise_audit_events where id = $2)),
              last_attempt_at = now(), last_status = $3, consecutive_failures = 0
        where organization_id = $1 and secret_hash = $4`,
      [organizationId, last.id, `HTTP ${status}`, row.secret_hash],
    );
    return { organizationId, delivered: sent.length, status: 'delivered', error: null };
  }

  // Cursor deliberately untouched: the same events are retried rather than
  // dropped. A receiver can deduplicate on the event id; it cannot recover what
  // never arrived.
  await db.query(
    `update public.organization_audit_destinations
        set last_attempt_at = now(), last_status = $2,
            consecutive_failures = consecutive_failures + 1
      where organization_id = $1 and secret_hash = $3`,
    [organizationId, (error ?? 'Delivery failed').slice(0, 300), row.secret_hash],
  );

  logger.warn(
    { organizationId, status, error, buffered: events.length },
    '[audit-stream] delivery failed; cursor held, events retained',
  );
  return { organizationId, delivered: 0, status: 'failed', error, buffered: events.length };
}

/**
 * Stalest destination first, not lowest id first.
 *
 * The caller takes a fixed prefix of this list, so a stable `organization_id`
 * ordering meant the same head drained on every run forever and every
 * destination past the cap received total silence at its SIEM, while the
 * console reported it healthy. Ordering by when each was last attempted makes
 * the fixed budget rotate over the whole tenant list instead.
 */
export async function listStreamingOrganizations(db: DatabaseAdapter): Promise<string[]> {
  const rows = await db.query<{ organization_id: string }>(
    `select organization_id from public.organization_audit_destinations
      where enabled = true and consecutive_failures < $1
      order by last_attempt_at asc nulls first, organization_id`,
    [AUDIT_STREAM_FAILURE_CEILING],
  );
  return rows.map((row) => row.organization_id);
}
