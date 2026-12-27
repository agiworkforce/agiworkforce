import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { normalizeModelId } from '@agiworkforce/types';

import { killSwitchConfirmation } from '@/features/admin/lib/operator-actions';
import { killSwitchReleaseConfirmation } from '@/features/admin/lib/kill-switch-phrase';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  clearFeatureVersionDisable,
  disableFeatureForVersions,
  engageKillSwitch,
} from '@/lib/feature-flags/flag-admin-service';
import {
  auditViewerOf,
  readLastAuditedChanges,
  readRecentAuditedChanges,
} from '@/lib/server/audit-last-change';
import { listFlagDefinitions } from '@/lib/feature-flags/flag-store';
import { INFERENCE_SWITCH_SUBJECTS } from '@/lib/feature-flags/inference-kill-switches';
import {
  ALL_KILL_SWITCH_CAPABILITIES,
  CAPABILITY_FLAG_PREFIX,
  activeKillSwitches,
  capabilityForKillSwitchKey,
  describeKillSwitchKey,
  capabilityFlagSuffix,
  capabilityKillSwitchKey,
  modelKillSwitchKey,
  providerKillSwitchKey,
  routeKillSwitchKey,
} from '@/lib/feature-flags/kill-switches';
import { listLockedDownTenants } from '@/lib/feature-flags/tenant-lockdown';
import type { FeatureVersionDisable } from '@/lib/feature-flags/version-disable';
import { withRateLimit } from '@/lib/rate-limit';

import { auditStaffChange, field, requireAdminStepUp } from '../../staff-actor';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const FLAG_CHANGED_EVENT = 'feature_flag_changed';
const KILL_SWITCH_STATUSES = ['killed', 'restored'] as const;
const RECENT_CHANGES_LIMIT = 10;

/**
 * A range narrows the switch to the builds that are broken. `reason` is said
 * back to whoever hits the gate, so it is a sentence and not an operator note;
 * `incident` is how support finds the rest of the story and how one incident's
 * range is lifted without touching another's.
 */
const RangeSchema = z
  .object({
    min: z.string().trim().min(1).max(32).optional(),
    max: z.string().trim().min(1).max(32).optional(),
    surfaces: z.array(z.string().trim().min(1).max(64)).max(16).optional(),
    reason: z.string().trim().min(1).max(500),
    incident: z.string().trim().min(1).max(64),
  })
  .strict();

const EngageSchema = z
  .object({
    scope: z.enum(['capability', 'model', 'provider', 'route']),
    subject: z.string().trim().min(1).max(200),
    engaged: z.boolean(),
    range: RangeSchema.optional(),
    confirm: z.string().max(300).optional(),
  })
  .strict();

const ClearSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    incident: z.string().trim().min(1).max(64),
    confirm: z.string().max(300).optional(),
  })
  .strict();

type EngageInput = z.infer<typeof EngageSchema>;
type RangeInput = z.infer<typeof RangeSchema>;

/** What the fresh proof is bound to; the page passes the same `scope:subject` string. */
function killSwitchTarget(input: EngageInput): string {
  return `${input.scope}:${input.subject}`;
}

function capabilityNamed(subject: string) {
  const capability = capabilityForKillSwitchKey(`${CAPABILITY_FLAG_PREFIX}${subject}`);
  if (!capability) throw createError.badRequest('No capability by that name');
  return capability;
}

function versionDisable(input: EngageInput, range: RangeInput): FeatureVersionDisable {
  if (input.scope !== 'capability') {
    throw createError.badRequest('Only a capability can be closed for a range of builds');
  }
  if (!input.engaged) {
    throw createError.badRequest(
      'A range closes a capability. Lift one with DELETE, which names the incident it belongs to.',
    );
  }
  return {
    capability: capabilityNamed(input.subject),
    surfaces: range.surfaces ?? [],
    minVersion: range.min ?? null,
    maxVersion: range.max ?? null,
    reason: range.reason,
    incident: range.incident,
  };
}

type InferenceScope = keyof typeof INFERENCE_SWITCH_SUBJECTS;

const INFERENCE_SWITCH_KEY: Readonly<Record<InferenceScope, (subject: string) => string>> = {
  model: modelKillSwitchKey,
  provider: providerKillSwitchKey,
  route: routeKillSwitchKey,
};

/**
 * Compared by switch key, so the subject the list shows is taken as well as the
 * catalog id it came from.
 */
function switchCatalogId(scope: InferenceScope, subject: string): string | undefined {
  const keyOf = INFERENCE_SWITCH_KEY[scope];
  return INFERENCE_SWITCH_SUBJECTS[scope].find((id) => keyOf(id) === keyOf(subject));
}

function assertSwitchIsRead(scope: InferenceScope, subject: string): void {
  if (switchCatalogId(scope, subject)) return;
  const canonical = scope === 'model' ? normalizeModelId(subject) : null;
  if (canonical && switchCatalogId('model', canonical)) {
    throw createError
      .badRequest(`Nothing was switched off. The catalog id of that model is ${canonical}.`)
      .asUserSafe();
  }
  throw createError
    .badRequest(
      scope === 'provider'
        ? 'Nothing was switched off. No route in the catalog runs through that provider.'
        : `Nothing was switched off. The catalog has no ${scope} by that id.`,
    )
    .asUserSafe();
}

function switchTarget(input: EngageInput): { key: string; description: string } {
  if (input.scope === 'capability') {
    return {
      key: capabilityKillSwitchKey(capabilityNamed(input.subject)),
      description: `Open unless the ${input.subject} capability is switched off.`,
    };
  }
  if (input.engaged) assertSwitchIsRead(input.scope, input.subject);
  return {
    key: INFERENCE_SWITCH_KEY[input.scope](input.subject),
    description:
      input.scope === 'model'
        ? `Open unless ${input.subject} is switched off.`
        : `Open unless the ${input.subject} ${input.scope} is switched off.`,
  };
}

