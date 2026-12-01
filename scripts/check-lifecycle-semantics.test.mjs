import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CONTRACT_PATH,
  MIGRATIONS_DIR,
  READ_CLASSES,
  REPO_ROOT,
  SEMANTICS_MODULE,
  checkLifecycleSemantics,
  findMarkedTables,
  findShareSurfaces,
  findUnfilteredReads,
} from './check-lifecycle-semantics.mjs';

const roots = [];

function write(root, relativePath, contents) {
  const absolute = path.join(root, relativePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, contents);
}

const MIGRATION = `
create table web_conversations (
  id uuid primary key,
  user_id text not null,
  deleted_at timestamptz
);
create table published_artifacts (
  id uuid primary key,
  conversation_id uuid references public.web_conversations(id) on delete cascade,
  visibility text not null
);
`;

const RESTORE = `update web_conversations set deleted_at = null where id = $1`;
const PURGE = `delete from web_conversations where deleted_at < now() - interval '30 days'`;
const REVOKE = `update published_artifacts set visibility = 'private' where conversation_id = $1`;

function contract(overrides = {}) {
  return {
    markerColumns: { softDeleted: ['deleted_at'], archived: ['archived_at'] },
    archiveFacets: ['listed', 'searchable', 'aiRetrievable', 'retentionClockRunning', 'restorable'],
    sharingOutcomes: ['revoked', 'preserved', 'narrowed'],
    predicateHelpers: [],
    resources: {
      web_conversations: {
        concept: 'conversation',
        softDeleted: {
          column: 'deleted_at',
          purgedBy: 'apps/web/lib/purge.ts',
          restoredBy: 'apps/web/lib/restore.ts',
          sharing: {
            outcome: 'revoked',
            surfaces: ['published_artifacts'],
            revokedBy: 'apps/web/lib/revoke.ts',
          },
        },
      },
    },
    recoveryGaps: [],
    readExemptions: [],
    ...overrides,
  };
}

function fixture(overrides = {}, files = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'lifecycle-semantics-'));
  roots.push(root);
  execFileSync('git', ['-C', root, 'init', '--quiet']);
  write(root, `${MIGRATIONS_DIR}/0001_chat.sql`, MIGRATION);
  write(root, CONTRACT_PATH, JSON.stringify(contract(overrides)));
  write(
    root,
    SEMANTICS_MODULE,
    `export const RESOURCE_LIFECYCLE_SEMANTICS = {
  active: { listed: true, searchable: true, aiRetrievable: true, retentionClockRunning: true, restorable: false },
  archived: { listed: false, searchable: false, aiRetrievable: false, retentionClockRunning: true, restorable: true },
};`,
  );
  write(root, 'apps/web/lib/restore.ts', `export const sql = \`${RESTORE}\`;`);
  write(root, 'apps/web/lib/purge.ts', `export const sql = \`${PURGE}\`;`);
  write(root, 'apps/web/lib/revoke.ts', `export const sql = \`${REVOKE}\`;`);
  for (const [relativePath, contents] of Object.entries(files)) write(root, relativePath, contents);
  return root;
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('a clean fixture passes', () => {
  const { errors, unrecorded } = checkLifecycleSemantics(fixture());
  assert.deepEqual(errors, []);
  assert.deepEqual(unrecorded, []);
});

test('the shared project scope must still filter deleted rows at its canonical owner', () => {
  const reader = 'apps/web/lib/read-project.ts';
  const owner = 'apps/web/lib/server/project-read-access.ts';
  const root = fixture(
    {},
    {
      [reader]:
        "import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';\nexport const sql = `select p.id from public.user_projects p where ${READABLE_PROJECT_SCOPE_SQL}`;",
      [owner]:
        'export const READABLE_PROJECT_SCOPE_SQL = `p.id = $1 and p.user_id = $2 and p.deleted_at is null`;',
    },
  );
  const inspect = () =>
    findUnfilteredReads({
      repoRoot: root,
      files: [reader],
      contract: { predicateHelpers: [] },
      marked: new Map([['user_projects', { softDeleted: 'deleted_at' }]]),
    });
  assert.deepEqual(inspect(), []);
  write(root, owner, 'export const READABLE_PROJECT_SCOPE_SQL = `p.id = $1 and p.user_id = $2`;');
  assert.equal(inspect().length, 1);
});

