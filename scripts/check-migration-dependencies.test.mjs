import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import {
  ALLOWLIST_PATH,
  APPLIED_CHECKSUMS_PATH,
  APPLIED_STATE_PATH,
  MIGRATIONS_DIR,
  REPO_ROOT,
  SCAN_ROOT,
  findEditedAppliedMigrations,
  findMigrationDependencyReferences,
  loadAllowlist,
  loadAppliedThrough,
  loadDraftMigrations,
  migrationChecksum,
  parseDraftMigration,
} from './check-migration-dependencies.mjs';

const GUARD = path.join(REPO_ROOT, 'scripts', 'check-migration-dependencies.mjs');

const sandboxes = [];
function makeSandbox(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'migration-dep-'));
  sandboxes.push(dir);
  for (const [rel, contents] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, typeof contents === 'string' ? contents : JSON.stringify(contents), 'utf8');
  }
  return dir;
}
after(() => {
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true });
});

test('the real guard passes on the repository as it stands', () => {
  const result = spawnSync(process.execPath, [GUARD], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, `expected clean repo, got:\n${result.stderr}${result.stdout}`);
});

test('a migration at or below the recorded mark is not pending and an untracked later migration is', () => {
  const applied = [
    '-- 0200 widgets',
    '-- NOT YET APPLIED, draft only.',
    'begin;',
    'create table if not exists public.widgets (id uuid);',
    'commit;',
  ].join('\n');
  const pending = applied.replace('0200 widgets', '0201 gadgets').replace('widgets', 'gadgets');
  const sandbox = makeSandbox({
    [`${MIGRATIONS_DIR}/0200_widgets.sql`]: applied,
    [`${MIGRATIONS_DIR}/0201_gadgets.sql`]: pending,
    [APPLIED_STATE_PATH]: { schemaVersion: 1, appliedThrough: 200, recordedAt: '2026-09-18' },
  });
  spawnSync('git', ['init', '-q'], { cwd: sandbox });
  spawnSync('git', ['add', APPLIED_STATE_PATH, `${MIGRATIONS_DIR}/0200_widgets.sql`], {
    cwd: sandbox,
  });
  assert.equal(loadAppliedThrough({ repoRoot: sandbox }), 200);
  assert.deepEqual(
    loadDraftMigrations({ repoRoot: sandbox }).map((m) => m.number),
    [201],
  );
});

test('loadAppliedThrough rejects a config with no integer mark', () => {
  const sandbox = makeSandbox({
    [APPLIED_STATE_PATH]: { schemaVersion: 1, appliedThrough: 'all of them' },
  });
  assert.throws(() => loadAppliedThrough({ repoRoot: sandbox }), /integer appliedThrough/);
});

test('every real allowlist entry names a migration still pending in production', () => {
  const allowlist = loadAllowlist();
  const migrations = loadDraftMigrations();
  const pendingNumbers = new Set(migrations.map((m) => m.number));
  for (const entry of allowlist) {
    assert.ok(
      pendingNumbers.has(entry.migration),
      `${entry.file} allowlists migration ${entry.migration}, which is not currently pending`,
    );
  }
});

test('coordinated source dependencies cannot skip production schema verification before build', () => {
  const workflow = parse(
    readFileSync(path.join(REPO_ROOT, '.github/workflows/deploy-production.yml'), 'utf8'),
  );
  const steps = workflow.jobs['deploy-web'].steps;
  const verification = steps.findIndex((step) =>
    /^\s*pnpm db:migrate -- verify\s*$/m.test(step.run ?? ''),
  );
  const build = steps.findIndex((step) => /\bvercel build --prod\b/.test(step.run ?? ''));
  assert.ok(verification >= 0 && build > verification);
  assert.equal(steps[verification].if, undefined);
  assert.notEqual(steps[verification]['continue-on-error'], true);
  assert.notEqual(workflow.jobs['deploy-web']['continue-on-error'], true);
});

test('parseDraftMigration reads a numbered migration without relying on header prose', () => {
  const text =
    '-- 0001 applied\n\nbegin;\ncreate table if not exists public.widgets (id uuid);\ncommit;\n';
  const parsed = parseDraftMigration('0001_widgets.sql', text);
  assert.equal(parsed.number, 1);
  assert.deepEqual(parsed.tables, ['widgets']);
});

