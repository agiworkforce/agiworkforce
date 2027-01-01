import 'server-only';

import type { Capability } from '@/features/admin/lib/staff-capabilities';
import { createError } from '@/lib/errors';
import {
  readLastAuditedChanges,
  type AuditViewer,
  type LastAuditedChange,
} from '@/lib/server/audit-last-change';
import { recordAuditEvent } from '@/lib/security-audit';

import { FLAG_OFF_VARIANT, FLAG_ON_VARIANT } from './flag-definition';
import { ensureFlagDefinition, updateFlagDefinition } from './flag-store';
import {
  PLATFORM_LEVERS,
  platformLever,
  platformLeverDefinition,
  readStoredLever,
  rememberShownLever,
  resolveLever,
  type LeverResolution,
  type LeverSetting,
  type PlatformLever,
  type StoredLever,
} from './platform-levers';

const FLAG_CHANGED_EVENT = 'feature_flag_changed';

export interface LeverActor {
  userId: string;
  request: Request;
  /** Who reads the view this change returns; absent means a staff reader, who is not shown emails. */
  viewer?: AuditViewer;
  holds: (capability: Capability) => boolean;
}

export interface PlatformLeverView extends LeverResolution {
  /** What the change did not reach. Only on the answer to a change. */
  warning?: string;
  key: string;
  label: string;
  envVar: string;
  envValue: string | null;
  stored: StoredLever;
  onEffect: string;
  offEffect: string;
  typedPhrase: Partial<Record<LeverSetting, string>>;
  lastChange: LastAuditedChange | null;
  /** The value a rollback would restore, when the last change recorded one. */
  rollbackTo: LeverSetting | null;
  /** The directions this reader may not take, each with who may. */
  refused: Partial<Record<LeverSetting, string>>;
}

type Holds = LeverActor['holds'];

function refusedTo(lever: PlatformLever, holds: Holds): PlatformLeverView['refused'] {
  return Object.fromEntries(
    Object.entries(lever.needs ?? {}).flatMap(([setting, needed]) =>
      holds(needed.capability) ? [] : [[setting, needed.refusal]],
    ),
  );
}

function asSetting(value: string | undefined): LeverSetting | null {
  return value === 'on' || value === 'off' ? value : null;
}

function present(
  lever: PlatformLever,
  stored: StoredLever,
  lastChange: LastAuditedChange | null,
  holds: Holds,
): PlatformLeverView {
  const envRaw = lever.envValue();
  return {
    ...resolveLever(lever, envRaw, stored),
    key: lever.key,
    label: lever.label,
    envVar: lever.envVar,
    envValue: envRaw?.trim() ? envRaw.trim() : null,
    stored,
    onEffect: lever.onEffect,
    offEffect: lever.offEffect,
    typedPhrase: lever.typedPhrase,
    lastChange,
    rollbackTo: asSetting(lastChange?.before[0]),
    refused: refusedTo(lever, holds),
  };
}

export async function listPlatformLevers({
  viewer,
  holds,
}: Pick<LeverActor, 'viewer' | 'holds'>): Promise<PlatformLeverView[]> {
  const keys = PLATFORM_LEVERS.map((lever) => lever.key);
  const [stored, lastChanges] = await Promise.all([
    Promise.all(keys.map((key) => readStoredLever(key))),
    readLastAuditedChanges(FLAG_CHANGED_EVENT, keys, undefined, viewer),
  ]);
  return PLATFORM_LEVERS.map((lever, index) =>
    present(lever, stored[index] ?? 'unavailable', lastChanges.get(lever.key) ?? null, holds),
  );
}

const PAGES_NOT_TOLD: Readonly<Record<LeverSetting, string>> = {
  off: 'The change applies to every request, but the public pages could not be told. They may still say it is on for up to 15 minutes. Turn it off again to tell them.',
  on: 'The change applies to every request, but the public pages could not be told. They may still say it is off for up to an hour. Turn it on again to tell them.',
};

/**
 * Store a lever's runtime value. The direction a lever marks as harmful needs
 * its typed phrase here, not only in the page, and an explicit "off" in the
 * deployment variable refuses any attempt to turn the lever on. A direction that
 * needs more than managing levers is refused here too, where a rollback passes as well.
 */
export async function setPlatformLever(
  actor: LeverActor,
  key: string,
  setting: LeverSetting,
  confirm: string | undefined,
  status: 'set' | 'rolled_back' = 'set',
): Promise<PlatformLeverView> {
  const lever = platformLever(key);
  if (!lever) throw createError.notFound('No lever by that name');

  const needed = lever.needs?.[setting];
  if (needed && !actor.holds(needed.capability)) {
    throw createError.forbidden(needed.refusal).asUserSafe();
  }
  const phrase = lever.typedPhrase[setting];
  if (phrase !== undefined && confirm?.trim() !== phrase) {
    throw createError.validation(`Type "${phrase}" to confirm.`);
  }
  if (setting === 'on' && lever.readEnv(lever.envValue()) === 'off') {
    throw createError.conflict(
      `${lever.envVar} is set to off in this deployment, which pins the lever off. Remove it or set it to true and redeploy first.`,
    );
  }

  const before = await readStoredLever(lever.key);
  if (before === 'unavailable') {
    throw createError.serviceUnavailable('The lever store cannot be read. Nothing changed.');
  }
  const previous = resolveLever(lever, lever.envValue(), before).effective;
  const prepared = await ensureFlagDefinition(platformLeverDefinition(lever, setting));
  if (!prepared) throw createError.internal('The lever could not be prepared. Nothing changed.');
  const defaultVariant = setting === 'on' ? FLAG_ON_VARIANT : FLAG_OFF_VARIANT;
  const {
    version,
    archivedAt: _archivedAt,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    ...stored
  } = prepared;
  const unchanged = prepared.defaultVariant === defaultVariant && !prepared.killSwitch;
  const updated = unchanged
    ? prepared
    : await updateFlagDefinition({ ...stored, defaultVariant, killSwitch: false }, version);
  if (!updated) throw createError.conflict('The lever changed while it was being written.');
  const pagesTold = await rememberShownLever(lever.key, setting);

  await recordAuditEvent({
    userId: actor.userId,
    eventType: FLAG_CHANGED_EVENT,
    severity: phrase !== undefined ? 'critical' : 'warning',
    request: actor.request,
    surface: 'operator',
    detail: {
      resourceType: 'platform_lever',
      resourceId: lever.key,
      status,
      changedKeys: ['defaultVariant'],
      changesBefore: [previous],
      changesAfter: [setting],
      enabled: setting === 'on',
      version: String(updated.version),
    },
  });

  const lastChanges = await readLastAuditedChanges(
    FLAG_CHANGED_EVENT,
    [lever.key],
    undefined,
    actor.viewer,
  );
  const view = present(lever, setting, lastChanges.get(lever.key) ?? null, actor.holds);
  return pagesTold ? view : { ...view, warning: PAGES_NOT_TOLD[setting] };
}

/** Put a lever back to the value its last audited change replaced. */
export async function rollBackPlatformLever(
  actor: LeverActor,
  key: string,
  confirm: string | undefined,
): Promise<PlatformLeverView> {
  const lever = platformLever(key);
  if (!lever) throw createError.notFound('No lever by that name');
  const lastChanges = await readLastAuditedChanges(FLAG_CHANGED_EVENT, [lever.key]);
  const restore = asSetting(lastChanges.get(lever.key)?.before[0]);
  if (!restore) {
    throw createError.validation('This lever has no recorded earlier value to roll back to.');
  }
  return setPlatformLever(actor, key, restore, confirm, 'rolled_back');
}
