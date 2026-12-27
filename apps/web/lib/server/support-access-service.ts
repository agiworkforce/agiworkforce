import 'server-only';

import { createHash } from 'node:crypto';

import {
  DEFAULT_SUPPORT_ACCESS_TTL_MS,
  MAX_SUPPORT_ACCESS_TTL_MS,
  MIN_SUPPORT_ACCESS_REASON_LENGTH,
  SUPPORT_ACCESS_PURPOSES,
  SUPPORT_ACCESS_SCOPES,
  type SupportAccessPurpose,
  type SupportAccessScope,
  type SupportAccessScopeWithAPage,
  type WorkspaceSupportAccessEntry,
  type WorkspaceSupportAccessPage,
  type WorkspaceSupportAccessStep,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { UNATTENDED_RUN_DENIED_STATUSES } from '@/lib/auth/account-lifecycle';
import { buildPage, decodeKeysetCursor } from '@/lib/identity/pagination';
import { logger } from '@/lib/logger';
import { MEMBERSHIP_STATUSES_THAT_MAY_ACT } from '@/lib/server/workspace-scope';
import { caseSenderSql, ownerWroteSignedInSql } from '@/lib/support/tickets/case-words';
import { REFERENCE_ID_PATTERN } from '@/lib/support/handoff/reference-id';

// A read the gate refuses is appended to the trail as well as a granted one, and
// each event carries the hash of the one before it, so a removed row leaves a
// break. A listing that leaves content out read none of it, so it appends nothing.

// The scope and purpose lists, and the request bounds below, are the wire
// contract the console builds its request from; this service enforces them.
export {
  DEFAULT_SUPPORT_ACCESS_TTL_MS,
  MAX_SUPPORT_ACCESS_TTL_MS,
  MIN_SUPPORT_ACCESS_REASON_LENGTH,
  SUPPORT_ACCESS_PURPOSES,
  SUPPORT_ACCESS_SCOPES,
  type SupportAccessPurpose,
  type SupportAccessScope,
} from '@agiworkforce/cloud-contracts';

// Google API Limited Use lets a person read Google user data only with the
// user's consent, for security or abuse investigation (a bug included), or to
// comply with law. A 'support' grant is none of those, so it never shows it.
const GOOGLE_USER_DATA_PURPOSES: ReadonlySet<SupportAccessPurpose> = new Set([
  'security',
  'abuse',
  'legal',
  'customer_consent',
]);

export const GOOGLE_USER_DATA_WITHHELD =
  'Withheld: this is Google user data, shown only under a security, abuse, legal or customer consent grant.';

export function grantMayReadGoogleUserData(grant: Pick<SupportAccessGrant, 'purpose'>): boolean {
  return GOOGLE_USER_DATA_PURPOSES.has(grant.purpose);
}

export type SupportAccessStatus = 'pending' | 'approved' | 'denied' | 'revoked' | 'expired';

export type SupportAccessEventName =
  'requested' | 'approved' | 'denied' | 'revoked' | 'expired' | 'accessed' | 'refused';

const MAX_SUPPORT_ACCESS_REASON_LENGTH = 2_000;
const MIN_TICKET_REF_LENGTH = 3;
const MAX_TICKET_REF_LENGTH = 128;
const GENESIS_HASH = '0'.repeat(64);
const SUPPORT_ACCESS_HASH_VERSION = 'agi:support-access-entry:v2';
const MAX_GRANT_PAGE = 100;
const MAX_EXPIRY_BATCH = 100;
const MAX_EVENT_PAGE = 1_000;

export interface SupportAccessGrant {
  id: string;
  organizationId: string;
  requestedByUserId: string;
  approvedByUserId: string | null;
  revokedByUserId: string | null;
  reason: string;
  ticketRef: string;
  purpose: SupportAccessPurpose;
  scopes: SupportAccessScope[];
  status: SupportAccessStatus;
  requestedAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface SupportAccessEvent {
  id: string;
  grantId: string | null;
  organizationId: string;
  actorUserId: string;
  event: SupportAccessEventName;
  resourceType: string | null;
  resourceId: string | null;
  rowCount: number | null;
  detail: Record<string, unknown>;
  occurredAt: string;
  previousHash: string;
  entryHash: string;
}

export class SupportAccessDeniedError extends Error {
  readonly organizationId: string;
  readonly scope: string;

  constructor(organizationId: string, scope: string, reason: string) {
    super(
      `Support access to workspace ${organizationId} for "${scope}" is refused: ${reason}. ` +
        'Request support access and have a second operator approve it.',
    );
    this.name = 'SupportAccessDeniedError';
    this.organizationId = organizationId;
    this.scope = scope;
  }
}

export class SupportAccessRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupportAccessRequestError';
  }
}

function isSupportAccessScope(value: unknown): value is SupportAccessScope {
  return typeof value === 'string' && (SUPPORT_ACCESS_SCOPES as readonly string[]).includes(value);
}

export function isSupportAccessPurpose(value: unknown): value is SupportAccessPurpose {
  return (
    typeof value === 'string' && (SUPPORT_ACCESS_PURPOSES as readonly string[]).includes(value)
  );
}