test('parseDraftMigration extracts a new table', () => {
  const text =
    '-- 0200 widgets\n-- NOT YET APPLIED, draft only.\nbegin;\ncreate table if not exists public.widgets (id uuid);\ncommit;\n';
  const parsed = parseDraftMigration('0200_widgets.sql', text);
  assert.equal(parsed.number, 200);
  assert.deepEqual(parsed.tables, ['widgets']);
  assert.deepEqual(parsed.columnsByTable, {});
});

test('parseDraftMigration extracts every column from a multi-column alter statement', () => {
  const text = [
    '-- 0201 widget columns',
    '-- NOT YET APPLIED, draft only.',
    'begin;',
    'alter table public.widgets',
    '  add column if not exists color text,',
    '  add column if not exists weight integer;',
    'commit;',
  ].join('\n');
  const parsed = parseDraftMigration('0201_widget_columns.sql', text);
  assert.deepEqual(parsed.columnsByTable, { widgets: ['color', 'weight'] });
});

test('parseDraftMigration keeps columns scoped to their own alter statement', () => {
  const text = [
    '-- 0202 two tables',
    '-- NOT YET APPLIED, draft only.',
    'begin;',
    'alter table public.widgets add column if not exists color text;',
    'alter table public.gadgets add column if not exists weight integer;',
    'commit;',
  ].join('\n');
  const parsed = parseDraftMigration('0202_two_tables.sql', text);
  assert.deepEqual(parsed.columnsByTable, { widgets: ['color'], gadgets: ['weight'] });
});

const DRAFT_MIGRATION = {
  number: 200,
  fileName: '0200_widgets.sql',
  tables: ['widgets'],
  columnsByTable: { gadgets: ['weight'] },
};

test('findMigrationDependencyReferences flags a file that names a new table', () => {
  const sandbox = makeSandbox({
    'apps/web/lib/example.ts': "export const table = 'widgets';\n",
  });
  const refs = findMigrationDependencyReferences({
    migrations: [DRAFT_MIGRATION],
    filePaths: [path.join(sandbox, 'apps/web/lib/example.ts')],
    repoRoot: sandbox,
  });
  assert.equal(refs.length, 1);
  assert.deepEqual(refs[0].identifiers, ['widgets']);
});

test('findMigrationDependencyReferences ignores prose, comments and ui labels naming a table', () => {
  const sandbox = makeSandbox({
    'apps/web/lib/prose.ts':
      "// widgets are counted here\nexport const label = 'Provisioned widgets (Enterprise)';\n",
    'apps/web/lib/key.ts': 'export const notes = { widgets: "cascades" };\n',
  });
  const refs = findMigrationDependencyReferences({
    migrations: [DRAFT_MIGRATION],
    filePaths: [
      path.join(sandbox, 'apps/web/lib/prose.ts'),
      path.join(sandbox, 'apps/web/lib/key.ts'),
    ],
    repoRoot: sandbox,
  });
  assert.deepEqual(
    refs.map((ref) => ref.file),
    ['apps/web/lib/key.ts'],
  );
});

test('findMigrationDependencyReferences flags a column only alongside its owning table', () => {
  const sandbox = makeSandbox({
    'apps/web/lib/both.ts': "export const q = 'select weight from gadgets';\n",
    'apps/web/lib/column-only.ts': 'export const w = someRow.weight;\n',
  });
  const refs = findMigrationDependencyReferences({
    migrations: [DRAFT_MIGRATION],
    filePaths: [
      path.join(sandbox, 'apps/web/lib/both.ts'),
      path.join(sandbox, 'apps/web/lib/column-only.ts'),
    ],
    repoRoot: sandbox,
  });
  assert.equal(refs.length, 1);
  assert.equal(refs[0].file, 'apps/web/lib/both.ts');
  assert.deepEqual(refs[0].identifiers, ['gadgets.weight']);
});

