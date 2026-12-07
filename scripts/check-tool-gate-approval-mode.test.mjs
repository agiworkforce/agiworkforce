import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  approvalModeArgument,
  approvalModeFailures,
  AUTO_MODE_BASELINE,
  callCount,
  FORWARDING_PARSERS,
  unsafeCalls,
} from './check-tool-gate-approval-mode.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function fixture(files) {
  const root = makeTempDir('approval-mode-');
  for (const [relative, contents] of Object.entries(files)) {
    const target = path.join(root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
  }
  return root;
}

const DERIVED = `
const loopInputs = classifyToolLoopInputs(mcpTools, tools, policy);
const loop = runToolLoop(processed, {
  approvalMode: loopInputs.approvalMode,
  userId,
});
`;

const PINNED_AUTO = `
const loop = runToolLoop(processed, {
  approvalMode: 'auto',
  unattended: true,
});
`;

test('reads the approval mode argument out of a call', () => {
  assert.equal(approvalModeArgument(`{ approvalMode: 'auto', userId }`), "'auto'");
  assert.equal(
    approvalModeArgument(`{ approvalMode: loopInputs.approvalMode }`),
    'loopInputs.approvalMode',
  );
  assert.equal(approvalModeArgument(`{ userId }`), null);
});

test('a mode derived from the account policy passes, a pinned auto does not', () => {
  assert.deepEqual(unsafeCalls('a.ts', DERIVED), []);
  const problems = unsafeCalls('b.ts', PINNED_AUTO);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /pins approvalMode: 'auto'/u);
});

test('a manual pin passes, because it can only add an ask', () => {
  assert.deepEqual(unsafeCalls('c.ts', `runToolLoop(processed, { approvalMode: 'manual' });`), []);
});

test('a call that passes no approval mode at all fails', () => {
  const problems = unsafeCalls('d.ts', `runToolLoop(processed, { userId, unattended: true });`);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /passes no approvalMode/u);
});

test('the module that declares an entry point is not read as a caller', () => {
  assert.deepEqual(
    unsafeCalls('tool-loop.ts', `export async function* runToolLoop(processed, options) {}`),
    [],
  );
});

const FIXTURE_BASELINE = new Map([
  [
    'apps/web/lib/services/scheduled-agent-executor.ts',
    'a fixture entry standing in for a call site that pinned auto while it was being fixed',
  ],
]);

test('a new caller pinning auto fails even while another one is baselined', () => {
  const root = fixture({
    'apps/web/lib/services/scheduled-agent-executor.ts': PINNED_AUTO,
    'apps/web/lib/services/new-executor.ts': PINNED_AUTO,
  });
  const { failures } = approvalModeFailures(root, FIXTURE_BASELINE);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /new-executor\.ts/u);
});

test('a baseline entry that has been fixed must be removed', () => {
  const root = fixture({ 'apps/web/lib/services/scheduled-agent-executor.ts': DERIVED });
  const { failures } = approvalModeFailures(root, FIXTURE_BASELINE);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /remove it from the baseline/u);
});

test('the repository passes, and every baseline entry carries a reason', () => {
  const { failures, callCount } = approvalModeFailures(REPO);
  assert.deepEqual(failures, []);
  assert.ok(callCount > 0, 'the walk must find tool-loop entry points');
  for (const [where, reason] of AUTO_MODE_BASELINE) {
    assert.ok(typeof reason === 'string' && reason.length > 40, `${where} has no reason`);
    assert.ok(fs.existsSync(path.join(REPO, where)), `${where} does not exist`);
  }
});

// AUDIT-TOOL-APPROVAL-POLICY-BINDING-01: the mode is read from the actual
// option property and resolved through its binding, so a name or a comment
// cannot stand in for the account policy.
test('an auto constant named approvalMode is a pinned auto', () => {
  const problems = unsafeCalls(
    'e.ts',
    `const approvalMode = 'auto';\nrunToolLoop(processed, { approvalMode });`,
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /never consults the account policy/u);
});

test('a loopInputs comment in front of an auto literal does not derive the mode', () => {
  const problems = unsafeCalls(
    'f.ts',
    `runToolLoop(processed, { approvalMode: /* loopInputs */ 'auto' });`,
  );
  assert.equal(problems.length, 1);
});

test('a commented-out approvalMode property does not hide the real one', () => {
  const problems = unsafeCalls(
    'g.ts',
    `runToolLoop(processed, {\n  // approvalMode: loopInputs.approvalMode,\n  approvalMode: 'auto',\n});`,
  );
  assert.equal(problems.length, 1);
});

test('a property named approvalMode on an object that is not the policy is not the policy', () => {
  const problems = unsafeCalls(
    'h.ts',
    `const settings = { approvalMode: 'auto' };\nrunToolLoop(processed, { approvalMode: settings.approvalMode });`,
  );
  assert.equal(problems.length, 1);
});

test('a double-quoted manual pin is the same manual pin', () => {
  assert.deepEqual(unsafeCalls('i.ts', `runToolLoop(processed, { approvalMode: "manual" });`), []);
});