test('repository content reads preserve withdrawal and provenance reads declare their purpose', () => {
  const { errors, unrecorded } = checkLifecycleSemantics(REPO_ROOT);
  assert.deepEqual(errors, []);
  assert.deepEqual(unrecorded, []);
});

test('a withdrawable table nobody declared fails', () => {
  const root = fixture({ resources: {} });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('declares no')),
    errors.join('\n'),
  );
});

test('a declared marker column the migrations do not carry fails', () => {
  const root = fixture({
    resources: {
      web_conversations: {
        concept: 'conversation',
        softDeleted: { column: 'removed_at', purgedBy: null, restoredBy: null },
      },
    },
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('migrations give it deleted_at')),
    errors.join('\n'),
  );
});

test('a soft delete nobody can undo fails until it is recorded', () => {
  const withoutRestore = contract().resources.web_conversations;
  const root = fixture({
    resources: {
      web_conversations: {
        ...withoutRestore,
        softDeleted: { ...withoutRestore.softDeleted, restoredBy: null },
      },
    },
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('names nothing that puts it back')),
    errors.join('\n'),
  );
});

test('a soft delete nothing purges fails until it is recorded', () => {
  const base = contract().resources.web_conversations;
  const root = fixture({
    resources: {
      web_conversations: { ...base, softDeleted: { ...base.softDeleted, purgedBy: null } },
    },
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('nothing purges it')),
    errors.join('\n'),
  );
});

test('a recovery gap with no fix fails, and a stale one fails too', () => {
  const base = contract().resources.web_conversations;
  const root = fixture({
    resources: {
      web_conversations: { ...base, softDeleted: { ...base.softDeleted, purgedBy: null } },
    },
    recoveryGaps: [
      { table: 'web_conversations', facet: 'softDeleted.purge', why: 'no sweep yet', fix: '' },
      { table: 'web_conversations', facet: 'archived.restore', why: 'x', fix: 'y' },
    ],
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('does not say what would close it')),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => error.includes('no longer describes a real gap')),
    errors.join('\n'),
  );
});

test('a named restore site that never writes the marker fails', () => {
  const root = fixture({}, { 'apps/web/lib/restore.ts': 'export const sql = `select 1`;' });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('never writes deleted_at')),
    errors.join('\n'),
  );
});

test('a named purge site that never deletes the table fails', () => {
  const root = fixture({}, { 'apps/web/lib/purge.ts': 'export const sql = `select deleted_at`;' });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('never deletes from it')),
    errors.join('\n'),
  );
});

test('a share surface the resource does not name fails', () => {
  const base = contract().resources.web_conversations;
  const root = fixture({
    resources: {
      web_conversations: {
        ...base,
        softDeleted: {
          ...base.softDeleted,
          sharing: { outcome: 'revoked', surfaces: [], revokedBy: 'apps/web/lib/revoke.ts' },
        },
      },
    },
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('which its softDeleted')),
    errors.join('\n'),
  );
});

test('claiming revocation without a site that touches the share surface fails', () => {
  const root = fixture({}, { 'apps/web/lib/revoke.ts': 'export const sql = `select 1`;' });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('mentions none of')),
    errors.join('\n'),
  );
});

test('an unfiltered production read fails', () => {
  const root = fixture(
    {},
    {
      'apps/web/lib/services/thread.ts':
        'export const sql = `select id from web_conversations where user_id = $1`;',
    },
  );
  const { unrecorded } = checkLifecycleSemantics(root);
  assert.deepEqual(
    unrecorded.map((read) => `${read.file}#${read.table}`),
    ['apps/web/lib/services/thread.ts#web_conversations'],
  );
});

