import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  PLATFORM_ADMIN_ENV_VAR,
  isPlatformAdmin,
} from '@/features/admin/lib/platform-admin-access';
import { staffActorRole } from '@/features/admin/lib/staff-capabilities';
import {
  STAFF_LIMIT_COUNT_MAX,
  STAFF_LIMIT_DEFINITIONS,
  STAFF_LIMIT_MONEY_MAX,
  STAFF_MONEY_ACTIONS,
  TEST_ACCOUNT_OVERRIDE_DAYS_RANGE,
  isStaffLimitKey,
  staffLimitFor,
  staffLimitMeasure,
  staffMoneyTotalFor,
  type StaffLimitKey,
  type StaffLimitedAction,
} from '@/features/admin/lib/staff-limit-definitions';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  auditViewerOf,
  readLastAuditedChanges,
  readNewestAuditRecord,
  type AuditViewer,
  type LastAuditedChange,
} from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';
import type { StaffContext } from '@/lib/server/staff-access';

export const STAFF_LIMITS_RESOURCE_ID = 'staff_limits';
const STAFF_LIMITS_EVENT = 'admin_policy_changed';
/** Marks a limits record as written by the console, which the rollback source requires. */
const STAFF_LIMITS_SOURCE = 'operator';

export type StaffLimitValues = Record<StaffLimitKey, number>;

export interface StaffLimitsView {
  limits: StaffLimitValues;
  lastChange: LastAuditedChange | null;
  /** The values the last change replaced, which a rollback restores. */
  rollback: Partial<StaffLimitValues> | null;
}

/** The actor of a limited write: the account and what the staff console resolved it to. */
export interface LimitedActor {
  userId: string;
  staff: StaffContext;
}

/** What one reservation took from one day's count, so a failed write can give it back. */
export interface LimitReservation {
  key: StaffLimitKey;
  /** The UTC calendar day the amount was counted against, as `YYYY-MM-DD`. */
  day: string;
  amount: number;
}

export type LimitDecision =
  | { limited: false }
  | {
      limited: true;
      /** The limit the action was measured against. */
      key: StaffLimitKey;
      /** The day's count after this action, for a count limit; null for an amount. */
      used: number | null;
      max: number;
      /** The role's daily money total after this action, for a money action. */
      dailyTotal: { key: StaffLimitKey; used: number; max: number } | null;
      /** Everything this check counted, for `releaseLimit`. */
      reservations: LimitReservation[];
    };

function readLimitsSql(lock: boolean): string {
  return `select ${STAFF_LIMIT_DEFINITIONS.map((definition) => definition.key).join(', ')}
  from public.staff_limits
 where id${lock ? ' for update' : ''}`;
}

// A day is the UTC calendar day, so it is the same for every staff member and
// every instance. The `where` clauses make the count refuse at the limit instead
// of passing it (on the first row of the day and on every later one), and the
// row lock serialises two concurrent writes by one actor.
const RESERVE_DAILY = `
  insert into public.staff_limit_usage (actor_user_id, limit_key, usage_day, used)
  select $1::text, $2::text, (now() at time zone 'utc')::date, $4::bigint
   where $4::bigint <= $3::bigint
  on conflict (actor_user_id, limit_key, usage_day)
  do update set used = public.staff_limit_usage.used + $4::bigint
  where public.staff_limit_usage.used + $4::bigint <= $3::bigint
  returning used, usage_day::text as usage_day`;

const RELEASE_DAILY = `
  update public.staff_limit_usage
     set used = greatest(used - $4::bigint, 0)
   where actor_user_id = $1 and limit_key = $2 and usage_day = $3::date`;

function toWholeNumber(value: unknown): number | null {
  const number = typeof value === 'string' ? Number(value) : value;
  return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 ? number : null;
}

/**
 * The stored limits. A missing row or an unreadable value throws: a limit is
 * never replaced by a number in code, so the write it guards is refused instead.
 * `lock` takes the row lock a change holds until it commits.
 */
export async function readStaffLimits(
  db: DatabaseAdapter = getNeonDb(),
  options: { lock?: boolean } = {},
): Promise<StaffLimitValues> {
  let row: Record<string, unknown> | undefined;
  try {
    [row] = await db.query<Record<string, unknown>>(readLimitsSql(options.lock === true));
  } catch {
    throw createError.serviceUnavailable('The staff limits could not be read. Nothing changed.');
  }
  const limits: Partial<StaffLimitValues> = {};
  for (const { key } of STAFF_LIMIT_DEFINITIONS) {
    const value = toWholeNumber(row?.[key]);
    if (value === null) {
      throw createError.serviceUnavailable('The staff limits could not be read. Nothing changed.');
    }
    limits[key] = value;
  }
  return limits as StaffLimitValues;
}