function assertPurpose(purpose: unknown): SupportAccessPurpose {
  if (!isSupportAccessPurpose(purpose)) {
    throw new SupportAccessRequestError(
      `Name the purpose of this access: ${SUPPORT_ACCESS_PURPOSES.join(', ').replaceAll('_', ' ')}.`,
    );
  }
  return purpose;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The desk shows a case by its reference, so a typed reference is kept as the id of its case. */
async function caseIdForReference(tx: DatabaseAdapter, ticketRef: string): Promise<string> {
  const reference = ticketRef.toUpperCase();
  if (!REFERENCE_ID_PATTERN.test(reference)) return ticketRef;
  const cases = await tx.query<{ id: string }>(
    `select ticket.id
       from public.support_handoff_sessions as session
       join public.support_tickets as ticket on ticket.handoff_session_id = session.id
      where session.reference_id = $1
      limit 2`,
    [reference],
  );
  return cases.length === 1 && cases[0] ? cases[0].id : ticketRef;
}

const NO_SUCH_CONSENT_CASE =
  'No support case has this reference. With the purpose customer consent, give the reference ' +
  '(AGI-…) or the id of the support case in which a member of this workspace, signed in, gave ' +
  'that consent.';

const NO_CONSENT_WORDS =
  'Nothing in this support case counts as consent. Only what the account holder wrote while ' +
  'signed in counts, and never in an account recovery request or an appeal. Ask the member to ' +
  'write in a support case of their own while signed in.';

const WRITER_NOT_A_MEMBER =
  'The person who wrote this support case is not an active member of this workspace with an open ' +
  'account now, so their words do not count as its consent.';

/**
 * Which condition a case fails, as far as the desk and the account lookup already show the same
 * operator: whether it exists and who wrote it, but not whether the membership or the account
 * is what is missing.
 */
async function consentRefusedToRequester(tx: DatabaseAdapter, ticketRef: string): Promise<string> {
  if (!UUID_RE.test(ticketRef)) return NO_SUCH_CONSENT_CASE;
  const [ticket] = await tx.query<{ written_signed_in: boolean }>(
    `select coalesce(${caseSenderSql('ticket')} = ticket.user_id, false)
              and ${ownerWroteSignedInSql('ticket')} as written_signed_in
       from public.support_tickets as ticket
      where ticket.id = $1`,
    [ticketRef],
  );
  if (!ticket) return NO_SUCH_CONSENT_CASE;
  return ticket.written_signed_in ? WRITER_NOT_A_MEMBER : NO_CONSENT_WORDS;
}

const CONSENT_REFUSED_TO_APPROVER =
  'The consent this request rests on does not count now. The member who wrote it, signed in, ' +
  'must still be an active member of this workspace with an open account. Deny this request.';

/**
 * Evidence for a 'customer_consent' grant. Consent has to be the customer's own
 * words, not the operator's account of them, so the ticket reference must be an
 * in-product support ticket (support_tickets.id) in which an active member of
 * the workspace, whose account is open, wrote while signed in: a recovery
 * request or an appeal names an account whoever sent it, and a visitor's words
 * stay a visitor's after an account adds their conversation. This proves who
 * wrote in the ticket; it cannot read whether the text actually consents, which
 * is what the second operator checks in that ticket before approving.
 *
 * Asked when access is requested and again when it is approved. The rows are held
 * until that commits, so nobody leaves or is suspended between the check and the
 * approval. A live grant is not asked again: it ends within eight hours, or when
 * it is revoked. Null when nobody's consent counts.
 */
async function consentingMember(
  tx: DatabaseAdapter,
  organizationId: string,
  ticketRef: string,
): Promise<string | null> {
  if (!UUID_RE.test(ticketRef)) return null;
  const [row] = await tx.query<{ user_id: string }>(
    `select ticket.user_id
       from public.support_tickets as ticket
       join public.organization_members as member
         on member.user_id = ticket.user_id
        and member.organization_id = $2
        and member.status = any ($3::text[])
       join public.profiles as profile
         on profile.id = member.user_id
        and coalesce(profile.account_status, '') <> all ($4::text[])
      where ticket.id = $1
        and ${caseSenderSql('ticket')} = member.user_id
        and ${ownerWroteSignedInSql('ticket')}
      limit 1
        for share of ticket, member, profile`,
    [ticketRef, organizationId, MEMBERSHIP_STATUSES_THAT_MAY_ACT, UNATTENDED_RUN_DENIED_STATUSES],
  );
  return row?.user_id ?? null;
}

export function parseSupportAccessScopes(value: unknown): SupportAccessScope[] {
  const raw = Array.isArray(value) ? value : [];
  const scopes = [...new Set(raw.filter(isSupportAccessScope))];
  if (scopes.length === 0) {
    throw new SupportAccessRequestError(
      `Name at least one scope to access: ${SUPPORT_ACCESS_SCOPES.join(', ').replaceAll('_', ' ')}.`,
    );
  }
  return scopes;
}

function assertReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < MIN_SUPPORT_ACCESS_REASON_LENGTH) {
    throw new SupportAccessRequestError(
      `State why this access is needed in at least ${MIN_SUPPORT_ACCESS_REASON_LENGTH} characters; ` +
        'the workspace reads this reason.',
    );
  }
  if (trimmed.length > MAX_SUPPORT_ACCESS_REASON_LENGTH) {
    throw new SupportAccessRequestError(
      `Reason is longer than ${MAX_SUPPORT_ACCESS_REASON_LENGTH} characters.`,
    );
  }
  return trimmed;
}

