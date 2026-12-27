import 'server-only';
import { isPlatformLeverKey } from './platform-lever-key';
import { isRouteOverrideFlagKey } from './route-override-key';

import { ADS_STANDING_OVERRIDE_KEYS, adsFlagDefinition } from '@/lib/ads/flags';

import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';

import { advisoryTargetingRefusal } from './advisory-flag-scope';
import { BILLING_UPGRADES_OPEN_FLAG_KEY, billingUpgradesOpenDefinition } from './billing-upgrades';
import { USAGE_PROMOTIONS_FLAG_KEY, usagePromotionsDefinition } from './usage-promotions';
import { CLOUD_COMPUTER_FLAG_KEY, cloudComputerFlagDefinition } from './cloud-computer';
import { COUNCIL_RELEASE_FLAG_KEY, councilReleaseDefinition } from './council';
import {
  STORE_TEST_PURCHASES_FLAG_KEY,
  storeTestPurchasesDefinition,
} from './store-test-purchases';
import {
  FLAG_OFF_VARIANT,
  FLAG_ON_VARIANT,
  type FlagDefinition,
  type FlagDefinitionInput,
  type FlagOverrideInput,
} from './flag-definition';
import {
  archiveFlagDefinition,
  archiveStaleFlagDefinition,
  deleteFlagOverride,
  ensureFlagDefinition,
  getFlagDefinition,
  insertFlagDefinition,
  setFlagKillSwitch,
  updateFlagDefinition,
  upsertFlagOverride,
} from './flag-store';
import { killSwitchDefinition } from './kill-switches';
import { archivableStaleFlags, findStaleFlags, type StaleFlag } from './stale-flags';
import {
  versionDisableBlockers,
  versionDisableDescription,
  withVersionDisable,
  withoutVersionDisable,
  type FeatureVersionDisable,
} from './version-disable';

const FLAG_RESOURCE_TYPE = 'feature_flag';
const FLAG_ADMIN_SURFACE = 'operator';

interface AdminActor {
  userId: string;
  request: Request;
}

const COMPARED_FIELDS = [
  'description',
  'killSwitch',
  'variants',
  'defaultVariant',
  'rules',
  'expiresAt',
  'maturity',
  'channel',
  'availability',
  'owner',
] as const satisfies readonly (keyof FlagDefinitionInput)[];

function changedFields(before: FlagDefinition, after: FlagDefinitionInput): string[] {
  return COMPARED_FIELDS.filter(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );
}

async function auditFlagChange(
  actor: AdminActor,
  definition: FlagDefinition,
  status: string,
  changedKeys: readonly string[],
  change?: { before: string; after: string },
): Promise<void> {
  await recordAuditEvent({
    userId: actor.userId,
    eventType: 'feature_flag_changed',
    severity: definition.killSwitch || status === 'archived' ? 'warning' : 'info',
    request: actor.request,
    surface: FLAG_ADMIN_SURFACE,
    detail: {
      resourceType: FLAG_RESOURCE_TYPE,
      resourceId: definition.key,
      status,
      changedKeys: [...changedKeys],
      ...(change ? { changesBefore: [change.before], changesAfter: [change.after] } : {}),
      enabled: !definition.killSwitch,
      version: String(definition.version),
    },
  });
}

function refusePlatformLever(key: string): void {
  if (isPlatformLeverKey(key)) {
    throw createError.conflict(
      'This is a platform lever. Change it from the platform levers control, which checks its confirmation and deployment pin.',
    );
  }
  if (isRouteOverrideFlagKey(key)) {
    throw createError.conflict(
      'This is a route override. Change it from the routing control, which checks its health gate, confirmation and step-up.',
    );
  }
}

function refuseAdvisoryTargeting(input: FlagDefinitionInput): void {
  const refusal = advisoryTargetingRefusal(input);
  if (refusal) throw createError.conflict(refusal);
}