test('a filtered production read passes, and a comment does not count as one', () => {
  const root = fixture(
    {},
    {
      'apps/web/lib/services/thread.ts':
        'export const sql = `select id from web_conversations where deleted_at is null`;',
      'apps/web/lib/services/doc.ts':
        '// reads from web_conversations one day\nexport const x = 1;',
    },
  );
  const { unrecorded, errors } = checkLifecycleSemantics(root);
  assert.deepEqual(unrecorded, []);
  assert.deepEqual(errors, []);
});

const HELPER_CONTRACT = {
  predicateHelpers: [
    {
      symbol: 'activePredicate',
      module: 'apps/web/lib/p.ts',
      resources: ['web_conversations'],
    },
  ],
};
const HELPER_MODULE =
  "export function activePredicate(alias = '') {\n  return `${alias}deleted_at is null`;\n}\n";
const HELPER_READ =
  'export const sql = `select id from web_conversations where ${activePredicate()}`;';

test('a declared predicate helper stands in for the marker when it is imported from its module', () => {
  const root = fixture(HELPER_CONTRACT, {
    'apps/web/lib/p.ts': HELPER_MODULE,
    'apps/web/lib/services/thread.ts': `import { activePredicate } from '@/lib/p';\n${HELPER_READ}`,
    'apps/web/lib/services/relative.ts': `import { activePredicate } from '../p';\n${HELPER_READ}`,
  });
  const { unrecorded } = checkLifecycleSemantics(root);
  assert.deepEqual(unrecorded, []);
});

test('a same-named helper defined or imported elsewhere does not stand in for the marker', () => {
  const root = fixture(HELPER_CONTRACT, {
    'apps/web/lib/p.ts': HELPER_MODULE,
    'apps/web/lib/services/local.ts': `function activePredicate() {\n  return 'true';\n}\n${HELPER_READ}`,
    'apps/web/lib/services/other.ts': `import { activePredicate } from '@/lib/other';\n${HELPER_READ}`,
    'apps/web/lib/services/bare.ts': HELPER_READ,
  });
  const { unrecorded } = checkLifecycleSemantics(root);
  assert.deepEqual(unrecorded.map((read) => read.file).sort(), [
    'apps/web/lib/services/bare.ts',
    'apps/web/lib/services/local.ts',
    'apps/web/lib/services/other.ts',
  ]);
});

test('a declared predicate helper that no longer states the marker stands in for nothing', () => {
  const root = fixture(HELPER_CONTRACT, {
    'apps/web/lib/p.ts': 'export function activePredicate() {\n  return `id is not null`;\n}\n',
    'apps/web/lib/services/thread.ts': `import { activePredicate } from '@/lib/p';\n${HELPER_READ}`,
  });
  const { unrecorded } = checkLifecycleSemantics(root);
  assert.deepEqual(
    unrecorded.map((read) => read.file),
    ['apps/web/lib/services/thread.ts'],
  );
});

test('a recorded read needs a known class, a reason, and a fix when it is a defect', () => {
  const root = fixture(
    {
      readExemptions: [
        {
          file: 'apps/web/lib/services/thread.ts',
          table: 'web_conversations',
          class: 'wishful',
          why: '',
        },
        {
          file: 'apps/web/lib/services/gone.ts',
          table: 'web_conversations',
          class: 'defect',
          why: 'x',
        },
      ],
    },
    {
      'apps/web/lib/services/thread.ts':
        'export const sql = `select id from web_conversations where user_id = $1`;',
    },
  );
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes(`which is not one of ${READ_CLASSES.join(', ')}`)),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => error.includes('carries no reason')),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => error.includes('does not name its fix')),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => error.includes('no longer reads withdrawn rows')),
    errors.join('\n'),
  );
});

