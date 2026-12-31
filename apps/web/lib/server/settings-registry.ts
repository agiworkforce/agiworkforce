import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { withTimeout } from '@agiworkforce/utils';

import { PLATFORM_ADMIN_ACTOR_ROLE, isStaffRole } from '@/features/admin/lib/staff-capabilities';
import {
  SETTING_DEFINITIONS,
  actorMayChangeSetting,
  actorMayReadSetting,
  encodeSettingValue,
  settingDefinition,
  validateSettingValue,
  type SettingDefinition,
  type SettingValue,
  type SettingValueOf,
  type StoredSettingKey,
} from '@/features/admin/lib/settings-definitions';
import { isStaffLimitKey, type StaffLimitKey } from '@/features/admin/lib/staff-limit-definitions';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  STAFF_VIEWER,
  auditViewerOf,
  readLastAuditedChangesByChangedKey,
  resolveActorLabels,
  type AuditViewer,
  type LastAuditedChange,
} from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';
import { serviceChoices, type ServiceChoice } from '@/lib/server/platform-service-choices';
import type { StaffContext } from '@/lib/server/staff-access';
import {
  readStaffLimitDefaults,
  readStaffLimitsView,
  updateStaffLimits,
  type StaffLimitValues,
} from '@/lib/server/staff-limits';

/** Shared with the staff limits, so one audit reader and one retention class cover every setting. */
export const SETTINGS_EVENT = 'admin_policy_changed';
export const SETTING_RESOURCE_TYPE = 'platform_setting';
/** Marks a record as written by this registry, which the rollback source requires. */
export const SETTINGS_SOURCE = 'settings_registry';

/** How long a read is reused. A change reaches the instance that wrote it at once and the others within this. */
export const SETTINGS_CACHE_TTL_MS = 15_000;
/** How long after a failed read the store is left alone, so an outage is not hammered. */
export const SETTINGS_FAILURE_RETRY_MS = 5_000;
const SETTINGS_READ_TIMEOUT_MS = 1_500;

export type SettingSource = 'override' | 'env' | 'default' | 'unavailable';

export interface ResolvedSetting {
  value: SettingValue | null;
  source: SettingSource;
  /** Why a stored or environment value was ignored, or null. */
  problem: string | null;
}

/**
 * The deployment variables the registry reads as a bootstrap value. Each read is
 * written out by name so the config key guard sees it; a definition that names an
 * `envVar` must have its reader here (a test checks the two agree).
 */
const ENV_READERS: Readonly<Record<string, () => string | undefined>> = {
  AGI_PRODUCT_ANALYTICS_RETENTION_DAYS: () => process.env['AGI_PRODUCT_ANALYTICS_RETENTION_DAYS'],
  AGI_SUPPORT_HANDOFF_RETENTION_DAYS: () => process.env['AGI_SUPPORT_HANDOFF_RETENTION_DAYS'],
};

export function settingEnvKeys(): string[] {
  return Object.keys(ENV_READERS);
}

const TRUE_WORDS = new Set(['1', 'true', 'on', 'yes']);
const FALSE_WORDS = new Set(['0', 'false', 'off', 'no']);

function parseEnvText(definition: SettingDefinition, raw: string): unknown {
  switch (definition.type) {
    case 'integer':
    case 'decimal':
      return raw.trim() === '' ? Number.NaN : Number(raw);
    case 'boolean': {
      const word = raw.trim().toLowerCase();
      return TRUE_WORDS.has(word) ? true : FALSE_WORDS.has(word) ? false : null;
    }
    case 'enum':
      return raw.trim();
    case 'string_list':
      return raw
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry !== '');
  }
}

/**
 * A setting's value: what an operator stored, else the deployment variable, else the
 * declared default. A stored or environment value that does not fit the definition is
 * ignored with a stated problem, so a bad row can never serve an out-of-bounds number.
 * `stored` is `undefined` when there is no row.
 */
export function resolveSetting(
  definition: SettingDefinition,
  stored: unknown,
  envRaw: string | undefined,
): ResolvedSetting {
  let problem: string | null = null;
  if (stored !== undefined) {
    const checked = validateSettingValue(definition, stored);
    if (checked.ok) return { value: checked.value, source: 'override', problem: null };
    problem = `The stored value is ignored: ${checked.message}`;
  }
  const trimmed = envRaw?.trim();
  if (definition.envVar && trimmed) {
    const checked = validateSettingValue(definition, parseEnvText(definition, trimmed));
    if (checked.ok) return { value: checked.value, source: 'env', problem };
    problem = `${definition.envVar} is ignored: ${checked.message}`;
  }
  return { value: definition.default, source: 'default', problem };
}