export async function createFlag(
  actor: AdminActor,
  input: FlagDefinitionInput,
): Promise<FlagDefinition> {
  refusePlatformLever(input.key);
  refuseAdvisoryTargeting(input);
  const created = await insertFlagDefinition(input);
  if (!created) throw createError.conflict(`A flag named ${input.key} already exists`);
  await auditFlagChange(actor, created, 'created', COMPARED_FIELDS);
  return created;
}

export async function updateFlag(
  actor: AdminActor,
  input: FlagDefinitionInput,
  expectedVersion: number,
): Promise<FlagDefinition> {
  refusePlatformLever(input.key);
  refuseAdvisoryTargeting(input);
  const before = await getFlagDefinition(input.key);
  if (!before || before.archivedAt !== null)
    throw createError.notFound('No active flag by that name');
  const updated = await updateFlagDefinition(input, expectedVersion);
  if (!updated) {
    throw createError.conflict('The flag changed since it was loaded. Reload it and try again.');
  }
  await auditFlagChange(actor, updated, 'updated', changedFields(before, input));
  return updated;
}

export const KILL_SWITCH_ENGAGED = 'engaged';
export const KILL_SWITCH_RELEASED = 'released';

function killSwitchState(engaged: boolean): string {
  return engaged ? KILL_SWITCH_ENGAGED : KILL_SWITCH_RELEASED;
}

export async function toggleFlagKillSwitch(
  actor: AdminActor,
  key: string,
  killSwitch: boolean,
): Promise<FlagDefinition> {
  refusePlatformLever(key);
  const before = await getFlagDefinition(key);
  const updated = await setFlagKillSwitch(key, killSwitch);
  if (!updated) throw createError.notFound('No active flag by that name');
  await auditFlagChange(actor, updated, killSwitch ? 'killed' : 'restored', ['killSwitch'], {
    before: killSwitchState(before?.killSwitch ?? false),
    after: killSwitchState(killSwitch),
  });
  return updated;
}

/**
 * Flip a named kill switch whether or not anybody created the flag first. An
 * incident is the wrong moment to discover that the switch for the capability
 * you need off was never defined, so the definition is created open and closed
 * in the same request.
 */
export async function engageKillSwitch(
  actor: AdminActor,
  key: string,
  description: string,
  engaged: boolean,
): Promise<FlagDefinition> {
  const definition = await ensureFlagDefinition(killSwitchDefinition(key, description));
  if (!definition) {
    throw createError.internal('The switch could not be prepared. Nothing was changed.');
  }
  if (definition.killSwitch === engaged) return definition;
  return toggleFlagKillSwitch(actor, key, engaged);
}

export const BILLING_UPGRADES_OPENED_STATUS = 'upgrades_opened';
export const BILLING_UPGRADES_CLOSED_STATUS = 'upgrades_closed';

/**
 * Open paid upgrades to every account, or put them back behind an access code.
 * The switch is created closed if nobody has flipped it before, and opening it
 * also releases its kill switch, since a switch left killed would read closed
 * while this reported it open.
 */
export async function setBillingUpgradesOpen(
  actor: AdminActor,
  open: boolean,
): Promise<FlagDefinition> {
  return setGlobalSwitch(actor, {
    definition: billingUpgradesOpenDefinition(),
    key: BILLING_UPGRADES_OPEN_FLAG_KEY,
    on: open,
    status: open ? BILLING_UPGRADES_OPENED_STATUS : BILLING_UPGRADES_CLOSED_STATUS,
  });
}

export const USAGE_PROMOTIONS_ON_STATUS = 'usage_promotions_on';
export const USAGE_PROMOTIONS_OFF_STATUS = 'usage_promotions_off';

/**
 * The master switch for usage-limit promotions: off, no banked reset can be used
 * and no uplift raises a limit, whatever the promotions and grants say.
 */
export async function setUsagePromotionsOn(
  actor: AdminActor,
  on: boolean,
): Promise<FlagDefinition> {
  return setGlobalSwitch(actor, {
    definition: usagePromotionsDefinition(),
    key: USAGE_PROMOTIONS_FLAG_KEY,
    on,
    status: on ? USAGE_PROMOTIONS_ON_STATUS : USAGE_PROMOTIONS_OFF_STATUS,
  });
}