function unrecordedIn(files) {
  return checkLifecycleSemantics(fixture({}, files)).unrecorded.map((read) => read.file);
}

test('a second statement in the same file is judged on its own', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/thread.ts': `
        export const visible = \`select id from web_conversations where deleted_at is null\`;
        export const every = \`select title from web_conversations where user_id = $1\`;
      `,
    }),
    ['apps/web/lib/services/thread.ts'],
  );
});

test('a join filtered on one side only is judged on both', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/thread.ts': `export const sql = \`
        select source.title, target.title
          from web_conversations as source
          join web_conversations as target on target.id = source.id
         where source.deleted_at is null\`;`,
    }),
    ['apps/web/lib/services/thread.ts'],
  );
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/thread.ts': `export const sql = \`
        select source.title, target.title
          from web_conversations as source
          join web_conversations as target on target.id = source.id
         where source.deleted_at is null and target.deleted_at is null\`;`,
    }),
    [],
  );
});

test('a qualified marker in the column list is not a filter', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/thread.ts': `export const sql = \`
        select c.id, c.deleted_at from web_conversations c where c.user_id = $1\`;`,
    }),
    ['apps/web/lib/services/thread.ts'],
  );
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/thread.ts': `export const sql = \`
        select c.id from web_conversations c where c.deleted_at is null\`;`,
    }),
    [],
  );
});

test('a recursive walk is judged at every step, not only at its anchor', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/chain.ts': `export const sql = \`
        with recursive chain as (
          select c.id, c.parent_id from web_conversations c
           where c.id = $1 and c.deleted_at is null
          union all
          select p.id, p.parent_id from web_conversations p
            join chain on p.id = chain.parent_id
        )
        select id from chain\`;`,
    }),
    ['apps/web/lib/services/chain.ts'],
  );
});

test('a copy is a read of what it copies', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/fork.ts': `export const sql = \`
        insert into web_conversations (id, title, deleted_at)
        select gen_random_uuid(), title, deleted_at
          from web_conversations
         where user_id = $1\`;`,
    }),
    ['apps/web/lib/services/fork.ts'],
  );
});

test('a predicate the module assembles at runtime counts, and its absence still fails', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/search.ts': `
        const clauses = ['user_id = $1'];
        clauses.push('deleted_at is null');
        export const sql = \`select id from web_conversations where \${clauses.join(' and ')}\`;
      `,
    }),
    [],
  );
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/search.ts': `
        const clauses = ['user_id = $1'];
        clauses.push('title ilike $2');
        export const sql = \`select id from web_conversations where \${clauses.join(' and ')}\`;
      `,
    }),
    ['apps/web/lib/services/search.ts'],
  );
});

test('a predicate pushed under a condition is not one the statement always carries', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/search.ts': `
        const clauses = ['user_id = $1'];
        if (!includeDeleted) clauses.push('deleted_at is null');
        export const sql = \`select id from web_conversations where \${clauses.join(' and ')}\`;
      `,
    }),
    ['apps/web/lib/services/search.ts'],
  );
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/search.ts': `
        const clauses = ['user_id = $1'];
        if (recent) {
          clauses.push('deleted_at is null');
        }
        export const sql = \`select id from web_conversations where \${clauses.join(' and ')}\`;
      `,
    }),
    ['apps/web/lib/services/search.ts'],
  );
});

test('a fragment is judged in the statement that splices it, not on its own', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/runs.ts': `
        const LATERAL = \`left join lateral (
          select c.title from web_conversations c where c.id = runs.conversation_id limit 1
        ) recent on true\`;
        export const sql = \`select runs.id from cloud_agent_runs runs \${LATERAL}\`;
      `,
    }),
    ['apps/web/lib/services/runs.ts'],
  );
});

test('naming the marker in a select list is not filtering on it', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/listing.ts':
        'export const sql = `select id, title, deleted_at from web_conversations where user_id = $1`;',
    }),
    ['apps/web/lib/services/listing.ts'],
  );
});