function assertTicketRef(ticketRef: string): string {
  const trimmed = ticketRef.trim();
  if (trimmed.length < MIN_TICKET_REF_LENGTH || trimmed.length > MAX_TICKET_REF_LENGTH) {
    throw new SupportAccessRequestError(
      `Name the ticket this access belongs to (${MIN_TICKET_REF_LENGTH}-${MAX_TICKET_REF_LENGTH} characters).`,
    );
  }
  return trimmed;
}

function assertTtl(ttlMs: number): number {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new SupportAccessRequestError(
      'Support access must last a positive number of milliseconds.',
    );
  }
  if (ttlMs > MAX_SUPPORT_ACCESS_TTL_MS) {
    throw new SupportAccessRequestError(
      `Support access may last at most ${MAX_SUPPORT_ACCESS_TTL_MS / 60_000} minutes; ` +
        'ask again if the work outlives it.',
    );
  }
  return Math.trunc(ttlMs);
}

interface GrantRow extends Record<string, unknown> {
  id: string;
  organization_id: string;
  requested_by_user_id: string;
  approved_by_user_id: string | null;
  revoked_by_user_id: string | null;
  reason: string;
  ticket_ref: string;
  purpose: string;
  scopes: string[];
  status: SupportAccessStatus;
  requested_at: string | Date;
  decided_at: string | Date | null;
  expires_at: string | Date | null;
  revoked_at: string | Date | null;
}

interface EventRow extends Record<string, unknown> {
  id: string | number;
  grant_id: string | null;
  organization_id: string;
  actor_user_id: string;
  event: SupportAccessEventName;
  resource_type: string | null;
  resource_id: string | null;
  row_count: number | string | null;
  detail: Record<string, unknown> | null;
  occurred_at: string | Date;
  previous_hash: string;
  entry_hash: string;
}

const APPROVAL_LAPSED = `status = 'approved' and expires_at <= now()`;

// An approval past its end is over whether or not the daily sweep has closed it, and a
// revocation stored after the end ended nothing.
const STATUS_NOW = `case when ${APPROVAL_LAPSED} or (status = 'revoked' and revoked_at >= expires_at)
  then 'expired' else status end`;

const GRANT_COLUMNS = `id, organization_id, requested_by_user_id, approved_by_user_id,
  revoked_by_user_id, reason, ticket_ref, purpose, scopes, ${STATUS_NOW} as status, requested_at,
  decided_at, expires_at, revoked_at`;

const EVENT_COLUMNS = `id, grant_id, organization_id, actor_user_id, event, resource_type,
  resource_id, row_count, detail, occurred_at, previous_hash, entry_hash`;

function iso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapGrant(row: GrantRow): SupportAccessGrant {
  return {
    id: row.id,
    organizationId: row.organization_id,
    requestedByUserId: row.requested_by_user_id,
    approvedByUserId: row.approved_by_user_id,
    revokedByUserId: row.revoked_by_user_id,
    reason: row.reason,
    ticketRef: row.ticket_ref,
    purpose: isSupportAccessPurpose(row.purpose) ? row.purpose : 'support',
    scopes: row.scopes.filter(isSupportAccessScope),
    status: row.status,
    requestedAt: iso(row.requested_at) ?? '',
    decidedAt: iso(row.decided_at),
    expiresAt: iso(row.expires_at),
    revokedAt: iso(row.revoked_at),
  };
}

function mapEvent(row: EventRow): SupportAccessEvent {
  return {
    id: String(row.id),
    grantId: row.grant_id,
    organizationId: row.organization_id,
    actorUserId: row.actor_user_id,
    event: row.event,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    rowCount: row.row_count === null ? null : Number(row.row_count),
    detail: row.detail ?? {},
    occurredAt: iso(row.occurred_at) ?? '',
    previousHash: row.previous_hash,
    entryHash: row.entry_hash,
  };
}

export interface SupportAccessEventInput {
  grantId: string | null;
  organizationId: string;
  actorUserId: string;
  event: SupportAccessEventName;
  resourceType?: string | null;
  resourceId?: string | null;
  rowCount?: number | null;
  detail?: Record<string, unknown>;
}

/**
 * The chained hash of one entry.
 *
 * Every field an auditor would care about is inside the digest, in a fixed
 * order, so editing any of them in place breaks the link. `occurredAt` is
 * included as the value the row stores rather than as the wall clock, so a
 * recomputation years later reproduces the same digest.
 */
export function supportAccessEntryHash(
  previousHash: string,
  entry: SupportAccessEventInput & { occurredAt: string },
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        SUPPORT_ACCESS_HASH_VERSION,
        ...hashedFields(previousHash, entry, canonicalJsonValue(entry.detail ?? {})),
      ]),
    )
    .digest('hex');
}

function hashedFields(
  previousHash: string,
  entry: SupportAccessEventInput & { occurredAt: string },
  detail: unknown,
): unknown[] {
  return [
    previousHash,
    entry.organizationId,
    entry.grantId ?? '',
    entry.actorUserId,
    entry.event,
    entry.resourceType ?? '',
    entry.resourceId ?? '',
    entry.rowCount ?? null,
    detail,
    entry.occurredAt,
  ];
}

function canonicalJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : canonicalJsonValue(item)));
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== undefined) sorted[key] = canonicalJsonValue(child);
    }
    return sorted;
  }
  return value;
}

function legacySupportAccessEntryHash(
  previousHash: string,
  entry: SupportAccessEventInput & { occurredAt: string },
): string {
  return createHash('sha256')
    .update(JSON.stringify(hashedFields(previousHash, entry, entry.detail ?? {})))
    .digest('hex');
}