/** One platform-wide on/off flag with its own console control, changed and audited the same way. */
async function setGlobalSwitch(
  actor: AdminActor,
  input: { definition: FlagDefinitionInput; key: string; on: boolean; status: string },
): Promise<FlagDefinition> {
  const prepared = await ensureFlagDefinition(input.definition);
  if (!prepared) {
    throw createError.internal('The switch could not be prepared. Nothing was changed.');
  }
  const defaultVariant = input.on ? FLAG_ON_VARIANT : FLAG_OFF_VARIANT;
  const killSwitch = input.on ? false : prepared.killSwitch;
  if (prepared.defaultVariant === defaultVariant && prepared.killSwitch === killSwitch) {
    return prepared;
  }
  const {
    version,
    archivedAt: _archivedAt,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...stored
  } = prepared;
  const updated = await updateFlagDefinition({ ...stored, defaultVariant, killSwitch }, version);
  if (!updated) {
    throw createError.conflict('The switch changed while it was being written. Try again.');
  }
  await recordAuditEvent({
    userId: actor.userId,
    eventType: 'feature_flag_changed',
    severity: 'warning',
    request: actor.request,
    surface: FLAG_ADMIN_SURFACE,
    detail: {
      resourceType: FLAG_RESOURCE_TYPE,
      resourceId: input.key,
      status: input.status,
      changedKeys: changedFields(prepared, { ...stored, defaultVariant, killSwitch }),
      enabled: input.on,
      version: String(updated.version),
    },
  });
  return updated;
}

/**
 * Close one capability for one range of builds. This is the response to a
 * release that shipped broken: the affected builds stop being offered the
 * thing, every other build keeps it, and nobody has to wait for a store review
 * or a forced update. The switch is created open if it did not exist, so an
 * incident is not the moment to discover nobody defined it.
 */
export async function disableFeatureForVersions(
  actor: AdminActor,
  disable: FeatureVersionDisable,
): Promise<FlagDefinition> {
  const [blocker] = versionDisableBlockers(disable);
  if (blocker !== undefined) throw createError.badRequest(blocker);
  const key = withVersionDisable(null, disable).key;
  const prepared = await ensureFlagDefinition(
    killSwitchDefinition(key, versionDisableDescription(disable)),
  );
  if (!prepared) {
    throw createError.internal('The switch could not be prepared. Nothing was changed.');
  }
  const updated = await updateFlagDefinition(
    withVersionDisable(prepared, disable),
    prepared.version,
  );
  if (!updated) {
    throw createError.conflict('The switch changed while it was being written. Try again.');
  }
  await auditFlagChange(actor, updated, `disabled_for_versions:${disable.incident}`, [
    'rules',
    'description',
  ]);
  return updated;
}

/**
 * Lift one incident's range. Every other range on the same switch stays closed,
 * because two builds can be broken at once and clearing one is not clearing
 * both.
 */
export async function clearFeatureVersionDisable(
  actor: AdminActor,
  key: string,
  incident: string,
): Promise<FlagDefinition> {
  const existing = await getFlagDefinition(key);
  if (!existing || existing.archivedAt !== null) {
    throw createError.notFound('No active flag by that name');
  }
  const cleared = withoutVersionDisable(existing, incident);
  if (!cleared) throw createError.notFound('That incident holds nothing off on this switch');
  const updated = await updateFlagDefinition(cleared, existing.version);
  if (!updated) {
    throw createError.conflict('The switch changed while it was being written. Try again.');
  }
  await auditFlagChange(actor, updated, `version_disable_cleared:${incident}`, ['rules']);
  return updated;
}

