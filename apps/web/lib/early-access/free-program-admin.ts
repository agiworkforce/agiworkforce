import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { providerLabels } from '@agiworkforce/types';

import { FREE_PROGRAM_PAUSE_PHRASE } from '@/features/admin/lib/operator-actions';

import { createError } from '@/lib/errors';
import {
  readLastAuditedChanges,
  type AuditViewer,
  type LastAuditedChange,
} from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordAuditEvent } from '@/lib/security-audit';

import { FREE_USAGE_FEATURES, type FreeUsageFeature } from './free-usage-constants';
import { refusesFreeRequests, type FreeProgramSettings } from './free-program-change';

export type { FreeProgramSettings };

export const FREE_PROGRAM_RESOURCE_ID = 'free_program';
const FREE_PROGRAM_EVENT = 'admin_policy_changed';

export type FreeProgramKey = keyof FreeProgramSettings;

const COLUMN: Record<FreeProgramKey, string> = {
  cohortEnabled: 'cohort_enabled',
  cohortMaxAccounts: 'cohort_max_accounts',
  cohortEndsAt: 'cohort_ends_at',
  disabledProviders: 'disabled_providers',
  disabledFeatures: 'disabled_features',
};

const KEYS = Object.keys(COLUMN) as FreeProgramKey[];

export interface FreeProgramView {
  settings: FreeProgramSettings;
  cohortMembers: number;
  outsideCohortMode: string | null;
  lastChange: LastAuditedChange | null;
  /** The values the last change replaced, which a rollback restores. */
  rollback: Partial<FreeProgramSettings> | null;
}

interface ControlsRow {
  cohort_enabled: boolean;
  cohort_max_accounts: number;
  cohort_ends_at: string | Date;
  disabled_providers: string[] | null;
  disabled_features: string[] | null;
  outside_cohort_mode: string | null;
  cohort_members: string | number;
}

function isFeature(value: string): value is FreeUsageFeature {
  return (FREE_USAGE_FEATURES as readonly string[]).includes(value);
}

function toSettings(row: ControlsRow): FreeProgramSettings {
  return {
    cohortEnabled: row.cohort_enabled,
    cohortMaxAccounts: row.cohort_max_accounts,
    cohortEndsAt: new Date(row.cohort_ends_at).toISOString(),
    disabledProviders: [...(row.disabled_providers ?? [])].sort(),
    disabledFeatures: (row.disabled_features ?? []).filter(isFeature).sort(),
  };
}

/** A change is audited as one `key=json` entry per field, so a rollback can restore it exactly. */
function encode(key: FreeProgramKey, value: unknown): string {
  return `${key}=${JSON.stringify(value)}`;
}

export function decodeChange(entries: readonly string[]): Partial<FreeProgramSettings> | null {
  const decoded: Record<string, unknown> = {};
  for (const entry of entries) {
    const split = entry.indexOf('=');
    const key = entry.slice(0, split);
    if (split <= 0 || !(KEYS as string[]).includes(key)) return null;
    try {
      decoded[key] = JSON.parse(entry.slice(split + 1));
    } catch {
      return null;
    }
  }
  return Object.keys(decoded).length > 0 ? validatePatch(decoded) : null;
}

/** Throws on anything the table's own checks would refuse, before the write. */
export function validatePatch(input: Record<string, unknown>): Partial<FreeProgramSettings> {
  const patch: Partial<FreeProgramSettings> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === 'cohortEnabled' && typeof value === 'boolean') patch.cohortEnabled = value;
    else if (
      key === 'cohortMaxAccounts' &&
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0
    )
      patch.cohortMaxAccounts = value;
    else if (
      key === 'cohortEndsAt' &&
      typeof value === 'string' &&
      Number.isFinite(Date.parse(value))
    )
      patch.cohortEndsAt = new Date(value).toISOString();
    else if (
      key === 'disabledProviders' &&
      Array.isArray(value) &&
      value.every((item) => typeof item === 'string' && Object.hasOwn(providerLabels, item))
    )
      patch.disabledProviders = [...new Set(value as string[])].sort();
    else if (
      key === 'disabledFeatures' &&
      Array.isArray(value) &&
      value.every((item) => typeof item === 'string' && isFeature(item))
    )
      patch.disabledFeatures = [...new Set(value as FreeUsageFeature[])].sort();
    else throw createError.validation(`${key} is not a Free program setting this console writes.`);
  }
  return patch;
}