/**
 * The declared default of each limit: the column default the migration set, read from
 * the database so the registry shows it without repeating a number kept here. A column
 * whose default is not a plain whole number is left out.
 */
export async function readStaffLimitDefaults(
  db: DatabaseAdapter = getNeonDb(),
): Promise<Partial<StaffLimitValues>> {
  const rows = await db.query<{ column_name: string; column_default: string | null }>(
    `select column_name, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'staff_limits'
        and column_name = any($1::text[])`,
    [STAFF_LIMIT_DEFINITIONS.map((definition) => definition.key)],
  );
  const defaults: Partial<StaffLimitValues> = {};
  for (const row of rows) {
    const value = toWholeNumber(row.column_default);
    if (isStaffLimitKey(row.column_name) && value !== null) defaults[row.column_name] = value;
  }
  return defaults;
}

const NEEDS_THE_CEO = 'This action needs the CEO.';

function positiveWhole(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

async function reserve(
  db: DatabaseAdapter,
  actorUserId: string,
  key: StaffLimitKey,
  amount: number,
  max: number,
): Promise<{ used: number; reservation: LimitReservation } | null> {
  const [reserved] = await db.query<{ used: number | string; usage_day: string }>(RESERVE_DAILY, [
    actorUserId,
    key,
    max,
    amount,
  ]);
  const used = toWholeNumber(reserved?.used);
  if (used === null || typeof reserved?.usage_day !== 'string') return null;
  return { used, reservation: { key, day: reserved.usage_day, amount } };
}

/**
 * The part of `checkLimit` that counts nothing: the role must have a limit for the
 * action and a money amount may not pass its per-action maximum. A page asks for
 * a fresh proof only after this passes, so a request that is certain to be
 * refused never prompts for one. A count limit is not read here, since only the
 * reservation can say whether a slot is left.
 */
export async function assertWithinAmountLimit(
  input: { actor: LimitedActor; action: StaffLimitedAction; quantity?: number },
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  const { actor, action } = input;
  if (actor.staff.kind === 'platform_admin') return;
  const definition = staffLimitFor(actor.staff.role, action);
  if (!definition) throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
  if (definition.measure !== 'microusd_per_action') return;
  const { quantity } = input;
  if (!positiveWhole(quantity)) {
    throw createError
      .validation('The amount must be a positive whole number of micro-dollars.')
      .asUserSafe();
  }
  const max = (await readStaffLimits(db))[definition.key];
  if (quantity > max) {
    throw createError.forbidden('This amount is above your limit. It needs the CEO.').asUserSafe();
  }
}

/**
 * Enforce what the actor's role may do. A platform admin is not limited. Any
 * other role needs a limit for the action, or is refused: holding a capability
 * is not authority over an action the role has no limit for.
 *
 * A money action is measured twice, in micro-dollars: against the role's
 * per-action amount, and against the role's daily money total, which every money
 * action by that actor adds to. A count action adds `quantity` (default 1) to the
 * day's count. Both counts are rows in `staff_limit_usage`, so `db` is required
 * and must be the transaction handle of the write it limits: a write that rolls
 * back leaves no count, and a count never exists without its write. A write that
 * cannot join a transaction (one that calls a provider) reserves with a handle of
 * its own and gives the amount back with `releaseLimit` if the write fails.
 *
 * A refusal is user-safe and says the CEO is needed: the staff member already
 * holds the capability, so it reveals nothing new.
 */
export async function checkLimit(
  input: { actor: LimitedActor; action: StaffLimitedAction; quantity?: number },
  db: DatabaseAdapter,
): Promise<LimitDecision> {
  const { actor, action } = input;
  if (actor.staff.kind === 'platform_admin') return { limited: false };
  const role = actor.staff.role;

  const definition = staffLimitFor(role, action);
  if (!definition) throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
  const limits = await readStaffLimits(db);
  const max = limits[definition.key];

  if (definition.measure === 'microusd_per_action') {
    const quantity = input.quantity;
    if (!positiveWhole(quantity)) {
      throw createError
        .validation('The amount must be a positive whole number of micro-dollars.')
        .asUserSafe();
    }
    if (quantity > max) {
      throw createError
        .forbidden('This amount is above your limit. It needs the CEO.')
        .asUserSafe();
    }
    const total = staffMoneyTotalFor(role);
    if (!(STAFF_MONEY_ACTIONS as readonly string[]).includes(action) || !total) {
      throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
    }
    const totalMax = limits[total.key];
    const counted = await reserve(db, actor.userId, total.key, quantity, totalMax);
    if (!counted) {
      throw createError
        .forbidden('This would pass your daily limit for money paid out. It needs the CEO.')
        .asUserSafe();
    }
    return {
      limited: true,
      key: definition.key,
      used: null,
      max,
      dailyTotal: { key: total.key, used: counted.used, max: totalMax },
      reservations: [counted.reservation],
    };
  }

  if (definition.measure !== 'count_per_day')
    throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
  const quantity = input.quantity ?? 1;
  if (!positiveWhole(quantity)) {
    throw createError.validation('The count must be a positive whole number.').asUserSafe();
  }
  const counted = max < 1 ? null : await reserve(db, actor.userId, definition.key, quantity, max);
  if (!counted) {
    throw createError
      .forbidden('You have reached the daily limit for this action. It needs the CEO.')
      .asUserSafe();
  }
  return {
    limited: true,
    key: definition.key,
    used: counted.used,
    max,
    dailyTotal: null,
    reservations: [counted.reservation],
  };
}

/**
 * Give back what `checkLimit` counted, for a write that was reserved with its own
 * handle and then failed. A write that shared the transaction needs no release:
 * the rollback already removed the count.
 */
export async function releaseLimit(
  actor: LimitedActor,
  decision: LimitDecision,
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  if (!decision.limited) return;
  for (const { key, day, amount } of decision.reservations) {
    await db.execute(RELEASE_DAILY, [actor.userId, key, day, amount]);
  }
}

/**
 * Money, usage and override changes aimed at an account are for customers. A
 * staff member who could aim one at their own account, or at a colleague's,
 * would be paying themselves or a friend inside their own limit, so the target
 * may be neither the actor nor an account holding an active staff role, nor the
 * CEO's own (a platform admin). The CEO is not limited. A lookup that fails refuses: this never admits on an error.
 */
export async function assertTargetIsNotStaff(
  actor: LimitedActor,
  targetUserId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<void> {
  if (actor.staff.kind === 'platform_admin') return;
  if (!targetUserId || targetUserId === actor.userId) {
    throw createError
      .forbidden('This cannot be done on your own account. It needs the CEO.')
      .asUserSafe();
  }
  // The CEO holds no staff role row, so the allowlist is checked as well.
  if (isPlatformAdmin(targetUserId, process.env[PLATFORM_ADMIN_ENV_VAR])) {
    throw createError.forbidden('That account belongs to staff. It needs the CEO.').asUserSafe();
  }
  let rows: Array<{ user_id: string }>;
  try {
    rows = await db.query<{ user_id: string }>(
      'select user_id from public.staff_roles where user_id = $1 and revoked_at is null limit 1',
      [targetUserId],
    );
  } catch {
    throw createError
      .serviceUnavailable('The account could not be checked. Nothing changed.')
      .asUserSafe();
  }
  if (rows.length > 0) {
    throw createError.forbidden('That account belongs to staff. It needs the CEO.').asUserSafe();
  }
}

function encode(key: StaffLimitKey, value: number): string {
  return `${key}=${JSON.stringify(value)}`;
}

export function decodeStaffLimitChange(
  entries: readonly string[],
): Partial<StaffLimitValues> | null {
  const decoded: Record<string, unknown> = {};
  for (const entry of entries) {
    const split = entry.indexOf('=');
    const key = entry.slice(0, split);
    if (split <= 0 || !isStaffLimitKey(key)) return null;
    try {
      decoded[key] = JSON.parse(entry.slice(split + 1));
    } catch {
      return null;
    }
  }
  return Object.keys(decoded).length > 0 ? validateStaffLimitPatch(decoded) : null;
}

/** Throws on anything the table's own checks would refuse, before the write. */
export function validateStaffLimitPatch(input: Record<string, unknown>): Partial<StaffLimitValues> {
  const patch: Partial<StaffLimitValues> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!isStaffLimitKey(key)) {
      throw createError.validation(`${key} is not a staff limit.`);
    }
    // A count is stored in a 32-bit column; an amount of money in a 64-bit one.
    const measure = staffLimitMeasure(key);
    if (measure === 'days_per_override') {
      const { min, max } = TEST_ACCOUNT_OVERRIDE_DAYS_RANGE;
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
        throw createError.validation(
          `${key} must be a whole number of days from ${min} to ${max}.`,
        );
      }
      patch[key] = value;
      continue;
    }
    const ceiling = measure === 'count_per_day' ? STAFF_LIMIT_COUNT_MAX : STAFF_LIMIT_MONEY_MAX;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > ceiling) {
      throw createError.validation(`${key} must be a whole number of at least zero.`);
    }
    patch[key] = value;
  }
  return patch;
}