test('findMigrationDependencyReferences ignores test files and files outside apps/web', () => {
  const sandbox = makeSandbox({
    'apps/web/lib/widgets.test.ts': "export const table = 'widgets';\n",
    'apps/desktop/src/lib/widgets.ts': "export const table = 'widgets';\n",
  });
  const refs = findMigrationDependencyReferences({
    migrations: [DRAFT_MIGRATION],
    filePaths: [
      path.join(sandbox, 'apps/web/lib/widgets.test.ts'),
      path.join(sandbox, 'apps/desktop/src/lib/widgets.ts'),
    ],
    repoRoot: sandbox,
  });
  assert.equal(refs.length, 0);
});

test('parseDraftMigration reads both create function forms, quoted names included', () => {
  const text = [
    '-- 0203 widget functions',
    'begin;',
    'create function public.widget_count(p_owner text)',
    'returns bigint language sql as $$ select 1 $$;',
    'CREATE OR REPLACE FUNCTION public."widget_total" (p_owner text)',
    'returns bigint language sql as $$ select 1 $$;',
    'create or replace function private.widget_secret() returns int language sql as $$ select 1 $$;',
    'commit;',
  ].join('\n');
  const parsed = parseDraftMigration('0203_widget_functions.sql', text);
  assert.deepEqual(parsed.functions, ['widget_count', 'widget_total']);
  assert.deepEqual(parsed.tables, []);
});

const FUNCTION_MIGRATION = {
  number: 203,
  fileName: '0203_widget_functions.sql',
  tables: [],
  columnsByTable: {},
  functions: ['widget_count', 'widget_total'],
};

function functionRefs(files) {
  const sandbox = makeSandbox(files);
  return findMigrationDependencyReferences({
    migrations: [FUNCTION_MIGRATION],
    filePaths: Object.keys(files).map((rel) => path.join(sandbox, rel)),
    repoRoot: sandbox,
  });
}

test('findMigrationDependencyReferences flags a function called in a select list, a join or a from', () => {
  const refs = functionRefs({
    'apps/web/lib/select-list.ts':
      'export const q = `select snapshot.*, public.widget_count($1) as n from snapshot`;\n',
    'apps/web/lib/cross-join.ts':
      'export const q = `select * from t cross join public.widget_total($1::uuid) total`;\n',
    'apps/web/lib/multi-line.ts':
      'export const q = `select id\n       from\n         public.widget_count($1)`;\n',
    'apps/web/lib/bare.ts': "export const q = 'select * from widget_total($1)';\n",
  });
  assert.deepEqual(
    refs.map((ref) => [ref.file, ref.migration, ref.identifiers]),
    [
      ['apps/web/lib/bare.ts', 203, ['widget_total()']],
      ['apps/web/lib/cross-join.ts', 203, ['widget_total()']],
      ['apps/web/lib/multi-line.ts', 203, ['widget_count()']],
      ['apps/web/lib/select-list.ts', 203, ['widget_count()']],
    ],
  );
});

test('parseDraftMigration reads a function created without a schema, which lands in public', () => {
  const text = [
    'create or replace function widget_count(p_owner text)',
    'returns bigint language sql as $$ select 1 $$;',
    'create function "widget_total"() returns bigint language sql as $$ select 1 $$;',
    'create function audit.widget_audit() returns int language sql as $$ select 1 $$;',
  ].join('\n');
  const parsed = parseDraftMigration('0203_widget_functions.sql', text);
  assert.deepEqual(parsed.functions, ['widget_count', 'widget_total']);
});

test('findMigrationDependencyReferences flags an unqualified call wherever SQL can make one', () => {
  const refs = functionRefs({
    'apps/web/lib/comma-select.ts': 'export const q = `select id, widget_count($1) from t`;\n',
    'apps/web/lib/coalesce.ts': 'export const q = `select coalesce(widget_count($1), 0)`;\n',
    'apps/web/lib/where.ts': 'export const q = `select 1 from t where n = widget_total($1)`;\n',
    'apps/web/lib/lateral.ts':
      'export const q = `select * from t join lateral widget_count(t.owner) c on true`;\n',
    'apps/web/lib/comma-from.ts': 'export const q = `select * from t, widget_total($1) w`;\n',
    'apps/web/lib/values.ts': 'export const q = `insert into t values (widget_count($1))`;\n',
    'apps/web/lib/regproc.ts': "export const q = `select to_regproc('public.widget_total')`;\n",
  });
  assert.deepEqual(
    refs.map((ref) => [ref.file, ref.identifiers]),
    [
      ['apps/web/lib/coalesce.ts', ['widget_count()']],
      ['apps/web/lib/comma-from.ts', ['widget_total()']],
      ['apps/web/lib/comma-select.ts', ['widget_count()']],
      ['apps/web/lib/lateral.ts', ['widget_count()']],
      ['apps/web/lib/regproc.ts', ['widget_total()']],
      ['apps/web/lib/values.ts', ['widget_count()']],
      ['apps/web/lib/where.ts', ['widget_total()']],
    ],
  );
});