async function appendEvent(tx: DatabaseAdapter, input: SupportAccessEventInput): Promise<string> {
  // Two appends that read the same tail would both link to it and fork the chain.
  await tx.query(
    `select pg_advisory_xact_lock(hashtextextended('agi:support-access-chain:' || $1, 0))`,
    [input.organizationId],
  );
  const [previous] = await tx.query<{ entry_hash: string }>(
    `select entry_hash from public.support_access_events
      where organization_id = $1
      order by id desc
      limit 1`,
    [input.organizationId],
  );
  const previousHash = previous?.entry_hash ?? GENESIS_HASH;
  const occurredAt = new Date().toISOString();
  const entryHash = supportAccessEntryHash(previousHash, { ...input, occurredAt });
  await tx.execute(
    `insert into public.support_access_events (
       grant_id, organization_id, actor_user_id, event, resource_type, resource_id,
       row_count, detail, occurred_at, previous_hash, entry_hash
     ) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)`,
    [
      input.grantId,
      input.organizationId,
      input.actorUserId,
      input.event,
      input.resourceType ?? null,
      input.resourceId ?? null,
      input.rowCount ?? null,
      JSON.stringify(input.detail ?? {}),
      occurredAt,
      previousHash,
      entryHash,
    ],
  );
  return entryHash;
}

export interface RequestSupportAccessInput {
  db: DatabaseAdapter;
  organizationId: string;
  requestedByUserId: string;
  reason: string;
  ticketRef: string;
  purpose: SupportAccessPurpose;
  scopes: readonly SupportAccessScope[];
}

export async function requestSupportAccess(
  input: RequestSupportAccessInput,
): Promise<SupportAccessGrant> {
  const reason = assertReason(input.reason);
  const typedRef = assertTicketRef(input.ticketRef);
  const purpose = assertPurpose(input.purpose);
  const scopes = parseSupportAccessScopes([...input.scopes]);

  return input.db.transaction(async (tx) => {
    const ticketRef = await caseIdForReference(tx, typedRef);
    const consentFrom =
      purpose === 'customer_consent'
        ? await consentingMember(tx, input.organizationId, ticketRef)
        : null;
    if (purpose === 'customer_consent' && !consentFrom) {
      throw new SupportAccessRequestError(await consentRefusedToRequester(tx, ticketRef));
    }
    const [row] = await tx.query<GrantRow>(
      `insert into public.support_access_grants
         (organization_id, requested_by_user_id, reason, ticket_ref, scopes, purpose)
       values ($1, $2, $3, $4, $5::text[], $6)
       returning ${GRANT_COLUMNS}`,
      [input.organizationId, input.requestedByUserId, reason, ticketRef, scopes, purpose],
    );
    if (!row)
      throw new SupportAccessRequestError('The request for support access was not recorded.');
    await appendEvent(tx, {
      grantId: row.id,
      organizationId: input.organizationId,
      actorUserId: input.requestedByUserId,
      event: 'requested',
      detail: { reason, ticketRef, purpose, scopes, ...(consentFrom ? { consentFrom } : {}) },
    });
    return mapGrant(row);
  });
}

export interface DecideSupportAccessInput {
  db: DatabaseAdapter;
  grantId: string;
  actorUserId: string;
  ttlMs?: number;
}

/**
 * Approval is the second pair of eyes, and it is the only place an expiry is
 * written. A requester who is also the approver is refused in this function and
 * again by a check constraint, because the property is worth nothing if it
 * holds only in the code path that happens to be in front of the database.
 * A customer's consent is looked up again here: since the request the member may
 * have left, or been suspended.
 */
export async function approveSupportAccess(
  input: DecideSupportAccessInput,
): Promise<SupportAccessGrant> {
  const ttlMs = assertTtl(input.ttlMs ?? DEFAULT_SUPPORT_ACCESS_TTL_MS);
  return input.db.transaction(async (tx) => {
    const grant = await loadGrantForUpdate(tx, input.grantId);
    if (grant.status !== 'pending') {
      throw new SupportAccessRequestError(
        `This support access is already ${grant.status}; only a waiting request can be approved.`,
      );
    }
    if (grant.requestedByUserId === input.actorUserId) {
      throw new SupportAccessRequestError(
        'Support access needs a second operator: the requester cannot approve their own access.',
      );
    }
    if (
      grant.purpose === 'customer_consent' &&
      !(await consentingMember(tx, grant.organizationId, grant.ticketRef))
    ) {
      throw new SupportAccessRequestError(CONSENT_REFUSED_TO_APPROVER);
    }
    const [row] = await tx.query<GrantRow>(
      `update public.support_access_grants
          set status = 'approved',
              approved_by_user_id = $2,
              decided_at = now(),
              expires_at = least(
                now() + make_interval(secs => $3::double precision / 1000),
                requested_at + make_interval(secs => $4::double precision / 1000)
              )
        where id = $1 and status = 'pending'
          and requested_at + make_interval(secs => $4::double precision / 1000) > now()
        returning ${GRANT_COLUMNS}`,
      [input.grantId, input.actorUserId, ttlMs, MAX_SUPPORT_ACCESS_TTL_MS],
    );
    // The row is held and pending, so only its age can keep it from being approved.
    if (!row) {
      const hours = MAX_SUPPORT_ACCESS_TTL_MS / 3_600_000;
      throw new SupportAccessRequestError(
        `This access was asked for more than ${hours} hours ago, and access always ends ` +
          `${hours} hours after it was asked for. Deny this request and make a new one.`,
      );
    }
    await appendEvent(tx, {
      grantId: row.id,
      organizationId: row.organization_id,
      actorUserId: input.actorUserId,
      event: 'approved',
      detail: {
        requestedBy: row.requested_by_user_id,
        purpose: mapGrant(row).purpose,
        expiresAt: iso(row.expires_at),
      },
    });
    return mapGrant(row);
  });
}