// --- The read path ------------------------------------------------------------

interface RowsCache {
  rows: ReadonlyMap<string, unknown>;
  expiresAt: number;
  /** True when the store could not be read and these rows are the last good ones, or none. */
  degraded: boolean;
}

let rowsCache: RowsCache | null = null;
let rowsInflight: Promise<ReadonlyMap<string, unknown> | null> | null = null;

/** Drops the cached rows. A change calls it; tests call it so cases do not share state. */
export function clearSettingsCache(): void {
  rowsCache = null;
  rowsInflight = null;
}

async function loadStoredRows(db: DatabaseAdapter): Promise<Map<string, unknown>> {
  const rows = await withTimeout(
    () =>
      db.query<{ key: string; value: unknown }>('select key, value from public.platform_settings'),
    SETTINGS_READ_TIMEOUT_MS,
  );
  return new Map(rows.map((row) => [row.key, row.value]));
}

async function currentRows(now: number): Promise<ReadonlyMap<string, unknown> | null> {
  if (rowsCache && now < rowsCache.expiresAt) return rowsCache.rows;
  rowsInflight ??= loadStoredRows(getNeonDb())
    .then((rows) => {
      rowsCache = { rows, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS, degraded: false };
      return rows;
    })
    .catch((error: unknown) => {
      // Keep serving the last good read through an outage; with none, the default stands.
      logger.warn(
        { error },
        'The settings store could not be read; using the last value or the default',
      );
      rowsCache = {
        rows: rowsCache?.rows ?? new Map(),
        expiresAt: Date.now() + SETTINGS_FAILURE_RETRY_MS,
        degraded: true,
      };
      return rowsCache.rows;
    })
    .finally(() => {
      rowsInflight = null;
    });
  return rowsInflight;
}

/**
 * The value of one setting for a server consumer. It reads a short-lived cache of the
 * store and never throws: a store that cannot be read, a stored value that no longer
 * fits its definition and a missing row all resolve to the deployment variable or the
 * declared default, so a request is never refused because the settings could not be read.
 *
 * Staff limits are not readable here. A limit that cannot be read must refuse the write
 * it guards, never fall back to a number, so those checks read the limits row themselves
 * inside the write (`staff-limits.ts`).
 */
export async function readSetting<K extends StoredSettingKey>(key: K): Promise<SettingValueOf<K>> {
  const definition = settingDefinition(key);
  if (!definition || definition.store !== 'platform_settings') {
    // Unreachable through the key type; a caller that gets here has a defect to fix.
    throw new Error(`${String(key)} is not a stored setting.`);
  }
  let stored: unknown;
  try {
    stored = (await currentRows(Date.now()))?.get(key);
  } catch {
    stored = undefined;
  }
  return resolveSetting(definition, stored, ENV_READERS[key]?.()).value as SettingValueOf<K>;
}

/**
 * The value of one setting as last read by this instance, else its default, for a label that
 * is built without waiting. Whatever acts on a setting reads it with `readSetting`.
 */
export function peekSetting<K extends StoredSettingKey>(key: K): SettingValueOf<K> {
  const definition = settingDefinition(key);
  if (!definition || definition.store !== 'platform_settings') {
    throw new Error(`${String(key)} is not a stored setting.`);
  }
  return resolveSetting(definition, rowsCache?.rows.get(key), ENV_READERS[key]?.())
    .value as SettingValueOf<K>;
}

/**
 * The value of one setting for a consumer that deletes or cannot be undone. It answers
 * only when the store was read for this answer or a read that succeeded a moment ago,
 * and the value came from a row, a valid deployment variable or the declared default
 * with nothing ignored. A store that cannot be read, a stored value that no longer fits
 * its definition and a deployment variable that does not parse all answer null, so the
 * caller does nothing instead of acting on a fallback. The failure is logged.
 */
