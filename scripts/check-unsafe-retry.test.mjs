import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'check-unsafe-retry.mjs');
const CLAIM_PATH = 'apps/web/lib/services/cloud-agent-execution-service.ts';

const CLAIM_SOURCE = `
const MAX_OPERATION_REPLAY_ATTEMPTS = 3;
export const OPERATION_REPLAY_LIMIT_CODE = 'operation_replay_limit';
export async function claimCloudAgentExecutionOperation(db, input) {
  if (input.attempt >= MAX_OPERATION_REPLAY_ATTEMPTS) {
    return { code: OPERATION_REPLAY_LIMIT_CODE };
  }
  if (input.retrySafety === 'unsafe') {
    return db.query(
      \`update public.cloud_agent_execution_operations set status = 'outcome_unknown'
        where id = $1 and user_id = $2 and status = 'running' returning *\`,
    );
  }
  return null;
}
`;

function fixture(files) {
  const root = makeTempDir('unsafe-retry-');
  for (const [relative, source] of Object.entries({ [CLAIM_PATH]: CLAIM_SOURCE, ...files })) {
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

test('passes a caller that states its retry safety', () => {
  const result = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, {
    userId: input.userId,
    operationKind: 'tool',
    retrySafety: 'unsafe',
    execute: input.execute,
  });
}
`,
    }),
  );

  assert.equal(result.code, 0);
  assert.match(result.output, /1 Work operation executions/);
});

test('accepts the shorthand property a forwarding wrapper uses', () => {
  const result = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `
export function runTool(db, input, retrySafety) {
  return executeCloudAgentOperation(db, { userId: input.userId, retrySafety, execute: input.run });
}
`,
    }),
  );

  assert.equal(result.code, 0);
});

test('fails a caller that runs an external step without stating retry safety', () => {
  const result = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, { userId: input.userId, execute: input.execute });
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /without stating its retry safety/);
});

test('fails a module that re-arms an operation outside the claim path', () => {
  const result = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, { retrySafety: 'safe', execute: input.execute });
}
`,
      'apps/web/lib/workflows/retry.ts': `
export function rearm(db, id, userId) {
  return db.query(
    \`update public.cloud_agent_execution_operations set status = 'running' where id = $1 and user_id = $2\`,
    [id, userId],
  );
}
`,
    }),
  );

  assert.equal(result.code, 1);
  assert.match(result.output, /re-arms an operation outside the claim path/);
});

test('fails when the claim path drops its replay bound', () => {
  const root = fixture({
    'apps/web/lib/workflows/step.ts': `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, { retrySafety: 'safe', execute: input.execute });
}
`,
  });
  fs.writeFileSync(
    path.join(root, CLAIM_PATH),
    CLAIM_SOURCE.replace(/MAX_OPERATION_REPLAY_ATTEMPTS/g, 'NO_LIMIT'),
  );

  const result = run(root);
  assert.equal(result.code, 1);
  assert.match(result.output, /replay attempt bound/);
});

test('fails when the claim path stops parking an unknown outcome', () => {
  const root = fixture({
    'apps/web/lib/workflows/step.ts': `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, { retrySafety: 'safe', execute: input.execute });
}
`,
  });
  fs.writeFileSync(
    path.join(root, CLAIM_PATH),
    CLAIM_SOURCE.replace(/'outcome_unknown'/g, "'running'"),
  );

  const result = run(root);
  assert.equal(result.code, 1);
  assert.match(result.output, /outcome-unknown parking state/);
});

test('fails when the claim path is gone', () => {
  const root = makeTempDir('unsafe-retry-empty-');
  const result = run(root);
  assert.equal(result.code, 1);
  assert.match(result.output, /claim path moved/);
});

const SAFE_STEP = `
export function runTool(db, input) {
  return executeCloudAgentOperation(db, { retrySafety: 'safe', execute: input.execute });
}
`;

test('a retry safety written only in a comment is not stated (AUDIT-UNSAFE-RETRY-INERT-SOURCE-CREDIT-01)', () => {
  for (const call of [
    'executeCloudAgentOperation(db, { userId: input.userId, execute: input.execute /* retrySafety: "safe", */ })',
    "executeCloudAgentOperation(db, {\n    userId: input.userId,\n    // retrySafety: 'safe',\n    execute: input.execute,\n  })",
    "executeCloudAgentOperation(db, { userId: input.userId, execute: input.execute, note: 'retrySafety: safe' })",
  ]) {
    const result = run(
      fixture({
        'apps/web/lib/workflows/step.ts': `export function runTool(db, input) {\n  return ${call};\n}\n`,
      }),
    );
    assert.equal(result.code, 1, call);
    assert.match(result.output, /without stating its retry safety/, call);
  }
});

test('a commented-out executor call is not counted as an execution', () => {
  const result = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `${SAFE_STEP}
// executeCloudAgentOperation(db, { userId: 'u', execute: () => null });
/* claimCloudAgentExecutionOperation(db, { runId: 'r' }); */
`,
    }),
  );
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /\b1 Work operation executions/);

  const onlyComments = run(
    fixture({
      'apps/web/lib/workflows/step.ts': `// executeCloudAgentOperation(db, { retrySafety: 'safe' });\n`,
    }),
  );
  assert.equal(onlyComments.code, 1);
  assert.match(onlyComments.output, /found no Work operation executions/);
});

test('a claim file whose bound and parking live only in comments fails', () => {
  const root = fixture({ 'apps/web/lib/workflows/step.ts': SAFE_STEP });
  const commented = CLAIM_SOURCE.split('\n')
    .map((line) => (line.trim() ? `// ${line}` : line))
    .join('\n');
  fs.writeFileSync(path.join(root, CLAIM_PATH), commented);
  const result = run(root);
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /declares no claimCloudAgentExecutionOperation function/);
});

test('invariants outside the claim function body do not count for it', () => {
  const root = fixture({ 'apps/web/lib/workflows/step.ts': SAFE_STEP });
  fs.writeFileSync(
    path.join(root, CLAIM_PATH),
    `
const MAX_OPERATION_REPLAY_ATTEMPTS = 3;
export const OPERATION_REPLAY_LIMIT_CODE = 'operation_replay_limit';
const UNSAFE = 'unsafe';
const PARKED = 'outcome_unknown';
export async function claimCloudAgentExecutionOperation(db, input) {
  // if (input.attempt >= MAX_OPERATION_REPLAY_ATTEMPTS) return { code: OPERATION_REPLAY_LIMIT_CODE };
  /* if (input.retrySafety === 'unsafe') set status = 'outcome_unknown' */
  return db.query('select 1');
}
`,
  );
  const result = run(root);
  assert.equal(result.code, 1, result.output);
  for (const why of [
    'the replay attempt bound',
    'the replay limit refusal',
    'the unsafe retry-safety branch',
    'the outcome-unknown parking state',
  ]) {
    assert.match(result.output, new RegExp(`lost ${why}`), why);
  }
});