export async function denySupportAccess(
  input: DecideSupportAccessInput,
): Promise<SupportAccessGrant> {
  return input.db.transaction(async (tx) => {
    const [row] = await tx.query<GrantRow>(
      `update public.support_access_grants
          set status = 'denied', decided_at = now()
        where id = $1 and status = 'pending'
        returning ${GRANT_COLUMNS}`,
      [input.grantId],
    );
    if (!row) {
      throw new SupportAccessRequestError(
        'This request is not waiting for an answer any more, so it cannot be denied.',
      );
    }
    await appendEvent(tx, {
      grantId: row.id,
      organizationId: row.organization_id,
      actorUserId: input.actorUserId,
      event: 'denied',
      detail: { requestedBy: row.requested_by_user_id },
    });
    return mapGrant(row);
  });
}

async function closeLapsedGrant(
  tx: DatabaseAdapter,
  grantId: string,
): Promise<SupportAccessGrant | null> {
  const [row] = await tx.query<GrantRow>(
    `update public.support_access_grants
        set status = 'expired'
      where id = $1 and ${APPROVAL_LAPSED}
      returning ${GRANT_COLUMNS}`,
    [grantId],
  );
  if (!row) return null;
  await appendEvent(tx, {
    grantId: row.id,
    organizationId: row.organization_id,
    actorUserId: row.approved_by_user_id ?? row.requested_by_user_id,
    event: 'expired',
    detail: { expiresAt: iso(row.expires_at) },
  });
  return mapGrant(row);
}

/**
 * Ends a live access early. One that has run out ended by itself, so it is closed as expired
 * and the workspace never reads that somebody ended it.
 */
export async function revokeSupportAccess(
  input: DecideSupportAccessInput,
): Promise<SupportAccessGrant> {
  return input.db.transaction(async (tx) => {
    const lapsed = await closeLapsedGrant(tx, input.grantId);
    if (lapsed) return lapsed;
    const [row] = await tx.query<GrantRow>(
      `update public.support_access_grants
          set status = 'revoked', revoked_at = now(), revoked_by_user_id = $2
        where id = $1 and status in ('pending', 'approved')
        returning ${GRANT_COLUMNS}`,
      [input.grantId, input.actorUserId],
    );
    if (!row) {
      throw new SupportAccessRequestError(
        'This support access is not open any more, so there is nothing to revoke.',
      );
    }
    await appendEvent(tx, {
      grantId: row.id,
      organizationId: row.organization_id,
      actorUserId: input.actorUserId,
      event: 'revoked',
      detail: { requestedBy: row.requested_by_user_id, revokedAt: iso(row.revoked_at) },
    });
    return mapGrant(row);
  });
}

async function loadGrantForUpdate(
  tx: DatabaseAdapter,
  grantId: string,
): Promise<SupportAccessGrant> {
  const [row] = await tx.query<GrantRow>(
    `select ${GRANT_COLUMNS} from public.support_access_grants where id = $1 for update`,
    [grantId],
  );
  if (!row) throw new SupportAccessRequestError('No such support access exists.');
  return mapGrant(row);
}

export interface SupportAccessExpirySweep {
  expired: number;
  failed: number;
  more: boolean;
}

/**
 * Expiry is a state the trail has to carry, not a `where expires_at > now()`
 * nobody can read later. The sweep is idempotent and safe to run from the job
 * drain as often as it likes.
 */
export async function expireStaleSupportAccessGrants(
  db: DatabaseAdapter,
): Promise<SupportAccessExpirySweep> {
  const stale = await db.query<GrantRow>(
    `select ${GRANT_COLUMNS} from public.support_access_grants
      where ${APPROVAL_LAPSED}
      order by expires_at asc
      limit ${MAX_EXPIRY_BATCH + 1}`,
    [],
  );
  let expired = 0;
  let failed = 0;
  for (const row of stale.slice(0, MAX_EXPIRY_BATCH)) {
    try {
      const closed = await db.transaction((tx) => closeLapsedGrant(tx, row.id));
      if (closed) expired += 1;
    } catch (error) {
      failed += 1;
      logger.error(
        {
          grantId: row.id,
          organizationId: row.organization_id,
          error: error instanceof Error ? error.message : String(error),
        },
        'Support access grant could not be closed as expired; the rest continue',
      );
    }
  }
  return { expired, failed, more: stale.length > MAX_EXPIRY_BATCH };
}

export interface SupportAccessLookup {
  db: DatabaseAdapter;
  organizationId: string;
  actorUserId: string;
  scope: SupportAccessScope;
}