export async function readSettingStrict<K extends StoredSettingKey>(
  key: K,
): Promise<{ value: SettingValueOf<K> } | null> {
  const definition = settingDefinition(key);
  if (!definition || definition.store !== 'platform_settings') {
    throw new Error(`${String(key)} is not a stored setting.`);
  }
  let rows: ReadonlyMap<string, unknown>;
  const cached = rowsCache;
  if (cached && !cached.degraded && Date.now() < cached.expiresAt) {
    rows = cached.rows;
  } else {
    try {
      rows = await loadStoredRows(getNeonDb());
    } catch (error) {
      logger.error(
        { error, setting: key },
        'The settings store could not be read; nothing was done',
      );
      return null;
    }
  }
  const resolved = resolveSetting(definition, rows.get(key), ENV_READERS[key]?.());
  if (resolved.problem) {
    logger.error(
      { setting: key, problem: resolved.problem },
      'A setting is not valid; nothing was done',
    );
    return null;
  }
  return { value: resolved.value as SettingValueOf<K> };
}

// --- Views --------------------------------------------------------------------

export interface SettingRollback {
  /** What the rollback restores; null clears the stored value so the default or variable stands. */
  value: SettingValue | null;
}

/** A rollback as the panel sees it: also the phrase the person must type, when restoring it cannot be undone. */
export interface SettingRollbackView extends SettingRollback {
  confirmPhrase: string | null;
}

export interface SettingView {
  key: string;
  label: string;
  description: string;
  area: SettingDefinition['area'];
  store: SettingDefinition['store'];
  type: SettingDefinition['type'];
  unit: SettingDefinition['unit'];
  min: number | null;
  max: number | null;
  options: readonly string[] | null;
  /** The options of a service with their names and prices; null for every other setting. */
  choices: ServiceChoice[] | null;
  default: SettingValue | null;
  value: SettingValue | null;
  source: SettingSource;
  envVar: string | null;
  envValue: string | null;
  problem: string | null;
  /** Whether the person asking may change it; the server decides, the panel only draws. */
  editable: boolean;
  /** The capability that changes it, so the panel can say who owns it. */
  manageCapability: SettingDefinition['manageCapability'];
  auditLabel: string;
  consumer: string | null;
  lastChange: LastAuditedChange | null;
  rollback: SettingRollbackView | null;
}

export interface SettingsView {
  settings: SettingView[];
  /** False when the settings table could not be read, so every stored-setting row shows its default. */
  storeAvailable: boolean;
}

export interface SettingsActor {
  userId: string;
  staff: StaffContext;
  request: Request;
}

function asActor(staff: StaffContext) {
  return staff.kind === 'platform_admin'
    ? ({ kind: 'platform_admin' } as const)
    : ({ kind: 'staff', role: staff.role } as const);
}

function actorRoleName(staff: StaffContext): string {
  return staff.kind === 'platform_admin' ? PLATFORM_ADMIN_ACTOR_ROLE : staff.role;
}

function decodeEntry(key: string, entry: unknown): { ok: true; value: unknown } | { ok: false } {
  if (typeof entry !== 'string' || !entry.startsWith(`${key}=`)) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(entry.slice(key.length + 1)) };
  } catch {
    return { ok: false };
  }
}

/**
 * What a rollback of one stored setting restores: what its newest record replaced, and
 * only when this registry wrote that record in a state a change leaves, by an actor with a
 * real role name. Anything else leaves nothing to roll back; an older record is never
 * used in its place, because restoring a stale value silently is worse than refusing. A
 * value that no longer fits the definition is not restored.
 */
export function rollbackSourceOf(
  definition: SettingDefinition,
  details: Record<string, unknown> | null | undefined,
): SettingRollback | null {
  if (!details) return null;
  if (details['source'] !== SETTINGS_SOURCE) return null;
  if (details['status'] !== 'set' && details['status'] !== 'rolled_back') return null;
  const role = details['actorRole'];
  if (role !== PLATFORM_ADMIN_ACTOR_ROLE && !isStaffRole(role)) return null;
  const before = details['changesBefore'];
  if (!Array.isArray(before) || before.length !== 1) return null;
  const decoded = decodeEntry(definition.key, before[0]);
  if (!decoded.ok) return null;
  if (decoded.value === null) return { value: null };
  const checked = validateSettingValue(definition, decoded.value);
  return checked.ok ? { value: checked.value } : null;
}

interface AuditRow {
  resource_id: string;
  user_id: string | null;
  created_at: string | Date;
  details: Record<string, unknown> | null;
}