/**
 * The values a rollback restores: what the newest limits change replaced, and
 * only if that change is one the console itself wrote. The record must be a
 * `staff_limits` change from the operator surface, in a state a change leaves,
 * by a platform admin acting as one. A newest record that is anything else
 * leaves nothing to roll back; an older one is never used in its place, because
 * restoring stale limits silently is worse than refusing.
 */
async function readRollbackSource(db: DatabaseAdapter): Promise<Partial<StaffLimitValues> | null> {
  const row = await readNewestAuditRecord(
    STAFF_LIMITS_EVENT,
    STAFF_LIMITS_RESOURCE_ID,
    STAFF_LIMITS_RESOURCE_ID,
    db,
  );
  if (!row) return null;
  const { details } = row;
  if (!isPlatformAdmin(row.userId, process.env[PLATFORM_ADMIN_ENV_VAR])) return null;
  if (details['source'] !== STAFF_LIMITS_SOURCE) return null;
  if (details['actorRole'] !== staffActorRole({ kind: 'platform_admin' })) return null;
  if (details['status'] !== 'set' && details['status'] !== 'rolled_back') return null;
  const before = details['changesBefore'];
  if (!Array.isArray(before) || !before.every((entry) => typeof entry === 'string')) return null;
  try {
    return decodeStaffLimitChange(before as string[]);
  } catch {
    return null;
  }
}

