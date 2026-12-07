import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  findUncheckedProjectContextLoads,
  findUnloadedProjectRenders,
  findUnscopedProjectReads,
  projectScopedTables,
  extractStatements,
} from './lib/project-context-boundary.mjs';
import { renderers, run, uncheckedLoads } from './check-project-context-boundary.mjs';
import { expandProjectReadScope, PROJECT_READ_SCOPE_OWNER } from './lib/project-scope-sql.mjs';

const MIGRATION = `
create table if not exists public.user_projects (
  id uuid primary key,
  user_id text not null,
  deleted_at timestamptz
);

create table if not exists public.project_knowledge_files (
  id uuid primary key,
  project_id uuid not null,
  deleted_at timestamptz
);
`;

function makeRepo(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'project-boundary-'));
  mkdirSync(path.join(root, 'apps/web/db/neon'), { recursive: true });
  writeFileSync(path.join(root, 'apps/web/db/neon/0001_projects.sql'), MIGRATION);
  for (const [relative, source] of Object.entries(files)) {
    const full = path.join(root, relative);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, source);
  }
  return root;
}

test('enumerates the project-scoped tables from the migrations', () => {
  const root = makeRepo({});
  try {
    const tables = projectScopedTables(root);
    assert.ok(tables.has('user_projects'));
    assert.ok(tables.has('project_knowledge_files'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolves the shared project predicate only through its real binding and owner', () => {
  const predicate =
    'p.id = $1 and p.user_id = $2 and p.organization_id is not distinct from $3::uuid';
  const declaration = `export const READABLE_PROJECT_SCOPE_SQL = \`${predicate}\`;`;
  const source = "import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';";
  const sql =
    'select f.* from project_knowledge_files f where f.project_id = $1 and ${READABLE_PROJECT_SCOPE_SQL}';
  const relative = 'apps/web/lib/server/project-knowledge-files.ts';
  const root = makeRepo({ [PROJECT_READ_SCOPE_OWNER]: declaration });
  try {
    assert.ok(expandProjectReadScope(sql, source, relative, root).includes(predicate));
    assert.equal(
      expandProjectReadScope(
        sql,
        source.replace('project-read-access', 'untrusted'),
        relative,
        root,
      ),
      sql,
    );
    assert.equal(expandProjectReadScope(sql, `// ${source}`, relative, root), sql);
    assert.equal(
      expandProjectReadScope(
        sql,
        `${source}\nconst READABLE_PROJECT_SCOPE_SQL = 'true';`,
        relative,
        root,
      ),
      sql,
    );
    writeFileSync(
      path.join(root, PROJECT_READ_SCOPE_OWNER),
      declaration.replace(predicate, '${unresolved}'),
    );
    assert.equal(expandProjectReadScope(sql, source, relative, root), sql);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fails on a project read that binds no account', () => {
  const root = makeRepo({
    'apps/web/lib/services/leaky.ts': `
      export async function readFiles(db, projectId) {
        return db.query(
          \`select id, file_name
             from project_knowledge_files
            where project_id = $1 and deleted_at is null\`,
          [projectId],
        );
      }
    `,
  });
  try {
    const findings = findUnscopedProjectReads(root);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].file, 'apps/web/lib/services/leaky.ts');
    assert.deepEqual(findings[0].tables, ['project_knowledge_files']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('accepts a project read that binds the owner in the same statement', () => {
  const root = makeRepo({
    'apps/web/lib/services/scoped.ts': `
      export async function readFiles(db, projectId, userId) {
        return db.query(
          \`select k.id
             from project_knowledge_files k
             join user_projects p on p.id = k.project_id
            where k.project_id = $1 and p.user_id = $2\`,
          [projectId, userId],
        );
      }
    `,
  });
  try {
    assert.deepEqual(findUnscopedProjectReads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('accepts a project read that follows the authorising project read', () => {
  const root = makeRepo({
    'apps/web/lib/services/authorised.ts': `
      export async function load(db, projectId, userId) {
        const [project] = await db.query(
          \`select id from user_projects where id = $1 and user_id = $2 limit 1\`,
          [projectId, userId],
        );
        if (!project) return null;
        return db.query(
          \`select id from project_knowledge_files where project_id = $1 and deleted_at is null\`,
          [projectId],
        );
      }
    `,
  });
  try {
    assert.deepEqual(findUnscopedProjectReads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an unauthorised read before the authorising one is still a finding', () => {
  const root = makeRepo({
    'apps/web/lib/services/ordered.ts': `
      export async function load(db, projectId, userId) {
        const early = await db.query(
          \`select id from project_knowledge_files where project_id = $1\`,
          [projectId],
        );
        const [project] = await db.query(
          \`select id from user_projects where id = $1 and user_id = $2 limit 1\`,
          [projectId, userId],
        );
        return project ? early : null;
      }
    `,
  });
  try {
    const findings = findUnscopedProjectReads(root);
    assert.equal(findings.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ignores a statement that reads the table without narrowing by project', () => {
  const root = makeRepo({
    'apps/web/lib/services/sweep.ts': `
      export async function stale(db) {
        return db.query(
          \`select id from project_knowledge_files where deleted_at < now() - interval '30 days'\`,
        );
      }
    `,
  });
  try {
    assert.deepEqual(findUnscopedProjectReads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('ignores tests and fixtures', () => {
  const root = makeRepo({
    'apps/web/lib/services/__tests__/leaky.test.ts': `
      const sql = \`select id from project_knowledge_files where project_id = $1\`;
    `,
  });
  try {
    assert.deepEqual(findUnscopedProjectReads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('extractStatements keeps only SQL, in source order', () => {
  const statements = extractStatements(
    'const a = `select 1 from user_projects where id = $1`;\n' +
      'const b = `not sql at all`;\n' +
      'const c = `select 2 from project_knowledge_files where project_id = $1`;',
  );
  assert.equal(statements.length, 2);
  assert.match(statements[0].sql, /user_projects/);
  assert.match(statements[1].sql, /project_knowledge_files/);
});

test('fails when a project prompt is rendered without the scoped loader', () => {
  const root = makeRepo({
    'apps/web/lib/services/voice.ts': `
      import { renderProjectContext } from './project-context-service';
      export function brief(context) {
        return renderProjectContext(context).prompt;
      }
    `,
  });
  try {
    const findings = findUnloadedProjectRenders(root);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].file, 'apps/web/lib/services/voice.ts');
    assert.deepEqual(findings[0].renderers, ['renderProjectContext']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('accepts a module that loads the project before rendering it', () => {
  const root = makeRepo({
    'apps/web/lib/services/voice.ts': `
      import { loadProjectContext, renderProjectContext } from './project-context-service';
      export async function brief(db, projectId, userId) {
        const context = await loadProjectContext(db, { projectId, userId });
        return context ? renderProjectContext(context).prompt : null;
      }
    `,
  });
  try {
    assert.deepEqual(findUnloadedProjectRenders(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fails when a caller never tests the loaded project for null', () => {
  const root = makeRepo({
    'apps/web/lib/services/runner.ts': `
      import { loadProjectContext, formatProjectSystemPrompt } from './project-context-service';
      export async function run(db, projectId, userId) {
        const projectContext = await loadProjectContext(db, { projectId, userId });
        return formatProjectSystemPrompt(projectContext);
      }
    `,
  });
  try {
    const findings = findUncheckedProjectContextLoads(root);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].file, 'apps/web/lib/services/runner.ts');
    assert.equal(findings[0].binding, 'projectContext');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('accepts a caller that refuses on null', () => {
  const root = makeRepo({
    'apps/web/lib/services/runner.ts': `
      import { loadProjectContext, formatProjectSystemPrompt } from './project-context-service';
      export async function run(db, projectId, userId) {
        const projectContext = await loadProjectContext(db, { projectId, userId });
        if (!projectContext) throw new Error('gone');
        return formatProjectSystemPrompt(projectContext);
      }
    `,
  });
  try {
    assert.deepEqual(findUncheckedProjectContextLoads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a null test far below the call does not count as guarding it', () => {
  const filler = Array.from(
    { length: 30 },
    (_, index) => `        const line${index} = ${index};`,
  ).join('\n');
  const root = makeRepo({
    'apps/web/lib/services/runner.ts': `
      import { loadProjectContext, formatProjectSystemPrompt } from './project-context-service';
      export async function run(db, projectId, userId) {
        const projectContext = await loadProjectContext(db, { projectId, userId });
${filler}
        if (!projectContext) throw new Error('gone');
        return formatProjectSystemPrompt(projectContext);
      }
    `,
  });
  try {
    assert.equal(findUncheckedProjectContextLoads(root).length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('fails when the loaded project is not bound at all', () => {
  const root = makeRepo({
    'apps/web/lib/services/runner.ts': `
      import { loadProjectContext, renderProjectContext } from './project-context-service';
      export async function run(db, projectId, userId) {
        return renderProjectContext(await loadProjectContext(db, { projectId, userId })).prompt;
      }
    `,
  });
  try {
    const findings = findUncheckedProjectContextLoads(root);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].binding, null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the repository is clean apart from the recorded baseline', () => {
  assert.deepEqual(run(), []);
  assert.deepEqual(renderers(), []);
  assert.deepEqual(uncheckedLoads(), []);
});

function spliceRepo(fragment) {
  return makeRepo({
    'apps/web/lib/server/project-read-access.ts': `
      export const READABLE_PROJECT_SCOPE_SQL = \`${fragment}\`;
    `,
    'apps/web/lib/services/files.ts': `
      import { READABLE_PROJECT_SCOPE_SQL } from '@/lib/server/project-read-access';
      export async function readFiles(db, projectId, userId) {
        return db.query(
          \`select f.id
             from project_knowledge_files f
             join user_projects p on p.id = f.project_id
            where \${READABLE_PROJECT_SCOPE_SQL} and f.deleted_at is null\`,
          [projectId, userId],
        );
      }
    `,
  });
}

test('a statement that splices in an imported owner-binding fragment is judged with it', () => {
  const root = spliceRepo('p.id = $1 and p.user_id = $2');
  try {
    assert.deepEqual(findUnscopedProjectReads(root), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a spliced fragment that binds no account does not scope the statement', () => {
  const root = spliceRepo('p.id = $1 and p.deleted_at is null');
  try {
    const findings = findUnscopedProjectReads(root);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].file, 'apps/web/lib/services/files.ts');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// AUDIT-DB-SCOPE-TOKEN-AS-PREDICATE-01 (project reads): the account has to be a
// condition of the read, and authorisation holds only inside the function that
// performed it.
test('an owner comparison in the select list does not bind the account', () => {
  const root = makeRepo({
    'apps/web/lib/services/projected.ts': `
      export async function readFiles(db, projectId, userId) {
        return db.query(
          \`select id, user_id = $2 as mine
             from project_knowledge_files
            where project_id = $1\`,
          [projectId, userId],
        );
      }
    `,
  });
  try {
    const findings = findUnscopedProjectReads(root);
    assert.equal(findings.length, 1, JSON.stringify(findings));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an authorising read in another function does not authorise a later read', () => {
  const root = makeRepo({
    'apps/web/lib/services/split.ts': `
      export async function authorise(db, projectId, userId) {
        return db.query(
          \`select id from user_projects where id = $1 and user_id = $2 limit 1\`,
          [projectId, userId],
        );
      }
      export async function readAny(db, otherProjectId) {
        return db.query(
          \`select id from project_knowledge_files where project_id = $1\`,
          [otherProjectId],
        );
      }
    `,
  });
  try {
    const findings = findUnscopedProjectReads(root);
    assert.equal(findings.length, 1, JSON.stringify(findings));
    assert.equal(findings[0].file, 'apps/web/lib/services/split.ts');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an owner predicate hidden in a SQL comment does not bind the account', () => {
  const root = makeRepo({
    'apps/web/lib/services/commented.ts': `
      export async function readFiles(db, projectId) {
        return db.query(
          \`select id from project_knowledge_files where project_id = $1 /* and user_id = $2 */\`,
          [projectId],
        );
      }
    `,
  });
  try {
    assert.equal(findUnscopedProjectReads(root).length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