interface StoredChange {
  change: LastAuditedChange;
  rollback: SettingRollback | null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

/** The newest registry record for each stored setting, with the rollback it leaves. */
async function readStoredChanges(
  definitions: readonly SettingDefinition[],
  db: DatabaseAdapter,
  viewer: AuditViewer = STAFF_VIEWER,
): Promise<Map<string, StoredChange>> {
  const result = new Map<string, StoredChange>();
  const keys = definitions.map((definition) => definition.key);
  if (keys.length === 0) return result;
  const rows = await db.query<AuditRow>(
    `select distinct on (details->>'resource_id')
            details->>'resource_id' as resource_id, user_id, created_at, details
       from public.security_audit_logs
      where event_type = $1
        and details->>'resource_type' = $2
        and details->>'resource_id' = any($3::text[])
      order by details->>'resource_id', created_at desc`,
    [SETTINGS_EVENT, SETTING_RESOURCE_TYPE, keys],
  );
  const labels = await resolveActorLabels(
    rows.map((row) => row.user_id),
    db,
    viewer,
  );
  for (const row of rows) {
    const definition = settingDefinition(row.resource_id);
    if (!definition) continue;
    const details = row.details ?? {};
    result.set(row.resource_id, {
      change: {
        actorId: row.user_id,
        actorLabel: row.user_id === null ? null : (labels.get(row.user_id) ?? row.user_id),
        at: new Date(row.created_at).toISOString(),
        status: typeof details['status'] === 'string' ? details['status'] : null,
        before: strings(details['changesBefore']),
        after: strings(details['changesAfter']),
      },
      rollback: rollbackSourceOf(definition, details),
    });
  }
  return result;
}

function envValueOf(definition: SettingDefinition): string | null {
  const raw = ENV_READERS[definition.key]?.()?.trim();
  return raw ? raw : null;
}

function present(
  definition: SettingDefinition,
  resolved: ResolvedSetting,
  defaultValue: SettingValue | null,
  actor: ReturnType<typeof asActor>,
  lastChange: LastAuditedChange | null,
  rollback: SettingRollback | null,
): SettingView {
  const restored =
    rollback === null
      ? null
      : (rollback.value ??
        resolveSetting(definition, undefined, ENV_READERS[definition.key]?.()).value);
  const rollbackPhrase =
    resolved.value !== null && restored !== null
      ? (definition.confirmPhrase?.(resolved.value, restored) ?? null)
      : null;
  const numeric = definition.type === 'integer' || definition.type === 'decimal';
  return {
    key: definition.key,
    label: definition.label,
    description: definition.description,
    area: definition.area,
    store: definition.store,
    type: definition.type,
    unit: definition.unit,
    min: numeric ? definition.min : null,
    max: numeric ? definition.max : null,
    options: definition.type === 'enum' ? definition.options : null,
    choices: definition.type === 'enum' ? serviceChoices(definition.key, definition.options) : null,
    default: defaultValue,
    value: resolved.value,
    source: resolved.source,
    envVar: definition.envVar ?? null,
    envValue: envValueOf(definition),
    problem: resolved.problem,
    editable: actorMayChangeSetting(actor, definition),
    manageCapability: definition.manageCapability,
    auditLabel: definition.auditLabel,
    consumer: definition.consumer,
    lastChange,
    rollback: rollback === null ? null : { ...rollback, confirmPhrase: rollbackPhrase },
  };
}

/**
 * Every setting the actor may read, in the order the definitions list them, with its
 * value and where it came from. A setting the actor may not read is absent, not hidden:
 * the response never carries it. Stored settings and staff limits are read apart, so an
 * unreadable settings table leaves the limits intact and the other way round.
 */
export async function listSettings(
  staff: StaffContext,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SettingsView> {
  const actor = asActor(staff);
  const visible = SETTING_DEFINITIONS.filter((definition) =>
    actorMayReadSetting(actor, definition),
  );
  const stored = visible.filter((definition) => definition.store === 'platform_settings');
  const limits = visible.filter((definition) => definition.store === 'staff_limits');

  const [rows, changes, limitView, limitDefaults, limitChanges] = await Promise.all([
    stored.length > 0
      ? loadStoredRows(db).catch(() => null)
      : Promise.resolve(new Map<string, unknown>()),
    readStoredChanges(stored, db, auditViewerOf(staff)).catch(
      () => new Map<string, StoredChange>(),
    ),
    limits.length > 0
      ? readStaffLimitsView(db, auditViewerOf(staff)).catch(() => null)
      : Promise.resolve(null),
    limits.length > 0 ? readStaffLimitDefaults(db).catch(() => null) : Promise.resolve(null),
    limits.length > 0
      ? readLastAuditedChangesByChangedKey(
          SETTINGS_EVENT,
          'staff_limits',
          limits.map((definition) => definition.key),
          db,
          auditViewerOf(staff),
        ).catch(() => new Map<string, LastAuditedChange>())
      : Promise.resolve(new Map<string, LastAuditedChange>()),
  ]);

  const settings = visible.map((definition): SettingView => {
    if (definition.store === 'staff_limits') {
      const key = definition.key as StaffLimitKey;
      const value = limitView?.limits[key] ?? null;
      const declared = limitDefaults?.[key] ?? null;
      const lastChange = limitChanges.get(key) ?? null;
      const rolled = limitView?.rollback;
      const rollbackOnlyThisKey =
        rolled && Object.keys(rolled).length === 1 && rolled[key] !== undefined
          ? { value: rolled[key] as number }
          : null;
      const source: SettingSource =
        value === null
          ? 'unavailable'
          : declared !== null
            ? value === declared
              ? 'default'
              : 'override'
            : lastChange
              ? 'override'
              : 'default';
      return present(
        definition,
        { value, source, problem: null },
        declared,
        actor,
        lastChange,
        rollbackOnlyThisKey,
      );
    }
    const resolved: ResolvedSetting =
      rows === null
        ? {
            ...resolveSetting(definition, undefined, ENV_READERS[definition.key]?.()),
            source: 'unavailable',
          }
        : resolveSetting(definition, rows.get(definition.key), ENV_READERS[definition.key]?.());
    const change = changes.get(definition.key) ?? null;
    return present(
      definition,
      resolved,
      definition.default,
      actor,
      change?.change ?? null,
      change?.rollback ?? null,
    );
  });

  return { settings, storeAvailable: rows !== null };
}

// --- The write path -----------------------------------------------------------

const NEEDS_THE_OWNER = 'This setting is changed by its owner. It needs the CEO.';

export function requireChangeableSetting(key: string, staff: StaffContext): SettingDefinition {
  const definition = settingDefinition(key);
  const actor = asActor(staff);
  // A setting the person may not read answers as one that does not exist.
  if (!definition || !actorMayReadSetting(actor, definition)) {
    throw createError.notFound('No setting by that name.').asUserSafe();
  }
  if (!actorMayChangeSetting(actor, definition)) {
    throw createError.forbidden(NEEDS_THE_OWNER).asUserSafe();
  }
  return definition;
}

/** A service that cannot run here is refused, so a choice never switches a job off by accident. */
function requireRunnableService(definition: SettingDefinition, value: SettingValue): void {
  if (definition.type !== 'enum') return;
  const choice = serviceChoices(definition.key, definition.options)?.find(
    (candidate) => candidate.value === value,
  );
  if (!choice?.unavailable) return;
  throw createError
    .validation(`${choice.name} ${choice.unavailable}. Nothing changed.`)
    .asUserSafe();
}

function checkedValue(definition: SettingDefinition, input: unknown): SettingValue {
  const checked = validateSettingValue(definition, input);
  if (!checked.ok) throw createError.validation(checked.message).asUserSafe();
  requireRunnableService(definition, checked.value);
  return checked.value;
}

/** `null` stored as an audit entry means no override. */
function entry(key: string, value: SettingValue | null): string {
  return `${key}=${value === null ? 'null' : encodeSettingValue(value)}`;
}

async function applyStored(
  tx: DatabaseAdapter,
  actor: SettingsActor,
  definition: SettingDefinition,
  next: SettingValue | null,
  confirm: string | undefined,
  status: 'set' | 'rolled_back',
  expectedRestore?: SettingValue | null,
): Promise<void> {
  const { key } = definition;
  // One writer per key at a time, including the first write, when there is no row to lock.
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `platform_settings:${key}`,
  ]);
  let storedRows: Array<{ value: unknown }>;
  try {
    storedRows = await tx.query<{ value: unknown }>(
      'select value from public.platform_settings where key = $1',
      [key],
    );
  } catch {
    throw createError
      .serviceUnavailable('The settings store cannot be read. Nothing changed.')
      .asUserSafe();
  }
  const previousChecked =
    storedRows.length === 0 ? null : validateSettingValue(definition, storedRows[0]?.value);
  const previous = previousChecked?.ok ? previousChecked.value : null;
  const before = storedRows.length === 0 ? null : (storedRows[0]?.value as SettingValue);

