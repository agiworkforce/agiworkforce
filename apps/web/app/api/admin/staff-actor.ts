import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { NextRequest } from 'next/server';

import {
  PLATFORM_ADMIN_ACTOR_ROLE,
  roleHasCapability,
  staffActorRole,
  type Capability,
} from '@/features/admin/lib/staff-capabilities';
import type { StaffAuthResult } from '@/lib/auth-guards';
import { createError } from '@/lib/errors';
import { isFlagOwnedByAnotherControl } from '@/lib/feature-flags/flag-ownership';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { requireStepUp } from '@/lib/server/step-up-auth';
import type { StepUpAction } from '@/lib/server/step-up/actions';
import type { LimitedActor } from '@/lib/server/staff-limits';

export { PLATFORM_ADMIN_ACTOR_ROLE };

export function actorRoleOf(auth: StaffAuthResult): string {
  return staffActorRole(auth.staff);
}

/** Whether the actor holds `capability`: the CEO holds every one. */
export function actorHolds(auth: StaffAuthResult, capability: Capability): boolean {
  return auth.staff.kind === 'platform_admin' || roleHasCapability(auth.staff.role, capability);
}

export function limitedActorOf(auth: StaffAuthResult): LimitedActor {
  return { userId: auth.userId, staff: auth.staff };
}

/**
 * The fresh-proof gate every consequential console change passes after its
 * capability check and before its write. `resourceId` binds the proof to one
 * target and must be the exact string the page passed to `withStepUp`.
 */
export async function requireAdminStepUp(
  auth: StaffAuthResult,
  request: NextRequest,
  action: StepUpAction,
  resourceId: string,
): Promise<void> {
  await requireStepUp({
    userId: auth.userId,
    action,
    resourceId,
    request,
    endpoint: request.nextUrl.pathname,
  });
}

export interface StaffChange {
  /** A stable name for what happened, such as `flag_updated`. */
  action: string;
  resourceType: string;
  resourceId: string;
  /** The values the change replaced and the values it wrote, one `name=value` entry each. */
  before: readonly string[];
  after: readonly string[];
  severity?: 'low' | 'medium' | 'high' | 'critical';
  /** Further facts that carry no secret and no customer content. */
  extra?: Record<string, unknown>;
}

/**
 * One audit record per console change that names who did it and in which role.
 * The service that wrote the change may keep its own record (its readers key on
 * that record's shape), so this one sits under `admin_action` and never reuses
 * their event types or resource ids.
 */
export async function auditStaffChange(
  auth: StaffAuthResult,
  request: NextRequest,
  change: StaffChange,
  options: { required?: boolean; db?: DatabaseAdapter } = {},
): Promise<void> {
  await logSecurityEvent(
    {
      userId: auth.userId,
      eventType: 'admin_action',
      severity: change.severity ?? 'high',
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent') ?? undefined,
      endpoint: request.nextUrl.pathname,
      details: {
        action: change.action,
        actorRole: actorRoleOf(auth),
        targetType: change.resourceType,
        target: change.resourceId,
        before: [...change.before],
        after: [...change.after],
        ...change.extra,
      },
    },
    // A console change is not complete without its record, so a record that cannot be
    // written fails the change unless the caller says otherwise (an outcome noted after
    // an external write that already happened). Pass the write's transaction as `db`.
    { required: options.required ?? true, ...(options.db ? { db: options.db } : {}) },
  );
}

/** `name=value` for an audit before or after list, with the value as JSON. */
export function field(name: string, value: unknown): string {
  return `${name}=${JSON.stringify(value) ?? 'null'}`;
}

/**
 * A staff role with `flags.manage` changes an ordinary flag through the generic flag
 * routes. A flag another control owns (the billing gates, the platform levers, routing
 * and rollout, the kill switches) is changed from that control, so the generic route
 * refuses it to staff rather than let Engineering step around the capability, the
 * limit or the typed phrase that control carries. The CEO may.
 */
export function assertStaffMayChangeFlag(auth: StaffAuthResult, key: string): void {
  if (auth.staff.kind === 'platform_admin') return;
  if (isFlagOwnedByAnotherControl(key)) {
    throw createError
      .forbidden('This flag is changed from its own control. It needs the CEO.')
      .asUserSafe();
  }
}

/**
 * Runs a console route's staff guard before any refusal that could tell a caller the
 * route exists: a bad CSRF token (403) or a spent rate limit (429) would answer a
 * customer differently from a route that is not there. A refused guard still counts
 * the attempt against the rate limit, then answers with the guard's own refusal, so
 * the answer is the same 404 whatever the caller sent.
 */
export async function guardFirst<T>(request: NextRequest, guard: () => Promise<T>): Promise<T> {
  try {
    return await guard();
  } catch (error) {
    await withRateLimit(request, 'admin-operator');
    throw error;
  }
}