export async function readStaffLimitsView(
  db: DatabaseAdapter = getNeonDb(),
  viewer?: AuditViewer,
): Promise<StaffLimitsView> {
  const [limits, lastChanges, rollback] = await Promise.all([
    readStaffLimits(db),
    readLastAuditedChanges(STAFF_LIMITS_EVENT, [STAFF_LIMITS_RESOURCE_ID], db, viewer),
    readRollbackSource(db),
  ]);
  return { limits, lastChange: lastChanges.get(STAFF_LIMITS_RESOURCE_ID) ?? null, rollback };
}

function requirePlatformAdminActor(actor: LimitedActor): void {
  if (actor.staff.kind !== 'platform_admin') {
    throw createError.forbidden('This needs the CEO.').asUserSafe();
  }
}

/**
 * Locks the limits row, writes what changed and writes its audit record on the
 * same handle. The record is required: if it cannot be written the transaction
 * rolls back and the limits do not change, so no limit moves unrecorded.
 */
async function applyLimitPatch(
  tx: DatabaseAdapter,
  actor: LimitedActor & { request: Request },
  checked: Partial<StaffLimitValues>,
  status: 'set' | 'rolled_back',
): Promise<void> {
  const before = await readStaffLimits(tx, { lock: true });
  const changed = STAFF_LIMIT_DEFINITIONS.map((definition) => definition.key).filter(
    (key) => checked[key] !== undefined && checked[key] !== before[key],
  );
  if (changed.length === 0) return;

  await tx.execute(
    `update public.staff_limits
        set ${changed.map((key, index) => `${key} = $${index + 1}`).join(', ')}, updated_at = now()
      where id`,
    changed.map((key) => checked[key]),
  );
  await recordAuditEvent({
    userId: actor.userId,
    eventType: STAFF_LIMITS_EVENT,
    severity: 'warning',
    request: actor.request,
    surface: 'operator',
    db: tx,
    required: true,
    detail: {
      resourceType: 'staff_limits',
      resourceId: STAFF_LIMITS_RESOURCE_ID,
      actorRole: staffActorRole(actor.staff),
      source: STAFF_LIMITS_SOURCE,
      status,
      changedKeys: changed,
      changesBefore: changed.map((key) => encode(key, before[key])),
      changesAfter: changed.map((key) => encode(key, checked[key] as number)),
    },
  });
}

/**
 * Change limits and audit each changed value with the old and new one. Only a
 * platform admin may: the limits bound what staff can do, so staff cannot raise
 * their own, whichever route calls this.
 */
export async function updateStaffLimits(
  actor: LimitedActor & { request: Request },
  patch: Partial<StaffLimitValues>,
  status: 'set' | 'rolled_back' = 'set',
  db: DatabaseAdapter = getNeonDb(),
): Promise<StaffLimitsView> {
  requirePlatformAdminActor(actor);
  const checked = validateStaffLimitPatch(patch);
  await db.transaction((tx) => applyLimitPatch(tx, actor, checked, status));
  return readStaffLimitsView(db, auditViewerOf(actor.staff));
}

/**
 * Restores the values the last console change replaced. The source is read in
 * the transaction that holds the limits row, so two rollbacks, or a rollback
 * and a change, cannot both act on the same record.
 */
export async function rollBackStaffLimits(
  actor: LimitedActor & { request: Request },
  db: DatabaseAdapter = getNeonDb(),
): Promise<StaffLimitsView> {
  requirePlatformAdminActor(actor);
  await db.transaction(async (tx) => {
    await readStaffLimits(tx, { lock: true });
    const source = await readRollbackSource(tx);
    if (!source) {
      throw createError.validation(
        'The staff limits have no recorded earlier value to roll back to.',
      );
    }
    await applyLimitPatch(tx, actor, source, 'rolled_back');
  });
  return readStaffLimitsView(db, auditViewerOf(actor.staff));
}