  if (status === 'rolled_back') {
    const source = await readStoredChanges([definition], tx);
    const restore = source.get(key)?.rollback;
    if (!restore) {
      throw createError
        .validation('This setting has no recorded earlier value to roll back to.')
        .asUserSafe();
    }
    if (
      expectedRestore !== undefined &&
      JSON.stringify(restore.value) !== JSON.stringify(expectedRestore)
    ) {
      throw createError
        .conflict('The setting changed while this was prepared. Review it and try again.')
        .asUserSafe();
    }
    next = restore.value;
    if (next !== null) requireRunnableService(definition, next);
  }

  const effectiveBefore = resolveSetting(definition, before ?? undefined, ENV_READERS[key]?.());
  const effectiveAfter = resolveSetting(definition, next ?? undefined, ENV_READERS[key]?.());
  const phrase =
    effectiveBefore.value !== null && effectiveAfter.value !== null
      ? (definition.confirmPhrase?.(effectiveBefore.value, effectiveAfter.value) ?? null)
      : null;
  if (phrase !== null && confirm?.trim() !== phrase) {
    throw createError.validation(`Type "${phrase}" to confirm.`).asUserSafe();
  }

  const unchanged =
    next === null
      ? storedRows.length === 0
      : previous !== null && JSON.stringify(previous) === JSON.stringify(next);
  if (unchanged) return;

