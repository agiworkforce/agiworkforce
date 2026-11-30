import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';

import { readFeatureFlagConfig } from './flag-config';
import {
  FlagRuleSchema,
  FlagDefinitionInputSchema,
  FlagOverrideInputSchema,
  type FlagDefinition,
  type FlagDefinitionInput,
  type FlagOverride,
  type FlagOverrideInput,
} from './flag-definition';

const DEFINITION_CACHE_TTL_MS = readFeatureFlagConfig().definitionCacheTtlMs;

interface DefinitionRow {
  key: string;
  description: string;
  kill_switch: boolean;
  variants: string[];
  default_variant: string;
  rules: unknown;
  expires_at: string | Date | null;
  maturity: FlagDefinitionInput['maturity'] | null;
  release_channel: FlagDefinitionInput['channel'] | null;
  availability: FlagDefinitionInput['availability'] | null;
  owner_name: string | null;
  archived_at: string | Date | null;
  version: number;
  created_at: string | Date;
  updated_at: string | Date;
}

interface OverrideRow {
  flag_name: string;
  user_id: string | null;
  organization_id: string | null;
  variant: string | null;
  enabled: boolean;
  expires_at: string | Date | null;
}

const StoredRulesSchema = z.array(FlagRuleSchema);

function isoOrNull(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDefinition(row: DefinitionRow): FlagDefinition | null {
  const rules = StoredRulesSchema.safeParse(row.rules);
  if (!rules.success) {
    logger.error(
      { flagKey: row.key, issues: rules.error.issues.length },
      '[feature-flags] stored rules do not parse; the flag is left out of evaluation',
    );
    return null;
  }
  return {
    key: row.key,
    description: row.description,
    killSwitch: row.kill_switch,
    variants: row.variants,
    defaultVariant: row.default_variant,
    rules: rules.data,
    expiresAt: isoOrNull(row.expires_at),
    ...(row.maturity === null ? {} : { maturity: row.maturity }),
    ...(row.release_channel === null ? {} : { channel: row.release_channel }),
    ...(row.availability === null ? {} : { availability: row.availability }),
    ...(row.owner_name === null ? {} : { owner: row.owner_name }),
    archivedAt: isoOrNull(row.archived_at),
    version: row.version,
    createdAt: isoOrNull(row.created_at) ?? new Date(0).toISOString(),
    updatedAt: isoOrNull(row.updated_at) ?? new Date(0).toISOString(),
  };
}

function toOverride(row: OverrideRow): FlagOverride {
  const variant = row.variant ?? (row.enabled ? 'on' : 'off');
  return row.organization_id
    ? {
        flagKey: row.flag_name,
        subject: 'workspace',
        subjectId: row.organization_id,
        variant,
        expiresAt: isoOrNull(row.expires_at),
      }
    : {
        flagKey: row.flag_name,
        subject: 'user',
        subjectId: row.user_id ?? '',
        variant,
        expiresAt: isoOrNull(row.expires_at),
      };
}

const DEFINITION_COLUMNS = `key, description, kill_switch, variants, default_variant, rules,
  expires_at, maturity, release_channel, availability, owner_name, archived_at, version,
  created_at, updated_at`;

export interface FlagStoreReadOptions {
  failClosed?: boolean;
}

const cachedDefinitions = new Map<
  boolean,
  { definitions: readonly FlagDefinition[]; expiresAtMs: number }
>();
const inFlightDefinitions = new Map<boolean, Promise<readonly FlagDefinition[]>>();

/**
 * The last set a fail-closed read returned on this instance. A switch closed in
 * it stays closed while the store cannot be read, which is what a fail-closed
 * reader needs: a refresh failure must not reopen what the last read closed.
 */
let heldStrictDefinitions: readonly FlagDefinition[] | null = null;

export function resetFlagDefinitionCache(): void {
  cachedDefinitions.clear();
  inFlightDefinitions.clear();
  heldStrictDefinitions = null;
}

/**
 * The definitions the last fail-closed read returned, without I/O, or null on
 * an instance that has never completed one. Past the cache lifetime it starts a
 * refresh in the background, so a caller that cannot await still sees a newer
 * set on its next look.
 */
export function heldFlagDefinitions(nowMs: number = Date.now()): readonly FlagDefinition[] | null {
  const cached = cachedDefinitions.get(true);
  if (!cached || cached.expiresAtMs <= nowMs) {
    void getActiveFlagDefinitions(nowMs, { failClosed: true }).catch(() => undefined);
  }
  return heldStrictDefinitions;
}

export async function listFlagDefinitions(
  options: { includeArchived?: boolean } & FlagStoreReadOptions = {},
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition[]> {
  const rows = await db.query<DefinitionRow>(
    `select ${DEFINITION_COLUMNS}
       from public.feature_flag_definitions
      where $1::boolean or archived_at is null
      order by key asc`,
    [options.includeArchived === true],
  );
  const definitions = rows.map(toDefinition);
  if (options.failClosed) {
    const unreadableKeys = rows
      .filter((_row, index) => {
        const definition = definitions[index];
        if (!definition) return true;
        const {
          version: _version,
          archivedAt: _archivedAt,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          ...input
        } = definition;
        return !FlagDefinitionInputSchema.safeParse(input).success;
      })
      .map((row) => row.key);
    if (unreadableKeys.length > 0) {
      throw new UnreadableFlagDefinitionsError(
        unreadableKeys,
        definitions.filter(
          (definition): definition is FlagDefinition =>
            !!definition && !unreadableKeys.includes(definition.key),
        ),
      );
    }
  }
  return definitions.filter((definition): definition is FlagDefinition => !!definition);
}

/**
 * A fail-closed read that reached the store and found rows it cannot trust.
 * It carries which keys those were and every definition that did read, so a
 * caller can refuse exactly what the bad rows name instead of everything.
 */
export class UnreadableFlagDefinitionsError extends Error {
  constructor(
    readonly unreadableKeys: readonly string[],
    readonly readable: readonly FlagDefinition[],
  ) {
    super('Stored flag definition is unreadable or invalid');
    this.name = 'UnreadableFlagDefinitionsError';
  }
}

export async function getActiveFlagDefinitions(
  nowMs: number = Date.now(),
  options: FlagStoreReadOptions = {},
): Promise<readonly FlagDefinition[]> {
  const failClosed = options.failClosed === true;
  const cached = cachedDefinitions.get(failClosed);
  if (cached && cached.expiresAtMs > nowMs) {
    return cached.definitions;
  }
  let inFlight = inFlightDefinitions.get(failClosed);
  if (!inFlight) {
    inFlight = readActiveFlagDefinitions(nowMs, failClosed).finally(() => {
      inFlightDefinitions.delete(failClosed);
    });
    inFlightDefinitions.set(failClosed, inFlight);
  }
  return inFlight;
}

async function readActiveFlagDefinitions(
  nowMs: number,
  failClosed: boolean,
): Promise<readonly FlagDefinition[]> {
  try {
    const definitions = await listFlagDefinitions({ failClosed });
    cachedDefinitions.set(failClosed, {
      definitions,
      expiresAtMs: nowMs + DEFINITION_CACHE_TTL_MS,
    });
    if (failClosed) heldStrictDefinitions = definitions;
    return definitions;
  } catch (error) {
    logger.error({ error }, '[feature-flags] definitions unreadable');
    if (failClosed) throw error;
    return [];
  }
}

export async function getSubjectOverrides(
  userId: string,
  workspaceId: string | null,
  flagKeys: readonly string[],
  options: FlagStoreReadOptions = {},
): Promise<FlagOverride[]> {
  if (flagKeys.length === 0) return [];
  try {
    const rows = await getNeonDb().query<OverrideRow>(
      `select flag_name, user_id, organization_id, variant, enabled, expires_at
         from public.feature_flags
        where flag_name = any($3::text[])
          and (user_id = $1 or ($2::uuid is not null and organization_id = $2::uuid))
          and (expires_at is null or expires_at > now())`,
      [userId, workspaceId, flagKeys],
    );
    const overrides = rows.map(toOverride);
    if (options.failClosed) {
      for (const override of overrides) {
        const { flagKey: _flagKey, ...input } = override;
        if (!FlagOverrideInputSchema.safeParse(input).success) {
          throw new Error('Stored flag override is invalid');
        }
      }
    }
    return overrides;
  } catch (error) {
    logger.error({ error }, '[feature-flags] overrides unreadable');
    if (options.failClosed) throw error;
    return [];
  }
}

export async function getFlagDefinition(
  key: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `select ${DEFINITION_COLUMNS} from public.feature_flag_definitions where key = $1`,
    [key],
  );
  return row ? toDefinition(row) : null;
}

export async function insertFlagDefinition(
  input: FlagDefinitionInput,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `insert into public.feature_flag_definitions
       (key, description, kill_switch, variants, default_variant, rules, expires_at,
        maturity, release_channel, availability, owner_name)
     values ($1, $2, $3, $4::text[], $5, $6::jsonb, $7, $8, $9, $10, $11)
     on conflict (key) do nothing
     returning ${DEFINITION_COLUMNS}`,
    [
      input.key,
      input.description,
      input.killSwitch,
      input.variants,
      input.defaultVariant,
      JSON.stringify(input.rules),
      input.expiresAt,
      input.maturity ?? null,
      input.channel ?? null,
      input.availability ?? null,
      input.owner ?? null,
    ],
  );
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

/**
 * The definition an operator action needs in place before it can write an
 * override against it. Creating it is idempotent, so the first lockdown of a
 * fresh deployment does not fail for want of a flag nobody created by hand.
 */
export async function ensureFlagDefinition(
  input: FlagDefinitionInput,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const existing = await getFlagDefinition(input.key, db);
  if (existing) {
    return existing.archivedAt === null ? existing : restoreFlagDefinition(input.key, db);
  }
  return (await insertFlagDefinition(input, db)) ?? getFlagDefinition(input.key, db);
}

export async function updateFlagDefinition(
  input: FlagDefinitionInput,
  expectedVersion: number,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `update public.feature_flag_definitions
        set description = $2, kill_switch = $3, variants = $4::text[], default_variant = $5,
            rules = $6::jsonb, expires_at = $7, maturity = $8, release_channel = $9,
            availability = $10, owner_name = $11, version = version + 1, updated_at = now()
      where key = $1 and version = $12 and archived_at is null
      returning ${DEFINITION_COLUMNS}`,
    [
      input.key,
      input.description,
      input.killSwitch,
      input.variants,
      input.defaultVariant,
      JSON.stringify(input.rules),
      input.expiresAt,
      input.maturity ?? null,
      input.channel ?? null,
      input.availability ?? null,
      input.owner ?? null,
      expectedVersion,
    ],
  );
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

export async function setFlagKillSwitch(
  key: string,
  killSwitch: boolean,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `update public.feature_flag_definitions
        set kill_switch = $2, version = version + 1, updated_at = now()
      where key = $1 and archived_at is null
      returning ${DEFINITION_COLUMNS}`,
    [key, killSwitch],
  );
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

export async function archiveFlagDefinition(
  key: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `update public.feature_flag_definitions
        set archived_at = now(), version = version + 1, updated_at = now()
      where key = $1 and archived_at is null
      returning ${DEFINITION_COLUMNS}`,
    [key],
  );
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

export interface StaleArchiveOptions {
  expectedVersion: number;
  keepRestrictedSubjects: boolean;
}

interface StaleCandidateRow {
  default_variant: string;
}

export async function archiveStaleFlagDefinition(
  key: string,
  options: StaleArchiveOptions,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const row = await db.transaction(async (tx) => {
    const [candidate] = await tx.query<StaleCandidateRow>(
      `select default_variant from public.feature_flag_definitions
        where key = $1 and version = $2 and archived_at is null and kill_switch = false
          for update`,
      [key, options.expectedVersion],
    );
    if (!candidate) return null;
    if (options.keepRestrictedSubjects) {
      const [restriction] = await tx.query<{ restricted: boolean }>(
        `select true as restricted from public.feature_flags
          where flag_name = $1
            and (expires_at is null or expires_at > now())
            and coalesce(variant, case when enabled then 'on' else 'off' end) <> $2
          limit 1`,
        [key, candidate.default_variant],
      );
      if (restriction) return null;
    }
    const [archived] = await tx.query<DefinitionRow>(
      `update public.feature_flag_definitions
          set archived_at = now(), version = version + 1, updated_at = now()
        where key = $1 and archived_at is null
        returning ${DEFINITION_COLUMNS}`,
      [key],
    );
    return archived ?? null;
  });
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

export async function restoreFlagDefinition(
  key: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagDefinition | null> {
  const [row] = await db.query<DefinitionRow>(
    `update public.feature_flag_definitions
        set archived_at = null, version = version + 1, updated_at = now()
      where key = $1 and archived_at is not null
      returning ${DEFINITION_COLUMNS}`,
    [key],
  );
  resetFlagDefinitionCache();
  return row ? toDefinition(row) : null;
}

export async function listFlagOverrides(
  key: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<FlagOverride[]> {
  const rows = await db.query<OverrideRow>(
    `select flag_name, user_id, organization_id, variant, enabled, expires_at
       from public.feature_flags
      where flag_name = $1
      order by organization_id nulls last, user_id`,
    [key],
  );
  return rows.map(toOverride);
}

export async function upsertFlagOverride(
  key: string,
  input: FlagOverrideInput,
  db: DatabaseAdapter = getNeonDb(),
): Promise<boolean> {
  const enabled = input.variant !== 'off';
  return db.transaction(async (tx) => {
    const [definition] = await tx.query<{ archived_at: string | Date | null }>(
      `select archived_at from public.feature_flag_definitions where key = $1 for share`,
      [key],
    );
    if (definition && definition.archived_at !== null) return false;
    if (input.subject === 'workspace') {
      await tx.execute(
        `insert into public.feature_flags (organization_id, flag_name, enabled, variant, expires_at)
         values ($1::uuid, $2, $3, $4, $5)
         on conflict (organization_id, flag_name) where organization_id is not null
         do update set enabled = excluded.enabled, variant = excluded.variant,
                       expires_at = excluded.expires_at, updated_at = now()`,
        [input.subjectId, key, enabled, input.variant, input.expiresAt],
      );
      return true;
    }
    await tx.execute(
      `insert into public.feature_flags (user_id, flag_name, enabled, variant, expires_at)
       values ($1, $2, $3, $4, $5)
       on conflict (user_id, flag_name)
       do update set enabled = excluded.enabled, variant = excluded.variant,
                     expires_at = excluded.expires_at, updated_at = now()`,
      [input.subjectId, key, enabled, input.variant, input.expiresAt],
    );
    return true;
  });
}

export async function deleteFlagOverride(
  key: string,
  subject: FlagOverrideInput['subject'],
  subjectId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<number> {
  return subject === 'workspace'
    ? db.execute(
        `delete from public.feature_flags where flag_name = $1 and organization_id = $2::uuid`,
        [key, subjectId],
      )
    : db.execute(`delete from public.feature_flags where flag_name = $1 and user_id = $2`, [
        key,
        subjectId,
      ]);
}