test('policy-derived shapes pass: a direct read, a destructured read and a forwarded input', () => {
  assert.deepEqual(
    unsafeCalls(
      'j.ts',
      `runToolLoop(p, { approvalMode: classifyToolLoopInputs(a, b, c).approvalMode });`,
    ),
    [],
  );
  assert.deepEqual(
    unsafeCalls(
      'k.ts',
      `const { approvalMode } = classifyToolLoopInputs(a, b, c);\nrunToolLoop(p, { approvalMode });`,
    ),
    [],
  );
  assert.deepEqual(
    unsafeCalls(
      'l.ts',
      `export async function step(input: { approvalMode: ApprovalMode }) {\n  return runToolLoop(p, { approvalMode: input.approvalMode });\n}`,
    ),
    [],
  );
});

test('a forwarded input is judged at the caller in the same module', () => {
  const source = `
async function runLoop(input: { approvalMode: ApprovalMode }) {
  return runToolLoop(p, { approvalMode: input.approvalMode });
}
export async function execute() {
  return runLoop({ approvalMode: 'auto' });
}`;
  const problems = unsafeCalls('m.ts', source);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /never consults the account policy/u);
});

// AUDIT-TOOL-APPROVAL-DECLARATION-TEXT-EXEMPTION-01: only the declaration node
// is skipped; declaration-looking text does not exempt the module's calls.
test('declaration text in a comment or a string does not exempt a real caller', () => {
  for (const exemption of [
    '// function runToolLoop(processed, options) {}',
    `const note = 'function runToolLoop(';`,
  ]) {
    const problems = unsafeCalls('n.ts', `${exemption}\n${PINNED_AUTO}`);
    assert.equal(problems.length, 1, exemption);
  }
});

test('a module that declares one entry point still has its calls to another checked', () => {
  const source = `
export async function runCloudAgentTurn(input) {
  return runToolLoop(processed, { approvalMode: 'auto' });
}`;
  assert.equal(unsafeCalls('o.ts', source).length, 1);
});

test('a call that builds the durable payload is judged like the loop itself', () => {
  const pinned = unsafeCalls(
    'r.ts',
    `startCloudAgentWorkflowExecution({ db, runId, approvalMode: 'auto' });`,
  );
  assert.equal(pinned.length, 1);
  assert.match(pinned[0].message, /startCloudAgentWorkflowExecution\(\) pins approvalMode/u);
  const forwarded = `
export async function startCloudAgentWorkflowExecution(input: Input) {
  return buildCloudAgentWorkflowInput(input);
}`;
  assert.deepEqual(unsafeCalls('s.ts', forwarded), []);
});

test('a call in a comment is not a call', () => {
  assert.equal(callCount(`// runToolLoop(processed, { approvalMode: 'auto' })`), 0);
  assert.equal(callCount(PINNED_AUTO), 1);
});

test('a mode read off the durable workflow payload is forwarded; any other call is not', () => {
  assert.deepEqual(
    unsafeCalls(
      'p.ts',
      `const input = parseCloudAgentWorkflowInput(raw);\nrunToolLoop(p, { approvalMode: input.approvalMode });`,
    ),
    [],
  );
  assert.equal(
    unsafeCalls(
      'q.ts',
      `const input = loadSettings(raw);\nrunToolLoop(p, { approvalMode: input.approvalMode });`,
    ).length,
    1,
  );
  for (const [name, reason] of FORWARDING_PARSERS) {
    assert.ok(reason.length > 40, `${name} has no reason`);
  }
});

// AUDIT-TOOL-APPROVAL-POLICY-BINDING-01: a default is a value the policy never decided.
test('a parameter default of auto is a pinned auto, however the parameter is declared', () => {
  for (const declaration of [
    `export function go(approvalMode = 'auto') { return runToolLoop(p, { approvalMode }); }`,
    `export function go(approvalMode: ApprovalMode = 'auto') { return runToolLoop(p, { approvalMode }); }`,
    `export const go = (approvalMode = 'auto') => runToolLoop(p, { approvalMode });`,
    `export function go({ approvalMode = 'auto' }: Opts) { return runToolLoop(p, { approvalMode }); }`,
    `export function go(input: Opts = { approvalMode: 'auto' }) { return runToolLoop(p, { approvalMode: input.approvalMode }); }`,
    `export function go(input: Opts) { const { approvalMode = 'auto' } = input; return runToolLoop(p, { approvalMode }); }`,
  ]) {
    const problems = unsafeCalls('d.ts', declaration);
    assert.equal(problems.length, 1, declaration);
    assert.match(problems[0].message, /never consults the account policy/u);
  }
});

test('a default does not hide behind a caller that supplies the mode', () => {
  const source = `
function go(approvalMode = 'auto') { return runToolLoop(p, { approvalMode }); }
export function run() {
  const inputs = classifyToolLoopInputs(a, b, c);
  return go(inputs.approvalMode);
}`;
  assert.equal(unsafeCalls('d.ts', source).length, 1);
});

test('a manual default is still safe, and so is a parameter with no default', () => {
  assert.deepEqual(
    unsafeCalls(
      'd.ts',
      `export function go(approvalMode = 'manual') { return runToolLoop(p, { approvalMode }); }`,
    ),
    [],
  );
  assert.deepEqual(
    unsafeCalls(
      'd.ts',
      `export function go(approvalMode: ApprovalMode) { return runToolLoop(p, { approvalMode }); }`,
    ),
    [],
  );
});