  if (next === null) {
    await tx.execute('delete from public.platform_settings where key = $1', [key]);
  } else {
    await tx.execute(
      `insert into public.platform_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update
         set value = excluded.value, version = public.platform_settings.version + 1, updated_at = now()`,
      [key, JSON.stringify(next)],
    );
  }
  await recordAuditEvent({
    userId: actor.userId,
    eventType: SETTINGS_EVENT,
    severity: 'warning',
    request: actor.request,
    surface: 'operator',
    db: tx,
    required: true,
    detail: {
      resourceType: SETTING_RESOURCE_TYPE,
      resourceId: key,
      actorRole: actorRoleName(actor.staff),
      source: SETTINGS_SOURCE,
      status,
      changedKeys: [key],
      changesBefore: [entry(key, previous)],
      changesAfter: [entry(key, next)],
    },
  });
}

async function viewOne(
  staff: StaffContext,
  key: string,
  db: DatabaseAdapter,
): Promise<SettingView> {
  const view = (await listSettings(staff, db)).settings.find((setting) => setting.key === key);
  if (!view) throw createError.notFound('No setting by that name.').asUserSafe();
  return view;
}

/**
 * Change one setting. The person must hold the capability the definition names (the
 * CEO holds every one); the value is checked against the definition's type and bounds;
 * a change the definition marks as irreversible needs its typed phrase; and the audit
 * record, with the actor's role and the value before and after, is written in the same
 * transaction, so no setting moves unrecorded. A staff limit is written by the staff
 * limits owner, which records it the same way.
 */
export async function setSetting(
  actor: SettingsActor,
  key: string,
  input: unknown,
  confirm?: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SettingView> {
  const definition = requireChangeableSetting(key, actor.staff);
  const value = checkedValue(definition, input);
  if (definition.store === 'staff_limits') {
    await updateStaffLimits(
      actor,
      { [definition.key]: value as number } as Partial<StaffLimitValues>,
      'set',
      db,
    );
  } else {
    await db.transaction((tx) => applyStored(tx, actor, definition, value, confirm, 'set'));
  }
  clearSettingsCache();
  return viewOne(actor.staff, key, db);
}

/**
 * Restore the value the setting's last change replaced. `expected` is the value the
 * person was shown (`null` for clearing the stored value); a different recorded value
 * refuses, so a proof given for one restore is never spent on another.
 */
export async function rollBackSetting(
  actor: SettingsActor,
  key: string,
  expected: SettingValue | null,
  confirm?: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SettingView> {
  const definition = requireChangeableSetting(key, actor.staff);
  if (definition.store === 'staff_limits') {
    if (!isStaffLimitKey(key)) throw createError.notFound('No setting by that name.').asUserSafe();
    const { rollback } = await readStaffLimitsView(db);
    const restore =
      rollback && Object.keys(rollback).length === 1 ? rollback[key as StaffLimitKey] : undefined;
    if (restore === undefined) {
      throw createError
        .validation('This setting has no recorded earlier value to roll back to.')
        .asUserSafe();
    }
    if (expected !== restore) {
      throw createError
        .conflict('The setting changed while this was prepared. Review it and try again.')
        .asUserSafe();
    }
    await updateStaffLimits(
      actor,
      { [key]: restore } as Partial<StaffLimitValues>,
      'rolled_back',
      db,
    );
  } else {
    await db.transaction((tx) =>
      applyStored(tx, actor, definition, null, confirm, 'rolled_back', expected),
    );
  }
  clearSettingsCache();
  return viewOne(actor.staff, key, db);
}