test('prose that names a table is not a statement', () => {
  assert.deepEqual(
    unrecordedIn({
      'apps/web/lib/services/notes.ts':
        "export const note = 'Rebuilt from web_conversations, which the export already carries in full.';",
    }),
    [],
  );
});

test('the guard and the shared contract agree on what a read class is', () => {
  const module = readFileSync(
    path.join(process.cwd(), 'packages/contracts/types/src/lifecycle-semantics.ts'),
    'utf8',
  );
  const block = /LIFECYCLE_READ_CLASSES = \[([^\]]*)\]/.exec(module);
  assert.ok(block !== null, 'LIFECYCLE_READ_CLASSES is no longer a literal list');
  assert.deepEqual(
    [...block[1].matchAll(/'([a-z-]+)'/g)].map((match) => match[1]),
    [...READ_CLASSES],
  );
});

test('an archive the shared contract calls searchable fails', () => {
  const root = fixture();
  write(
    root,
    SEMANTICS_MODULE,
    `export const RESOURCE_LIFECYCLE_SEMANTICS = {
  archived: { listed: false, searchable: true, aiRetrievable: true, retentionClockRunning: true, restorable: true },
};`,
  );
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('searchable or retrievable')),
    errors.join('\n'),
  );
});

test('the markers, the share surfaces and the reads are derived, not listed', () => {
  const root = fixture();
  const tables = new Map([
    ['web_conversations', new Set(['id', 'deleted_at'])],
    ['published_artifacts', new Set(['id', 'conversation_id', 'visibility'])],
  ]);
  const marked = findMarkedTables({ tables, contract: contract() });
  assert.deepEqual([...marked.keys()], ['web_conversations']);

  const surfaces = findShareSurfaces({
    tables,
    foreignKeys: [{ child: 'published_artifacts', parent: 'web_conversations' }],
  });
  assert.deepEqual([...(surfaces.get('web_conversations') ?? [])], ['published_artifacts']);

  write(
    root,
    'apps/web/lib/services/thread.ts',
    'export const sql = `select id from web_conversations`;',
  );
  const reads = findUnfilteredReads({
    repoRoot: root,
    files: ['apps/web/lib/services/thread.ts'],
    contract: contract(),
    marked,
  });
  assert.deepEqual(reads, [
    { file: 'apps/web/lib/services/thread.ts', table: 'web_conversations', marker: 'deleted_at' },
  ]);
});

const STORE_MIGRATION = `
create table retrieval_documents (
  id uuid primary key,
  user_id text not null,
  created_at timestamptz not null
);
create table retrieval_chunks (
  id uuid primary key,
  document_id uuid not null references public.retrieval_documents(id) on delete cascade,
  embedding vector(1536),
  created_at timestamptz not null
);
create table security_audit_logs (
  id uuid primary key,
  user_id text not null,
  created_at timestamptz not null
);
`;

function storeFixture(stores, files = {}) {
  const root = fixture(
    {
      hardDeleteStores: stores,
      hardDeleteExclusions: [],
    },
    files,
  );
  write(root, `${MIGRATIONS_DIR}/0002_stores.sql`, STORE_MIGRATION);
  return root;
}

const ERASURE = `export const sql = \`delete from retrieval_documents where user_id = $1\`;`;

test('a derived store nothing erases fails, and a cascade from an erased root passes', () => {
  const reached = storeFixture(
    {
      'derived-index': {
        why: 'a copy made searchable',
        namePattern: '(_index|retrieval_documents)$',
        clearedBy: ['apps/web/lib/erase.ts'],
      },
      embeddings: {
        why: 'the resource in a form a model can recall',
        columnPattern: 'embedding',
        clearedBy: ['apps/web/lib/erase.ts'],
      },
    },
    { 'apps/web/lib/erase.ts': ERASURE },
  );
  assert.deepEqual(checkLifecycleSemantics(reached).errors, []);

  const orphaned = storeFixture(
    {
      embeddings: {
        why: 'the resource in a form a model can recall',
        columnPattern: 'embedding',
        clearedBy: ['apps/web/lib/erase.ts'],
      },
    },
    { 'apps/web/lib/erase.ts': 'export const sql = `select 1`;' },
  );
  const { errors } = checkLifecycleSemantics(orphaned);
  assert.ok(
    errors.some((error) => error.includes('retrieval_chunks belongs to the "embeddings" store')),
    errors.join('\n'),
  );
});