async function readRow(db: DatabaseAdapter): Promise<ControlsRow> {
  const [row] = await db.query<ControlsRow>(
    `select c.cohort_enabled, c.cohort_max_accounts, c.cohort_ends_at, c.disabled_providers,
            c.disabled_features, c.outside_cohort_mode,
            (select count(*) from public.early_access_cohort_members) as cohort_members
       from public.free_usage_controls c
      where c.id`,
  );
  if (!row) throw createError.serviceUnavailable('The Free program settings could not be read.');
  return row;
}

export async function readFreeProgram(
  db: DatabaseAdapter = getNeonDb(),
  viewer?: AuditViewer,
): Promise<FreeProgramView> {
  const [row, lastChanges] = await Promise.all([
    readRow(db),
    readLastAuditedChanges(FREE_PROGRAM_EVENT, [FREE_PROGRAM_RESOURCE_ID], db, viewer),
  ]);
  const lastChange = lastChanges.get(FREE_PROGRAM_RESOURCE_ID) ?? null;
  return {
    settings: toSettings(row),
    cohortMembers: Number(row.cohort_members),
    outsideCohortMode: row.outside_cohort_mode,
    lastChange,
    rollback: lastChange ? decodeChange(lastChange.before) : null,
  };
}

/**
 * Write the changed fields in one statement and audit each with its old and
 * new value. Admission reads the row inside the reservation transaction, so a
 * change applies to the next Free request.
 */
export async function updateFreeProgram(
  actor: { userId: string; request: Request; viewer?: AuditViewer },
  patch: Partial<FreeProgramSettings>,
  confirm: string | undefined,
  status: 'set' | 'rolled_back' = 'set',
  db: DatabaseAdapter = getNeonDb(),
): Promise<FreeProgramView> {
  const before = toSettings(await readRow(db));
  if (refusesFreeRequests(before, patch) && confirm?.trim() !== FREE_PROGRAM_PAUSE_PHRASE) {
    throw createError.validation(`Type "${FREE_PROGRAM_PAUSE_PHRASE}" to confirm.`);
  }
  const changed = KEYS.filter(
    (key) => patch[key] !== undefined && JSON.stringify(patch[key]) !== JSON.stringify(before[key]),
  );
  if (changed.length === 0) return readFreeProgram(db, actor.viewer);

  const assignments = changed.map((key, index) => `${COLUMN[key]} = $${index + 1}`);
  await db.execute(
    `update public.free_usage_controls set ${assignments.join(', ')}, updated_at = now() where id`,
    changed.map((key) => patch[key]),
  );
  await recordAuditEvent({
    userId: actor.userId,
    eventType: FREE_PROGRAM_EVENT,
    severity: 'warning',
    request: actor.request,
    surface: 'operator',
    detail: {
      resourceType: 'free_usage_controls',
      resourceId: FREE_PROGRAM_RESOURCE_ID,
      status,
      changedKeys: changed,
      changesBefore: changed.map((key) => encode(key, before[key])),
      changesAfter: changed.map((key) => encode(key, patch[key])),
    },
  });
  return readFreeProgram(db, actor.viewer);
}

export async function rollBackFreeProgram(
  actor: { userId: string; request: Request; viewer?: AuditViewer },
  confirm: string | undefined,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FreeProgramView> {
  const current = await readFreeProgram(db, actor.viewer);
  if (!current.rollback) {
    throw createError.validation('The Free program has no recorded earlier value to roll back to.');
  }
  return updateFreeProgram(actor, current.rollback, confirm, 'rolled_back', db);
}
