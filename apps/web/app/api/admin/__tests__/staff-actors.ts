import { expect, vi } from 'vitest';

import {
  CAPABILITY_DEFINITIONS,
  STAFF_ROLES,
  adminRouteKey,
  requirementFor,
  type Capability,
  type HttpMethod,
  type StaffRole,
} from '@/features/admin/lib/staff-capabilities';
import { getClerkAuthUser } from '@/lib/api-auth';
import { resolveStaffContext, type StaffContext } from '@/lib/server/staff-access';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import type { StepUpAction } from '@/lib/server/step-up/actions';

/**
 * A test using this file mocks `@/lib/api-auth` (`getClerkAuthUser`,
 * `assertAccountActive`) and `@/lib/server/staff-access` (`resolveStaffContext`)
 * and nothing about the guard, so the route runs the real `requireStaffCapability`
 * and the role grid it reads is the shipped one.
 */
process.env['CSRF_SECRET'] ??= 'staff-route-test-secret-of-at-least-32-bytes';

export type ActorName = 'ceo' | StaffRole | 'nobody';

export const ACTOR_NAMES: readonly ActorName[] = ['ceo', ...STAFF_ROLES, 'nobody'];

const CONTEXTS: Record<ActorName, StaffContext | null> = {
  ceo: { kind: 'platform_admin' },
  support: { kind: 'staff', role: 'support', email: 'support@staff.test' },
  finance: { kind: 'staff', role: 'finance', email: 'finance@staff.test' },
  operations: { kind: 'staff', role: 'operations', email: 'operations@staff.test' },
  engineering: { kind: 'staff', role: 'engineering', email: 'engineering@staff.test' },
  analyst: { kind: 'staff', role: 'analyst', email: 'analyst@staff.test' },
  // A customer, an account with no role, or one whose email is not verified: the
  // resolver answers null for all of them.
  nobody: null,
};

export function userIdOf(actor: ActorName): string {
  return `user_${actor}`;
}

/** Sign the next request in as `actor`. */
export function actAs(actor: ActorName): void {
  vi.mocked(getClerkAuthUser).mockResolvedValue({
    userId: userIdOf(actor),
    sessionIdentity: { subject: userIdOf(actor), sessionId: null },
  } as never);
  vi.mocked(resolveStaffContext).mockResolvedValue(CONTEXTS[actor]);
}

/** The actors that pass a capability: the CEO and every role that holds it. */
export function actorsHolding(capability: Capability): ActorName[] {
  const roles = CAPABILITY_DEFINITIONS[capability].roles as readonly StaffRole[];
  return ['ceo', ...roles];
}

/** The capability the registry maps a route to; fails if the route needs the CEO only. */
export function capabilityOf(method: HttpMethod, route: string): Capability {
  const requirement = requirementFor(adminRouteKey(method, route));
  if (requirement === 'platform_admin_only' || requirement === 'org_admin') {
    throw new Error(`${method} ${route} is not mapped to a staff capability`);
  }
  return requirement;
}

/** A fresh proof for `action` bound to `resourceId`, as the page sends it. */
export function stepUpHeaders(
  actor: ActorName,
  action: StepUpAction,
  resourceId: string,
): Record<string, string> {
  const { token } = createStepUpGrant({
    userId: userIdOf(actor),
    action,
    resourceId,
    method: 'first_factor',
  });
  return { [STEP_UP_TOKEN_HEADER]: token };
}

/**
 * Every actor against one handler: those holding the capability the registry
 * names get past the gate (anything but 404), everyone else gets 404.
 */
export async function expectCapabilityGate(
  capability: Capability,
  call: () => Promise<Response>,
  onDenied?: () => void,
): Promise<void> {
  const allowed = new Set(actorsHolding(capability));
  for (const actor of ACTOR_NAMES) {
    actAs(actor);
    const response = await call();
    if (allowed.has(actor)) {
      expect(response.status, `${actor} should pass ${capability}`).not.toBe(404);
    } else {
      expect(response.status, `${actor} should get 404 for ${capability}`).toBe(404);
      onDenied?.();
    }
  }
}

/**
 * What `checkLimit` answers for a plan change: the CEO is not limited, anyone
 * else is counted against Finance's daily change limit. A test mocks
 * `@/lib/server/staff-limits` with this, so the route's call is what is observed.
 */
export async function planChangeDecision(...args: unknown[]): Promise<unknown> {
  const { actor } = args[0] as { actor: { staff: { kind: string } } };
  if (actor.staff.kind === 'platform_admin') return { limited: false };
  return {
    limited: true,
    key: 'finance_plan_changes_per_day',
    used: 1,
    max: 20,
    dailyTotal: null,
    reservations: [{ key: 'finance_plan_changes_per_day', day: '2026-12-08', amount: 1 }],
  };
}
