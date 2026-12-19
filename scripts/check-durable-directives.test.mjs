import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { REPO_ROOT, checkDurableDirectives } from './check-durable-directives.mjs';

const roots = [];

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'durable-directives-'));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, 'apps/web/lib/workflows', name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

test.after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

const START = `import { start } from 'workflow/api';
import { turnWorkflow } from './turn-workflow';
export async function run() { return start(turnWorkflow, [1]); }
`;

test('fails when a started workflow lacks the directive', () => {
  const root = fixture({
    'start-turn.ts': START,
    'turn-workflow.ts': `export async function turnWorkflow(input: string): Promise<void> {\n  await step(input);\n}\n`,
  });
  const failures = checkDurableDirectives(root);
  assert.equal(failures.length, 2);
  assert.match(failures.join('\n'), /start\(turnWorkflow\) passes a function without/);
  assert.match(failures.join('\n'), /turnWorkflow is an exported workflow without/);
});

test('passes when the directive opens the function', () => {
  const root = fixture({
    'start-turn.ts': START,
    'turn-workflow.ts': `export async function turnWorkflow(input: string): Promise<void> {\n  // why\n  'use workflow';\n\n  await step(input);\n}\n`,
  });
  assert.deepEqual(checkDurableDirectives(root), []);
});

test('rejects a directive that is not the first statement', () => {
  const root = fixture({
    'turn-workflow.ts': `export async function turnWorkflow(): Promise<void> {\n  const a = 1;\n  'use workflow';\n}\n`,
  });
  assert.equal(checkDurableDirectives(root).length, 1);
});

test('accepts block comments before the directive', () => {
  const root = fixture({
    'turn-workflow.ts': `export async function turnWorkflow(): Promise<void> {\n  /* a * b */ /** c **/\n  "use workflow";\n}\n`,
  });
  assert.deepEqual(checkDurableDirectives(root), []);
});

test('rejects a directive that is commented out', () => {
  const root = fixture({
    'line-workflow.ts': `export async function lineWorkflow(): Promise<void> {\n  // 'use workflow';\n  await step();\n}\n`,
    'block-workflow.ts': `export async function blockWorkflow(): Promise<void> {\n  /* 'use workflow'; */\n  await step();\n}\n`,
  });
  assert.equal(checkDurableDirectives(root).length, 2);
});

test('stays fast on a body that opens with many comment markers', () => {
  const root = fixture({
    'line-workflow.ts': `export async function lineWorkflow() {//${'//'.repeat(4000)}\n  await step();\n}\n`,
    'block-workflow.ts': `export async function blockWorkflow() {/*${'*//*'.repeat(4000)}\n  await step();\n}\n`,
  });
  const started = performance.now();
  assert.equal(checkDurableDirectives(root).length, 2);
  assert.ok(performance.now() - started < 2000);
});

test('reports a started function it cannot resolve', () => {
  const root = fixture({ 'start-turn.ts': START });
  assert.match(checkDurableDirectives(root).join('\n'), /cannot be resolved/);
});

test('the repository carries every directive', () => {
  assert.deepEqual(checkDurableDirectives(REPO_ROOT), []);
});
