import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-worktask-scope.mjs',
);

function fixture(files) {
  const root = makeTempDir('worktask-scope-');
  for (const [relative, source] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
  return root;
}

function run(root) {
  try {
    return {
      code: 0,
      output: execFileSync('node', [script, '--root', root], { encoding: 'utf8' }),
    };
  } catch (error) {
    return { code: error.status ?? 1, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

const SCOPED = `
export async function readRun(db, runId, userId) {
  return db.query(
    \`select * from public.cloud_agent_runs where id = $1 and user_id = $2 limit 1\`,
    [runId, userId],
  );
}
`;

test('passes a Work read that names the owner', () => {
  const result = run(fixture({ 'apps/web/lib/services/run.ts': SCOPED }));
  assert.equal(result.code, 0);
  assert.match(result.output, /1 Work task statements/);
});

test('fails a Work read scoped only by run id', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/app/api/runs/route.ts': `
export async function GET(request) {
  return db.query(\`select * from public.cloud_agent_runs where id = $1\`, [request.runId]);
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /app\/api\/runs\/route\.ts/);
  assert.match(result.output, /cloud_agent_runs/);
});

test('a stray backtick in a comment hides no statement', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/read.ts': [
        '// the ` mark',
        'export function read(db, id) {',
        '  return db.query(`select * from public.cloud_agent_runs where id = $1`, [id]);',
        '}',
      ].join('\n'),
    }),
  );
  assert.equal(result.code, 1);
});

test('fails an insert that never records whose run it is', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/events.ts': `
export function record(db, runId, payload) {
  return db.execute(
    \`insert into public.cloud_agent_events (run_id, payload) values ($1, $2)\`,
    [runId, payload],
  );
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /cloud_agent_events/);
});

test('does not accept a scope column that only appears in the returning list', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/sweep.ts': `
export function sweep(db) {
  return db.query(
    \`update public.cloud_agent_runs set state = 'failed' where state = 'running' returning id, user_id\`,
  );
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /sweep\.ts/);
});

test('ignores test files, which model the boundary rather than cross it', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/run.test.ts': `
it('refuses a foreign run', () => {
  db.query(\`select * from public.cloud_agent_runs where id = $1\`, ['other']);
});
`,
    }),
  );

  assert.equal(result.code, 0);
});

test('accepts a CTE insert whose column list names the owner', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/start.ts': `
export function start(db, input) {
  return db.query(
    \`with inserted as (
       insert into public.cloud_agent_runs (user_id, request_id, state)
       values ($1, $2, 'running')
       on conflict (user_id, request_id) do nothing
       returning *
     )
     select * from inserted\`,
    [input.userId, input.requestId],
  );
}
`,
    }),
  );

  assert.equal(result.code, 0);
});

test('lets the named sweep run unscoped only while it stays bounded', () => {
  const bounded = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/cloud-agent-run-reaper.ts': `
export function reap(db) {
  return db.query(
    \`update public.cloud_agent_runs set state = 'failed'
       where id in (select id from public.cloud_agent_runs
                     where updated_at < now() - make_interval(secs => $1) limit $2)\`,
  );
}
`,
    }),
  );
  assert.equal(bounded.code, 0);

  const unbounded = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/cloud-agent-run-reaper.ts': `
export function reap(db) {
  return db.query(\`update public.cloud_agent_runs set state = 'failed' where state = 'running'\`);
}
`,
    }),
  );
  assert.equal(unbounded.code, 1);
  assert.match(unbounded.output, /unbounded sweep/);
});

test('does not extend the sweep exemption to any other module', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/services/other-reaper.ts': `
export function reap(db) {
  return db.query(
    \`update public.cloud_agent_runs set state = 'failed'
       where updated_at < now() - make_interval(secs => $1) limit $2\`,
  );
}
`,
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /other-reaper\.ts/);
});