/**
 * The one place that answers "what is switched off right now": every active
 * kill switch with what it covers and who it covers, plus the workspaces held
 * off by a lockdown. Without it an operator has to remember which of a hundred
 * flags were kill switches.
 */
async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'levers.manage');

  const definitions = await listFlagDefinitions();
  const active = activeKillSwitches(definitions);
  const [lastChanges, recent] = await Promise.all([
    readLastAuditedChanges(
      FLAG_CHANGED_EVENT,
      active.map((entry) => entry.key),
      undefined,
      auditViewerOf(auth.staff),
    ),
    readRecentAuditedChanges(
      FLAG_CHANGED_EVENT,
      KILL_SWITCH_STATUSES,
      RECENT_CHANGES_LIMIT,
      undefined,
      auditViewerOf(auth.staff),
    ),
  ]);
  return NextResponse.json(
    {
      active: active.map((entry) => ({ ...entry, lastChange: lastChanges.get(entry.key) ?? null })),
      recent: recent
        .map(({ resourceId, change }) => ({
          key: resourceId,
          ...describeKillSwitchKey(resourceId),
          lastChange: change,
        }))
        .filter((entry) => entry.scope !== 'other' && entry.scope !== 'tenant'),
      // Which workspaces a lockdown holds is the CEO's to see; the console panel never shows it.
      lockedDownTenants: auth.staff.kind === 'platform_admin' ? await listLockedDownTenants() : [],
      capabilities: ALL_KILL_SWITCH_CAPABILITIES.map((capability) =>
        capabilityFlagSuffix(capability),
      ),
    },
    { headers: NO_STORE },
  );
}

async function handleEngage(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'levers.manage');
  const { userId } = auth;

  const parsed = EngageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid kill switch request', parsed.error.flatten());
  }
  // Switching something off, and switching it back on, each reach everyone it
  // covers, so the operator types a phrase naming the subject in both
  // directions and the server checks it.
  const phrase = parsed.data.engaged
    ? killSwitchConfirmation(parsed.data.subject)
    : killSwitchReleaseConfirmation(parsed.data.subject);
  if (parsed.data.confirm?.trim() !== phrase) {
    throw createError.validation(`Type "${phrase}" to confirm.`);
  }
  const { range } = parsed.data;
  if (range) {
    const disable = versionDisable(parsed.data, range);
    await requireAdminStepUp(auth, request, 'admin.kill_switch', killSwitchTarget(parsed.data));
    const flag = await disableFeatureForVersions({ userId, request }, disable);
    await auditStaffChange(auth, request, {
      action: 'kill_switch_range_engaged',
      resourceType: 'kill_switch',
      resourceId: killSwitchTarget(parsed.data),
      before: [field('versionRange', null)],
      after: [field('versionRange', range)],
      severity: 'critical',
    });
    return NextResponse.json({ flag }, { headers: NO_STORE });
  }
  const target = switchTarget(parsed.data);
  const stored = (await listFlagDefinitions()).find((definition) => definition.key === target.key);
  // A switch can outlive its catalog entry, so what is stored decides what can be switched back on.
  if (!parsed.data.engaged && parsed.data.scope !== 'capability' && !stored) {
    throw createError.notFound('Nothing by that id is switched off').asUserSafe();
  }
  await requireAdminStepUp(auth, request, 'admin.kill_switch', killSwitchTarget(parsed.data));
  const flag = await engageKillSwitch(
    { userId, request },
    target.key,
    target.description,
    parsed.data.engaged,
  );
  // A request for the state the switch already holds changes nothing, so it records nothing.
  if ((stored?.killSwitch ?? false) !== flag.killSwitch) {
    await auditStaffChange(auth, request, {
      action: parsed.data.engaged ? 'kill_switch_engaged' : 'kill_switch_released',
      resourceType: 'kill_switch',
      resourceId: killSwitchTarget(parsed.data),
      before: [field('engaged', stored?.killSwitch ?? false)],
      after: [field('engaged', flag.killSwitch)],
      severity: 'critical',
    });
  }
  return NextResponse.json({ flag }, { headers: NO_STORE });
}

/**
 * Lift one incident's range. Every other range on the same switch stays closed,
 * because two builds can be broken at once and clearing one is not clearing
 * both.
 */
async function handleClear(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'levers.manage');
  const { userId } = auth;

  const parsed = ClearSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid kill switch request', parsed.error.flatten());
  }
  const key = capabilityKillSwitchKey(capabilityNamed(parsed.data.subject));
  // Lifting a range reopens the capability to the builds it held off: the same
  // typed phrase as switching back on, and the same fresh proof.
  const phrase = killSwitchReleaseConfirmation(parsed.data.subject);
  if (parsed.data.confirm?.trim() !== phrase) {
    throw createError.validation(`Type "${phrase}" to confirm.`);
  }
  await requireAdminStepUp(auth, request, 'admin.kill_switch', `capability:${parsed.data.subject}`);
  const flag = await clearFeatureVersionDisable({ userId, request }, key, parsed.data.incident);
  await auditStaffChange(auth, request, {
    action: 'kill_switch_range_lifted',
    resourceType: 'kill_switch',
    resourceId: `capability:${parsed.data.subject}`,
    before: [field('incident', parsed.data.incident)],
    after: [field('incident', null)],
    severity: 'critical',
  });
  return NextResponse.json({ flag }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleEngage);
export const DELETE = withErrorHandler(handleClear);