test('findMigrationDependencyReferences flags a regprocedure signature naming the function', () => {
  const refs = functionRefs({
    'apps/web/lib/probe.ts': "export const SIGNATURE = 'public.widget_count(text)';\n",
  });
  assert.deepEqual(refs[0]?.identifiers, ['widget_count()']);
});

test('findMigrationDependencyReferences ignores a function name with no call, in comments, or in tests', () => {
  const refs = functionRefs({
    'apps/web/lib/event.ts':
      "logger.error({ event: 'widget_count_failed' }, 'widget_count could not be read');\n",
    'apps/web/lib/prefix.ts': "export const q = 'select public.widget_count_v2($1)';\n",
    'apps/web/lib/comment.ts':
      '/** Reads public.widget_count(owner) once 0203 ships. */\nexport const x = 1;\n',
    'apps/web/lib/widgets.test.ts': "export const q = 'select public.widget_count($1)';\n",
  });
  assert.deepEqual(refs, []);
});

test('findMigrationDependencyReferences reports a function call against each migration that defines it', () => {
  const sandbox = makeSandbox({
    'apps/web/lib/caller.ts': "export const q = 'select * from public.widget_count($1)';\n",
  });
  const refs = findMigrationDependencyReferences({
    migrations: [
      FUNCTION_MIGRATION,
      {
        ...FUNCTION_MIGRATION,
        number: 204,
        fileName: '0204_widget_count_v2.sql',
        functions: ['widget_count'],
      },
    ],
    filePaths: [path.join(sandbox, 'apps/web/lib/caller.ts')],
    repoRoot: sandbox,
  });
  assert.deepEqual(
    refs.map((ref) => ref.migration),
    [203, 204],
  );
});

test('loadAllowlist rejects an entry with no reason', () => {
  const sandbox = makeSandbox({
    [ALLOWLIST_PATH]: {
      schemaVersion: 1,
      entries: [{ file: 'apps/web/lib/x.ts', migration: 200, reason: '' }],
    },
  });
  assert.throws(() => loadAllowlist({ repoRoot: sandbox }), /non-empty reason/);
});

test('constants point at the expected repo paths', () => {
  assert.equal(MIGRATIONS_DIR, 'apps/web/db/neon');
  assert.equal(SCAN_ROOT, 'apps/web');
  assert.equal(ALLOWLIST_PATH, 'scripts/config/migration-dependency-allowlist.json');
});

test('an applied migration may never change, and a pending one may', () => {
  const applied = 'create table public.a (id int);\n';
  const repoRoot = makeSandbox({
    [APPLIED_STATE_PATH]: { appliedThrough: 1 },
    [APPLIED_CHECKSUMS_PATH]: { '0001_a.sql': migrationChecksum(applied) },
    [`${MIGRATIONS_DIR}/0001_a.sql`]: applied,
    [`${MIGRATIONS_DIR}/0002_b.sql`]: 'create table public.b (id int);\n',
  });
  assert.deepEqual(findEditedAppliedMigrations({ repoRoot }), []);
  writeFileSync(
    path.join(repoRoot, MIGRATIONS_DIR, '0001_a.sql'),
    `${applied}alter table public.a add column x int;\n`,
  );
  assert.deepEqual(findEditedAppliedMigrations({ repoRoot }), [
    '0001_a.sql changed after it was applied',
  ]);
  writeFileSync(path.join(repoRoot, APPLIED_STATE_PATH), JSON.stringify({ appliedThrough: 2 }));
  assert.equal(
    findEditedAppliedMigrations({ repoRoot }).at(-1),
    '0002_b.sql is applied but has no recorded checksum',
  );
});