test('a store pattern that matches nothing fails', () => {
  const root = storeFixture({
    caches: { why: 'a cached body outlives its row', namePattern: '_cache$', clearedBy: [] },
  });
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('matches no table')),
    errors.join('\n'),
  );
});

test('a retained store that erasure deletes fails', () => {
  const root = storeFixture(
    {
      'audit-trail': {
        why: 'the record that something happened',
        namePattern: '(audit_logs|audit_events)$',
        retained: true,
        clearedBy: ['apps/web/lib/erase.ts'],
      },
    },
    {
      'apps/web/lib/erase.ts':
        'export const sql = `delete from security_audit_logs where id = $1`;',
    },
  );
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('is retained by "audit-trail"')),
    errors.join('\n'),
  );
});

test('a hard-delete exclusion needs a reason and goes when erasure reaches the table', () => {
  const root = storeFixture(
    {
      embeddings: {
        why: 'the resource in a form a model can recall',
        columnPattern: 'embedding',
        clearedBy: ['apps/web/lib/erase.ts'],
      },
    },
    { 'apps/web/lib/erase.ts': ERASURE },
  );
  write(
    root,
    CONTRACT_PATH,
    JSON.stringify({
      ...JSON.parse(readFileSync(path.join(root, CONTRACT_PATH), 'utf8')),
      hardDeleteExclusions: [{ table: 'retrieval_chunks', store: 'embeddings', why: '' }],
    }),
  );
  const { errors } = checkLifecycleSemantics(root);
  assert.ok(
    errors.some((error) => error.includes('is now reached by erasure')),
    errors.join('\n'),
  );
  assert.ok(
    errors.some((error) => error.includes('carries no reason')),
    errors.join('\n'),
  );
});

function retirementFixture(overrides = {}, files = {}) {
  const declared = contract();
  Object.assign(declared.resources.web_conversations.softDeleted, {
    restoredBy: null,
    purgedBy: 'apps/web/lib/physical-cleanup.ts',
    retirement: {
      retiredBy: 'apps/web/lib/retire.ts',
      reason:
        'Retirement is an explicitly confirmed irreversible deletion; queued physical cleanup cannot safely restore references while the object is being removed.',
    },
    ...overrides,
  });
  return fixture(declared, {
    'apps/web/lib/retire.ts':
      'export const sql = `update web_conversations set deleted_at = now() where id = $1`;',
    'apps/web/lib/physical-cleanup.ts':
      'export async function cleanup(input) { await input.remove(); }',
    ...files,
  });
}

test('irreversible retirement names both the marker writer and physical cleanup', () => {
  const result = checkLifecycleSemantics(retirementFixture());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.unrecorded, []);
});

for (const [name, overrides, files] of [
  ['a restore claim', { restoredBy: 'apps/web/lib/restore.ts' }, {}],
  ['a missing retirement writer', {}, { 'apps/web/lib/retire.ts': 'export const nothing = true;' }],
  [
    'a missing physical remover',
    {},
    { 'apps/web/lib/physical-cleanup.ts': 'export const nothing = true;' },
  ],
  [
    'an unexplained exception',
    { retirement: { retiredBy: 'apps/web/lib/retire.ts', reason: '' } },
    {},
  ],
]) {
  test(`retirement rejects ${name}`, () => {
    assert.ok(
      checkLifecycleSemantics(retirementFixture(overrides, files)).errors.some((error) =>
        error.includes('retirement needs'),
      ),
    );
  });
}