export async function cleanUpStaleFlags(
  actor: AdminActor,
  definitions: readonly FlagDefinition[],
  nowMs: number = Date.now(),
): Promise<{ archived: StaleFlag[]; retained: StaleFlag[] }> {
  const stale = findStaleFlags(definitions, nowMs);
  const archivable = archivableStaleFlags(stale);
  const versions = new Map(definitions.map((definition) => [definition.key, definition.version]));
  const archived: StaleFlag[] = [];
  for (const flag of archivable) {
    const expectedVersion = versions.get(flag.key);
    if (expectedVersion === undefined) continue;
    const definition = await archiveStaleFlagDefinition(flag.key, {
      expectedVersion,
      keepRestrictedSubjects: flag.reason === 'fully_rolled_out',
    });
    if (!definition) continue;
    await auditFlagChange(actor, definition, `archived_stale:${flag.reason}`, []);
    archived.push(flag);
  }
  const archivedKeys = new Set(archived.map((flag) => flag.key));
  return { archived, retained: stale.filter((flag) => !archivedKeys.has(flag.key)) };
}

export async function archiveFlag(actor: AdminActor, key: string): Promise<FlagDefinition> {
  refusePlatformLever(key);
  const archived = await archiveFlagDefinition(key);
  if (!archived) throw createError.notFound('No active flag by that name');
  await auditFlagChange(actor, archived, 'archived', []);
  return archived;
}

async function auditOverride(
  actor: AdminActor,
  key: string,
  status: 'set' | 'removed',
  subject: FlagOverrideInput['subject'],
  subjectId: string,
  variant?: string,
): Promise<void> {
  await recordAuditEvent({
    userId: actor.userId,
    eventType: 'feature_flag_override_changed',
    request: actor.request,
    surface: FLAG_ADMIN_SURFACE,
    ...(subject === 'workspace' ? { organizationId: subjectId } : {}),
    detail: {
      resourceType: FLAG_RESOURCE_TYPE,
      resourceId: key,
      status,
      scope: subject,
      ...(subject === 'workspace' ? { organizationId: subjectId } : { targetUserId: subjectId }),
      ...(variant ? { variant } : {}),
    },
  });
}

// Naming an account here is the whole operator action, so the definition it
// needs is created off on first use: a deployment nobody has prepared would
// otherwise report the account allowed while every purchase was still refused.
// Switches an operator opens for one account before anyone flipped them for
// everyone; each is created in its closed state, so the override is the only
// thing it admits. Council is the exception: it ships open, so its flag is
// created on and the override narrows or keeps one subject.
const STANDING_OVERRIDE_DEFINITIONS: Readonly<Record<string, () => FlagDefinitionInput>> = {
  [STORE_TEST_PURCHASES_FLAG_KEY]: storeTestPurchasesDefinition,
  [BILLING_UPGRADES_OPEN_FLAG_KEY]: () => billingUpgradesOpenDefinition(false),
  [CLOUD_COMPUTER_FLAG_KEY]: cloudComputerFlagDefinition,
  [COUNCIL_RELEASE_FLAG_KEY]: councilReleaseDefinition,
  // The ads pilot: every switch opens for one test account while it stays closed for everyone.
  ...Object.fromEntries(
    ADS_STANDING_OVERRIDE_KEYS.map((key) => [key, () => adsFlagDefinition(key)]),
  ),
};

export async function setFlagOverride(
  actor: AdminActor,
  key: string,
  input: FlagOverrideInput,
): Promise<void> {
  refusePlatformLever(key);
  const standing = STANDING_OVERRIDE_DEFINITIONS[key];
  const definition = standing
    ? await ensureFlagDefinition(standing())
    : await getFlagDefinition(key);
  if (!definition || definition.archivedAt !== null) {
    throw createError.notFound('No active flag by that name');
  }
  if (!definition.variants.includes(input.variant)) {
    throw createError.badRequest(`Flag ${key} declares no variant ${input.variant}`);
  }
  if ((await upsertFlagOverride(key, input)) === false) {
    throw createError.notFound('No active flag by that name');
  }
  await auditOverride(actor, key, 'set', input.subject, input.subjectId, input.variant);
}

export async function removeFlagOverride(
  actor: AdminActor,
  key: string,
  subject: FlagOverrideInput['subject'],
  subjectId: string,
): Promise<void> {
  refusePlatformLever(key);
  const removed = await deleteFlagOverride(key, subject, subjectId);
  if (removed === 0) throw createError.notFound('No override for that subject');
  await auditOverride(actor, key, 'removed', subject, subjectId);
}