const AGENT_STOP_READ = `
export function runsOf(db, agentId, states) {
  return db.query(
    \`select id, user_id from public.cloud_agent_runs
       where agent_id = $1 and state = any($2::text[])
       order by created_at asc limit 500\`,
    [agentId, states],
  );
}
`;

test('lets the agent stop read every member run of one agent while it names the agent and caps rows', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/agents/agent-stop.ts': AGENT_STOP_READ,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

test('fails an agent stop read that drops the agent or the row cap', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/agents/agent-stop.ts': AGENT_STOP_READ.replace(' limit 500', ''),
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /agent stop must name the agent and cap the rows/);
});

test('does not extend the agent stop exemption to any other module', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': SCOPED,
      'apps/web/lib/agents/agent-pause.ts': AGENT_STOP_READ,
    }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /agent-pause\.ts/);
});

test('fails when no Work task statement is found at all', () => {
  const result = run(
    fixture({ 'apps/web/lib/services/noop.ts': 'export const noop = () => null;\n' }),
  );
  assert.equal(result.code, 1);
  assert.match(result.output, /table list is stale/);
});

// AUDIT-DB-SCOPE-TOKEN-AS-PREDICATE-01 (Work): the owner has to be a condition on
// each relation the statement touches, not a comment or another relation's column.
test('fails a Work read whose owner appears only in a SQL comment after where true', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/run.ts': `
export async function readRun(db, runId) {
  return db.query(\`select * from public.cloud_agent_runs where true -- and user_id = $2
    and id = $1\`, [runId]);
}
`,
    }),
  );
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /cloud_agent_runs/);
});

test('fails a CTE whose owner-bearing insert sits beside an unscoped delete', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/start.ts': `
export function start(db, input) {
  return db.query(
    \`with inserted as (
       insert into public.cloud_agent_runs (user_id, request_id, state)
       values ($1, $2, 'running')
       returning id
     ), purged as (
       delete from public.cloud_agent_events where run_id = $3
       returning id
     )
     select * from inserted\`,
    [input.userId, input.requestId, input.otherRunId],
  );
}
`,
    }),
  );
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /cloud_agent_events/);
});

test('accepts a delete scoped through a subquery that binds the owner', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/purge.ts': `
export function purge(db, runId, userId) {
  return db.query(
    \`delete from public.cloud_agent_events e
      where e.run_id = $1
        and exists (select 1 from public.cloud_agent_runs r where r.id = e.run_id and r.user_id = $2)\`,
    [runId, userId],
  );
}
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

test('accepts a correlated read inside a statement the outer query scopes', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/events.ts': `
export function events(db, userId) {
  return db.query(
    \`select e.* from public.cloud_agent_events e
      where e.user_id = $1
        and exists (select 1 from public.cloud_agent_runs r where r.id = e.run_id and r.state = 'running')\`,
    [userId],
  );
}
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});

for (const [label, sql] of [
  [
    'an owner-bearing insert CTE beside a top-level delete',
    `with inserted as (
       insert into public.cloud_agent_runs (user_id, request_id) values ($1, $2) returning id
     )
     delete from public.cloud_agent_events where run_id = $3`,
  ],
  [
    'an owner-scoped CTE the delete never reads',
    `with mine as (select id from public.cloud_agent_runs where user_id = $1)
     delete from public.cloud_agent_events where run_id = $2`,
  ],
]) {
  test(`fails ${label}`, () => {
    const result = run(
      fixture({
        'apps/web/lib/services/purge.ts': `export const purge = (db) => db.query(\`${sql}\`, []);\n`,
      }),
    );
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /\[cloud_agent_events\]/);
  });
}

test('accepts a delete bounded by an owner-scoped CTE it reads', () => {
  const result = run(
    fixture({
      'apps/web/lib/services/purge.ts': `export const purge = (db) => db.query(\`with mine as (select id from public.cloud_agent_runs where user_id = $1)
     delete from public.cloud_agent_events where run_id in (select id from mine)\`, []);\n`,
    }),
  );
  assert.equal(result.code, 0, result.output);
});
