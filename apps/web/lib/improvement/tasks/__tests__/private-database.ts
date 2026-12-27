import { randomUUID } from 'node:crypto';

import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';

import { insertFlagDefinition } from '@/lib/feature-flags/flag-store';
import {
  PRODUCT_IMPROVEMENT_LEVER,
  platformLever,
  platformLeverDefinition,
} from '@/lib/feature-flags/platform-levers';

/**
 * A database of its own for one test file. What these tests check is true of the whole
 * engine at once (how many tasks run, the one active deployment, a day's spend), so rows
 * of a file running beside them would change the answers. The tables are copied from the
 * catalog of the migrated database in AGI_LIVE_DATABASE_URL, with their constraints, keys
 * and indexes, so the SQL under test meets the schema the migrations made.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const TABLES = [
  'feature_flag_definitions',
  'platform_settings',
  'organizations',
  'background_jobs',
  'provider_cost_events',
  'feedback',
  'support_handoff_sessions',
  'support_handoff_messages',
  'support_tickets',
  'support_ticket_escalations',
  'improvement_issues',
  'improvement_reports',
  'improvement_issue_events',
  'improvement_tasks',
  'improvement_task_steps',
  'improvement_fixes',
  'improvement_fix_releases',
  'improvement_deployments',
  'improvement_approvals',
  'improvement_area_pauses',
  'improvement_history',
  'improvement_agents',
  'improvement_runners',
];

/** The migrated database to copy, or undefined to skip. Only a local one: this creates databases beside it. */
export function engineDatabaseUrl(): string | undefined {
  const url = process.env['AGI_LIVE_DATABASE_URL'];
  if (!url) return undefined;
  if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error('The improvement engine fixtures run only against a local database.');
  }
  return url;
}

interface ColumnRow {
  name: string;
  type: string;
  required: boolean;
  identity: string;
  generated: string;
  expression: string | null;
}

function columnDefinition(column: ColumnRow): string {
  const parts = [`"${column.name}" ${column.type}`];
  if (column.generated) parts.push(`generated always as (${column.expression}) stored`);
  else if (column.identity) parts.push('generated always as identity');
  else if (column.expression) parts.push(`default ${column.expression}`);
  if (column.required) parts.push('not null');
  return parts.join(' ');
}

async function definitionsOf(
  source: DatabaseAdapter,
  tables: readonly string[],
): Promise<string[]> {
  const extensions = await source.query<{ name: string }>(
    `select extname as name from pg_extension where extname = 'pg_trgm'`,
  );
  const statements = extensions.map(({ name }) => `create extension "${name}"`);
  const [touch] = await source.query<{ definition: string }>(
    `select pg_get_functiondef('public.set_row_updated_at()'::regprocedure) as definition`,
  );
  statements.push(touch!.definition);
  const keys: string[] = [];
  for (const table of tables) {
    const columns = await source.query<ColumnRow>(
      `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type,
              a.attnotnull as required, a.attidentity::text as identity,
              a.attgenerated::text as generated, pg_get_expr(d.adbin, d.adrelid) as expression
         from pg_attribute a
         left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = ('public.' || $1)::regclass and a.attnum > 0 and not a.attisdropped
        order by a.attnum`,
      [table],
    );
    for (const { expression } of columns) {
      const sequence = /nextval\('([\w.]+)'/u.exec(expression ?? '')?.[1];
      if (sequence) statements.push(`create sequence if not exists ${sequence}`);
    }
    statements.push(`create table public."${table}" (${columns.map(columnDefinition).join(', ')})`);
    const constraints = await source.query<{ name: string; kind: string; definition: string }>(
      `select c.conname as name, c.contype::text as kind, pg_get_constraintdef(c.oid) as definition
         from pg_constraint c left join pg_class target on target.oid = c.confrelid
        where c.conrelid = ('public.' || $1)::regclass
          and (c.contype in ('p', 'u', 'c')
               or (c.contype = 'f' and target.relname = any($2::text[])))`,
      [table, tables],
    );
    for (const constraint of constraints) {
      const statement = `alter table public."${table}" add constraint "${constraint.name}" ${constraint.definition}`;
      (constraint.kind === 'f' ? keys : statements).push(statement);
    }
    const indexes = await source.query<{ definition: string }>(
      `select pg_get_indexdef(i.indexrelid) as definition from pg_index i
        where i.indrelid = ('public.' || $1)::regclass
          and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid)`,
      [table],
    );
    statements.push(...indexes.map(({ definition }) => definition));
    const triggers = await source.query<{ definition: string }>(
      `select pg_get_triggerdef(t.oid) as definition from pg_trigger t
        where t.tgrelid = ('public.' || $1)::regclass and not t.tgisinternal
          and t.tgfoid = 'public.set_row_updated_at()'::regprocedure`,
      [table],
    );
    statements.push(...triggers.map(({ definition }) => definition));
  }
  return [...statements, ...keys];
}

/** Runs a statement PostgreSQL refuses inside a transaction, on an adapter that always opens one. */
async function outsideTransaction(db: DatabaseAdapter, statement: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute('commit');
    await tx.execute(statement);
  });
}

export interface PrivateDatabase {
  readonly db: DatabaseAdapter;
  readonly url: string;
  drop(): Promise<void>;
}

/** `alsoCopied` names what a file reads beyond the engine's own tables. */
export async function createEngineDatabase(
  sourceUrl: string,
  alsoCopied: readonly string[] = [],
): Promise<PrivateDatabase> {
  const source = createDatabaseClient({
    provider: 'postgres',
    connectionString: sourceUrl,
    poolSize: 2,
  });
  const name = `improvement_${randomUUID().replaceAll('-', '').slice(0, 12)}_test`;
  const statements = await definitionsOf(source, [...TABLES, ...alsoCopied]);
  await outsideTransaction(source, `create database ${name} template template0`);
  const address = new URL(sourceUrl);
  address.pathname = `/${name}`;
  const db = createDatabaseClient({
    provider: 'postgres',
    connectionString: address.toString(),
    poolSize: 8,
  });
  await db.transaction(async (tx) => {
    for (const statement of statements) await tx.execute(statement);
  });
  return {
    db,
    url: address.toString(),
    async drop() {
      await db.dispose();
      await outsideTransaction(source, `drop database ${name} with (force)`);
      await source.dispose();
    },
  };
}

export async function clearEngine(db: DatabaseAdapter): Promise<void> {
  await db.execute(
    `truncate public.improvement_issues, public.improvement_deployments,
              public.improvement_area_pauses, public.improvement_agents, public.improvement_runners,
              public.improvement_history, public.improvement_reports, public.feedback,
              public.support_tickets, public.platform_settings, public.feature_flag_definitions,
              public.background_jobs, public.provider_cost_events cascade`,
  );
}

export async function setLever(db: DatabaseAdapter, setting: 'on' | 'off'): Promise<void> {
  await db.execute('delete from public.feature_flag_definitions where key = $1', [
    PRODUCT_IMPROVEMENT_LEVER,
  ]);
  await insertFlagDefinition(
    platformLeverDefinition(platformLever(PRODUCT_IMPROVEMENT_LEVER)!, setting),
    db,
  );
}