export async function findLiveSupportAccessGrant(
  lookup: SupportAccessLookup,
): Promise<SupportAccessGrant | null> {
  const [row] = await lookup.db.query<GrantRow>(
    `select ${GRANT_COLUMNS} from public.support_access_grants
      where organization_id = $1
        and status = 'approved'
        and expires_at > now()
        and requested_by_user_id = $2
        and $3 = any (scopes)
      order by expires_at desc
      limit 1`,
    [lookup.organizationId, lookup.actorUserId, lookup.scope],
  );
  return row ? mapGrant(row) : null;
}

export interface SupportAccessCoverageLookup {
  db: DatabaseAdapter;
  actorUserId: string;
  scope: SupportAccessScope;
  organizationIds: readonly string[];
}

/**
 * The live grant this operator holds over each of several workspaces at once.
 * A listing that spans tenants asks once rather than per row, and a workspace
 * missing from the result is one the operator holds nothing over.
 */
export async function findLiveSupportAccessGrants(
  lookup: SupportAccessCoverageLookup,
): Promise<Map<string, SupportAccessGrant>> {
  const organizationIds = [...new Set(lookup.organizationIds)];
  if (organizationIds.length === 0) return new Map();
  const rows = await lookup.db.query<GrantRow>(
    `select distinct on (organization_id) ${GRANT_COLUMNS}
       from public.support_access_grants
      where status = 'approved'
        and expires_at > now()
        and requested_by_user_id = $1
        and $2 = any (scopes)
        and organization_id = any ($3::uuid[])
      order by organization_id, expires_at desc`,
    [lookup.actorUserId, lookup.scope, organizationIds],
  );
  return new Map(rows.map((row) => [row.organization_id, mapGrant(row)]));
}

/**
 * The gate. Every support-principal read passes through here, and a read that
 * no live grant covers is refused AND recorded: the refusal is the row that
 * proves the boundary held, so it is written before the throw.
 */
export async function assertSupportAccess(
  lookup: SupportAccessLookup,
): Promise<SupportAccessGrant> {
  const grant = await findLiveSupportAccessGrant(lookup);
  if (grant) return grant;
  await lookup.db
    .transaction((tx) =>
      appendEvent(tx, {
        grantId: null,
        organizationId: lookup.organizationId,
        actorUserId: lookup.actorUserId,
        event: 'refused',
        resourceType: lookup.scope,
        detail: { scope: lookup.scope },
      }),
    )
    .catch((error: unknown) => {
      logger.error(
        { error, organizationId: lookup.organizationId, scope: lookup.scope },
        'Support access refusal could not be appended to the break-glass trail',
      );
    });
  throw new SupportAccessDeniedError(
    lookup.organizationId,
    lookup.scope,
    'no approved, unexpired grant covers it',
  );
}

export interface RecordSupportAccessInput {
  db: DatabaseAdapter;
  grant: SupportAccessGrant;
  actorUserId: string;
  resourceType: string;
  resourceId?: string | null;
  rowCount?: number | null;
  detail?: Record<string, unknown>;
}

export async function recordSupportDataAccess(input: RecordSupportAccessInput): Promise<void> {
  await input.db.transaction((tx) =>
    appendEvent(tx, {
      grantId: input.grant.id,
      organizationId: input.grant.organizationId,
      actorUserId: input.actorUserId,
      event: 'accessed',
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      rowCount: input.rowCount ?? null,
      detail: {
        ...input.detail,
        ticketRef: input.grant.ticketRef,
        purpose: input.grant.purpose,
      },
    }),
  );
}

export interface OperatorContentListing<T> {
  db: DatabaseAdapter;
  actorUserId: string;
  /** Narrowed, so the console can say what an access opens before anybody approves it. */
  scope: SupportAccessScopeWithAPage;
  resourceType: string;
  records: readonly T[];
  organizationIdOf: (record: T) => string | null;
  withoutContent: (record: T) => T;
  googleUserData?: {
    carries: (record: T) => boolean;
    withhold: (record: T) => T;
  };
}

export interface OperatorContentView<T> {
  records: T[];
  grantedOrganizationIds: string[];
  redactedCount: number;
  googleUserDataWithheldCount: number;
}

/**
 * An operator listing that spans tenants. A row whose workspace no live grant
 * covers is served without its content, a row carrying Google user data is
 * served without it unless the grant's purpose allows reading it, and each
 * workspace actually read is appended to that workspace's own trail under the
 * grant that allowed it.
 */
export async function readOperatorContentUnderGrants<T>(
  input: OperatorContentListing<T>,
): Promise<OperatorContentView<T>> {
  const organizationIds = input.records
    .map((record) => input.organizationIdOf(record))
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  const grants = await findLiveSupportAccessGrants({
    db: input.db,
    actorUserId: input.actorUserId,
    scope: input.scope,
    organizationIds,
  });

  const served = new Map<string, number>();
  const withheld = new Map<string, number>();
  for (const record of input.records) {
    const organizationId = input.organizationIdOf(record);
    const grant = organizationId ? grants.get(organizationId) : undefined;
    if (!organizationId || !grant) continue;
    served.set(organizationId, (served.get(organizationId) ?? 0) + 1);
    if (input.googleUserData?.carries(record) && !grantMayReadGoogleUserData(grant)) {
      withheld.set(organizationId, (withheld.get(organizationId) ?? 0) + 1);
    }
  }

  const recorded = new Set<string>();
  for (const [organizationId, rowCount] of served) {
    const grant = grants.get(organizationId);
    if (!grant) continue;
    const googleUserDataWithheld = withheld.get(organizationId) ?? 0;
    try {
      await recordSupportDataAccess({
        db: input.db,
        grant,
        actorUserId: input.actorUserId,
        resourceType: input.resourceType,
        rowCount,
        ...(googleUserDataWithheld > 0 ? { detail: { googleUserDataWithheld } } : {}),
      });
      recorded.add(organizationId);
    } catch (error) {
      logger.error(
        { error, organizationId, grantId: grant.id, resourceType: input.resourceType },
        'Operator content read could not be appended to the break-glass trail; serving it without content',
      );
    }
  }

  let redactedCount = 0;
  let googleUserDataWithheldCount = 0;
  const records = input.records.map((record) => {
    const organizationId = input.organizationIdOf(record);
    const grant = organizationId ? grants.get(organizationId) : undefined;
    if (!organizationId || !grant || !recorded.has(organizationId)) {
      redactedCount += 1;
      return input.withoutContent(record);
    }
    if (input.googleUserData?.carries(record) && !grantMayReadGoogleUserData(grant)) {
      googleUserDataWithheldCount += 1;
      return input.googleUserData.withhold(record);
    }
    return record;
  });

  return {
    records,
    grantedOrganizationIds: [...recorded].sort(),
    redactedCount,
    googleUserDataWithheldCount,
  };
}

export interface SupportAccessReadInput extends SupportAccessLookup {
  resourceType: string;
  resourceId?: string | null;
}

/**
 * Read one workspace's data as support: assert, run, record. A caller that
 * cannot be bothered to use this wrapper still hits the gate, because the key
 * material for the workspace is resolved through the same assertion.
 */
export async function withSupportAccess<T>(
  input: SupportAccessReadInput,
  read: (grant: SupportAccessGrant) => Promise<T>,
): Promise<T> {
  const grant = await assertSupportAccess(input);
  const result = await read(grant);
  await recordSupportDataAccess({
    db: input.db,
    grant,
    actorUserId: input.actorUserId,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    rowCount: Array.isArray(result) ? result.length : null,
  });
  return result;
}

export interface ListSupportAccessInput {
  db: DatabaseAdapter;
  organizationId?: string | null;
  status?: SupportAccessStatus | null;
  limit?: number;
}

export async function listSupportAccessGrants(
  input: ListSupportAccessInput,
): Promise<SupportAccessGrant[]> {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 50), 1), MAX_GRANT_PAGE);
  const rows = await input.db.query<GrantRow>(
    `select ${GRANT_COLUMNS} from public.support_access_grants
      where ($1::uuid is null or organization_id = $1)
        and ($2::text is null or ${STATUS_NOW} = $2)
      order by requested_at desc
      limit $3`,
    [input.organizationId ?? null, input.status ?? null, limit],
  );
  return rows.map(mapGrant);
}

export async function listSupportAccessEvents(
  db: DatabaseAdapter,
  organizationId: string,
  limit = 200,
  afterId = '0',
): Promise<SupportAccessEvent[]> {
  const rows = await db.query<EventRow>(
    `select ${EVENT_COLUMNS} from public.support_access_events
      where organization_id = $1 and id > $3::bigint
      order by id asc
      limit $2`,
    [organizationId, Math.min(Math.max(Math.trunc(limit), 1), MAX_EVENT_PAGE), afterId],
  );
  return rows.map(mapEvent);
}

/** Name and address of the operators behind these ids, for the console only. */
export async function readOperatorNames(
  db: DatabaseAdapter,
  userIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const rows = await db.query<{ id: string; display_name: string | null; email: string | null }>(
    `select id, display_name, email from public.profiles where id = any ($1::text[])`,
    [[...new Set(userIds)]],
  );
  return new Map(
    rows.flatMap((row) => {
      const name = row.display_name?.trim();
      const label = name && row.email ? `${name} (${row.email})` : name || row.email;
      return label ? [[row.id, label] as const] : [];
    }),
  );
}

export const WORKSPACE_SUPPORT_ACCESS_PAGE_SIZE = 20;

const RESOURCE_SCOPES: Readonly<Record<string, SupportAccessScope>> = {
  background_job: 'background_jobs',
};

interface WorkspaceEntryRow extends Record<string, unknown> {
  id: string | number;
  event: SupportAccessEventName;
  resource_type: string | null;
  row_count: number | string | null;
  occurred_at: string | Date;
  purpose: string | null;
  reason: string | null;
  scopes: unknown;
  approved: boolean | null;
  expires_at: string | null;
  revoked_at: string | null;
  end_logged: boolean;
  read_at: string | Date;
}

const isOver = (until: string | null, at: string | null): boolean =>
  until !== null && at !== null && Date.parse(until) <= Date.parse(at);

function workspaceStep(
  row: WorkspaceEntryRow,
  until: string | null,
  at: string | null,
): WorkspaceSupportAccessStep {
  if (row.event !== 'revoked') return row.event;
  if (!row.approved) return 'withdrawn';
  // A revocation after the end ended nothing: the access was over by itself.
  return isOver(until, at) ? 'expired' : 'revoked';
}

function dataOfEntry(row: WorkspaceEntryRow): SupportAccessScope[] {
  const named = row.resource_type
    ? (RESOURCE_SCOPES[row.resource_type] ?? row.resource_type)
    : undefined;
  if (isSupportAccessScope(named)) return [named];
  return Array.isArray(row.scopes) ? row.scopes.filter(isSupportAccessScope) : [];
}

function toWorkspaceEntry(row: WorkspaceEntryRow): WorkspaceSupportAccessEntry {
  const until = iso(row.expires_at);
  // An entry can wait for the log until after the end, so a revocation carries its own time.
  // Entries from before it did have only the time they were written.
  const at = iso(row.revoked_at ?? row.occurred_at);
  const step = workspaceStep(row, until, at);
  const accessUntil = row.event === 'approved' ? until : null;
  return {
    id: String(row.id),
    step,
    // This row is written up to a day after the access ended.
    at: (step === 'expired' ? until : null) ?? at ?? '',
    purpose: isSupportAccessPurpose(row.purpose) ? row.purpose : null,
    reason: row.reason,
    data: dataOfEntry(row),
    entriesRead: row.event === 'accessed' && row.row_count !== null ? Number(row.row_count) : null,
    accessUntil,
    ended: isOver(accessUntil, iso(row.read_at)),
    endLogged: row.end_logged,
  };
}

export class SupportAccessCursorError extends Error {
  constructor() {
    super('The page cursor is not valid.');
    this.name = 'SupportAccessCursorError';
  }
}

/**
 * The trail of one workspace for its owners and admins, newest first. `db` is their own scoped
 * connection, so the row policy of the trail applies beside the workspace named here. What was
 * asked for and when it ends come from the entries that logged them, never from the grant row:
 * that row can be rewritten, and these entries are hash-chained. The statement reads no account
 * id and no ticket: staff stay unnamed, and so does the member whose consent a request rests on.
 */
export async function listWorkspaceSupportAccess(
  db: DatabaseAdapter,
  organizationId: string,
  cursor: string | null = null,
  pageSize = WORKSPACE_SUPPORT_ACCESS_PAGE_SIZE,
): Promise<WorkspaceSupportAccessPage> {
  const before = cursor === null ? null : (decodeKeysetCursor(cursor)?.id ?? '');
  if (before !== null && !/^\d{1,18}$/.test(before)) throw new SupportAccessCursorError();
  const rows = await db.query<WorkspaceEntryRow>(
    `select entry.id, entry.event, entry.resource_type, entry.row_count, entry.occurred_at,
            asked.detail->>'purpose' as purpose, asked.detail->>'reason' as reason,
            asked.detail->'scopes' as scopes, approval.detail->>'expiresAt' as expires_at,
            entry.detail->>'revokedAt' as revoked_at, now() as read_at,
            approval.id is not null as approved,
            entry.event = 'approved' and exists (
              select 1 from public.support_access_events as logged
               where logged.grant_id = entry.grant_id
                 and logged.organization_id = entry.organization_id
                 and logged.event in ('revoked', 'expired')
            ) as end_logged
       from public.support_access_events as entry
       left join lateral (
         select logged.detail from public.support_access_events as logged
          where logged.grant_id = entry.grant_id
            and logged.organization_id = entry.organization_id
            and logged.event = 'requested'
          order by logged.id
          limit 1
       ) as asked on true
       left join lateral (
         select logged.id, logged.detail from public.support_access_events as logged
          where logged.grant_id = entry.grant_id
            and logged.organization_id = entry.organization_id
            and logged.event = 'approved'
          order by logged.id
          limit 1
       ) as approval on true
      where entry.organization_id = $1
        and ($2::bigint is null or entry.id < $2::bigint)
      order by entry.id desc
      limit $3`,
    [organizationId, before, pageSize + 1],
  );
  const page = buildPage(rows, pageSize, (row) => {
    const id = String(row.id);
    return { sortValue: id, id };
  });
  return { entries: page.items.map(toWorkspaceEntry), nextCursor: page.nextCursor };
}

export interface SupportAccessTrailVerification {
  organizationId: string;
  /** The entries read, which end at the broken one. */
  entries: number;
  intact: boolean;
  brokenAtEventId: string | null;
  reason: string | null;
}

/**
 * Recomputes the chain from the first event forward.
 *
 * `intact: false` does not say who broke it; it says the rows on disk are not
 * the rows that were written, which is the only claim a hash chain can make and
 * the only one worth publishing. `intact: true` says less: a chain computed again from a changed
 * entry on is intact too, and so is one whose newest entries were removed.
 */
export async function verifySupportAccessTrail(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<SupportAccessTrailVerification> {
  let previousHash = GENESIS_HASH;
  let entries = 0;
  let afterId = '0';
  let page: SupportAccessEvent[];
  do {
    page = await listSupportAccessEvents(db, organizationId, MAX_EVENT_PAGE, afterId);
    for (const entry of page) {
      entries += 1;
      const fault = faultOfEntry(previousHash, entry);
      if (fault) {
        return {
          organizationId,
          entries,
          intact: false,
          brokenAtEventId: entry.id,
          reason: fault,
        };
      }
      previousHash = entry.entryHash;
      afterId = entry.id;
    }
  } while (page.length === MAX_EVENT_PAGE);
  return { organizationId, entries, intact: true, brokenAtEventId: null, reason: null };
}

function faultOfEntry(previousHash: string, entry: SupportAccessEvent): string | null {
  if (entry.previousHash !== previousHash) {
    return 'an entry names a predecessor that is not the entry before it';
  }
  const reproduced =
    supportAccessEntryHash(previousHash, entry) === entry.entryHash ||
    legacySupportAccessEntryHash(previousHash, entry) === entry.entryHash;
  return reproduced ? null : 'an entry no longer hashes to the digest it was written with';
}
