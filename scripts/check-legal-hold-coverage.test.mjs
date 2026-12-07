import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import {
  BASELINE_PATH,
  CONTRACT_PATH,
  GATE_PATH,
  MIGRATIONS_DIR,
  REPO_ROOT,
  checkLegalHoldCoverage,
  destructiveReach,
  readHoldVocabulary,
  readHoldableResources,
} from './check-legal-hold-coverage.mjs';

const GUARD = path.join(REPO_ROOT, 'scripts', 'check-legal-hold-coverage.mjs');
const SUBJECT = 'apps/web/lib/services/subject-under-test.ts';

const sandboxes = [];
after(() => {
  for (const dir of sandboxes) rmSync(dir, { recursive: true, force: true });
});

/** The real inputs, so the guard reads a real schema and a real contract. */
function sandbox({ subject = null, baseline = null, contract = null, gate = null } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'legal-hold-coverage-'));
  sandboxes.push(dir);
  for (const relative of [CONTRACT_PATH, GATE_PATH, BASELINE_PATH]) {
    mkdirSync(path.join(dir, path.dirname(relative)), { recursive: true });
    cpSync(path.join(REPO_ROOT, relative), path.join(dir, relative));
  }
  cpSync(path.join(REPO_ROOT, MIGRATIONS_DIR), path.join(dir, MIGRATIONS_DIR), {
    recursive: true,
  });

  const files = [];
  if (subject !== null) {
    mkdirSync(path.join(dir, path.dirname(SUBJECT)), { recursive: true });
    writeFileSync(path.join(dir, SUBJECT), subject, 'utf8');
    files.push(SUBJECT);
  }
  if (baseline !== null) {
    writeFileSync(path.join(dir, BASELINE_PATH), JSON.stringify(baseline), 'utf8');
  }
  if (contract !== null) {
    const source = readFileSync(path.join(REPO_ROOT, CONTRACT_PATH), 'utf8');
    writeFileSync(path.join(dir, CONTRACT_PATH), contract(source), 'utf8');
  }
  if (gate !== null) {
    const source = readFileSync(path.join(REPO_ROOT, GATE_PATH), 'utf8');
    writeFileSync(path.join(dir, GATE_PATH), gate(source), 'utf8');
  }
  return { dir, files };
}

function run(options = {}) {
  const { dir, files } = sandbox(options);
  return checkLegalHoldCoverage(dir, { files });
}

const EMPTY_BASELINE = { unguarded: [] };

test('the real guard passes on the repository as it stands', () => {
  const result = spawnSync(process.execPath, [GUARD], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, `expected a clean repo, got:\n${result.stderr}${result.stdout}`);
});

test('the contract and the database agree on which stores a hold can name', () => {
  const declared = new Set(readHoldableResources(REPO_ROOT).map((entry) => entry.resourceType));
  const vocabulary = readHoldVocabulary(REPO_ROOT);
  assert.ok(vocabulary.size > 0, 'no migration constrains legal_holds.resource_types');
  assert.deepEqual([...vocabulary].sort(), [...declared].sort());
});

test('a new delete on a holdable store with no hold check fails', () => {
  const { errors, unguarded } = run({
    subject: "await db.query('delete from public.web_conversations where id = $1', [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.deepEqual(errors, []);
  assert.equal(unguarded.length, 1);
  assert.equal(unguarded[0].file, SUBJECT);
  assert.equal(unguarded[0].table, 'web_conversations');
  assert.ok(unguarded[0].held.includes('web_conversations'));
});

test('the same delete passes once the predicate is inside the statement', () => {
  const { errors, unguarded } = run({
    subject:
      "const exclusion = legalHoldExclusion('conversation', { alias: 't', nextParamIndex: 2 });\n" +
      'await db.query(`delete from public.web_conversations t where t.id = $1 and ${exclusion.sql}`, [id]);',
    baseline: EMPTY_BASELINE,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(unguarded, []);
});

test('importing the gate and deriving a list of held people first does not count', () => {
  const { unguarded } = run({
    subject:
      "const held = heldUserIdsFor(await listLegalHolds(db, org), 'conversation');\n" +
      'await db.query(`delete from public.web_conversations where not (user_id = any($1::text[]))`, [held]);',
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1, 'a read-then-delete must still be reported');
  assert.equal(unguarded[0].table, 'web_conversations');
});

test('a predicate elsewhere in the file cannot vouch for an ungated statement', () => {
  const { unguarded } = run({
    subject:
      "const exclusion = legalHoldExclusion('message', { alias: 'm', nextParamIndex: 1 });\n" +
      'await db.query(`select 1 where ${exclusion.sql}`, exclusion.params);\n' +
      'await db.query(`delete from public.web_conversations where id = $1`, [id]);',
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1);
  assert.equal(unguarded[0].table, 'web_conversations');
});

// AUDIT-LEGAL-HOLD-INERT-GATE-CREDIT-01: a refusal is an awaited check whose
// refusal leaves before the delete; an in-statement predicate is one the hold
// gate rendered.
const BARE_DELETE = "  await db.query('delete from public.web_conversations where id = $1', [id]);";

function eraser(lines) {
  return ['export async function erase(db, userId, id) {', ...lines, BARE_DELETE, '}'].join('\n');
}

test('an unused refusal string, an unreachable refusal or an ignored one credits nothing', () => {
  const variants = {
    unusedString: eraser(["  const note = 'isSubjectUnderLegalHold';"]),
    unreachable: eraser([
      '  if (false) {',
      '    const hold = await isSubjectUnderLegalHold(userId);',
      '    if (hold.held) return;',
      '  }',
    ]),
    ignored: eraser(['  const hold = await isSubjectUnderLegalHold(userId);']),
    comment: eraser([
      '  // const hold = await isSubjectUnderLegalHold(userId); if (hold.held) return;',
    ]),
  };
  for (const [name, subject] of Object.entries(variants)) {
    const { unguarded } = run({ subject, baseline: EMPTY_BASELINE });
    assert.equal(unguarded.length, 1, name);
  }
});

test('a refusal that leaves before the delete gates it, here or in the caller of a helper', () => {
  const direct = eraser([
    '  const hold = await isSubjectUnderLegalHold(userId);',
    '  if (hold.held) return { held: true };',
  ]);
  assert.deepEqual(run({ subject: direct, baseline: EMPTY_BASELINE }).unguarded, []);
  const helper = [
    'async function dropRow(db, id) {',
    "  await db.query('delete from public.web_conversations where id = $1', [id]);",
    '}',
    'export async function erase(db, userId, id) {',
    '  const hold = await isSubjectUnderLegalHold(userId);',
    '  if (hold.held) return { held: true };',
    '  await dropRow(db, id);',
    '}',
  ].join('\n');
  assert.deepEqual(run({ subject: helper, baseline: EMPTY_BASELINE }).unguarded, []);
});

test('an interpolation named like an exclusion is not the hold predicate', () => {
  const { unguarded } = run({
    subject:
      "const fakeExclusion = { sql: 'true', params: [] };\n" +
      'await db.query(`delete from public.web_conversations t where t.id = $1 and ${fakeExclusion.sql}`, [id]);',
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1);
});

test('the positive hold predicate inside a delete keeps held rows and is not the exclusion', () => {
  for (const span of [
    "${isHeld('web_artifacts')}",
    "${legalHoldPredicate('file', { alias: 't', nextParamIndex: 2 }).sql}",
  ]) {
    const subject = [
      'function isHeld(alias) {',
      '  return legalHoldPredicate(null, { alias, nextParamIndex: 3 }).sql;',
      '}',
      `await db.query(\`delete from public.web_artifacts t where t.id = $1 and ${span}\`, [id]);`,
    ].join('\n');
    const { unguarded } = run({ subject, baseline: EMPTY_BASELINE });
    assert.equal(unguarded.length, 1, span);
  }
});

test('a predicate built through a local renderer is still the hold predicate', () => {
  const { unguarded } = run({
    subject: [
      'function heldPredicate(alias, negated) {',
      '  const render = negated ? legalHoldExclusion : legalHoldPredicate;',
      '  return render(null, { alias, nextParamIndex: 3 }).sql;',
      '}',
      'function notHeld(alias) {',
      '  return heldPredicate(alias, true);',
      '}',
      "await db.query(`delete from public.web_artifacts where id = $1 and ${notHeld('web_artifacts')}`, [id]);",
    ].join('\n'),
    baseline: EMPTY_BASELINE,
  });
  assert.deepEqual(unguarded, []);
});

test('one gated statement does not vouch for another delete on the same table', () => {
  const { unguarded } = run({
    subject: [
      "const exclusion = legalHoldExclusion('conversation', { alias: 't', nextParamIndex: 2 });",
      "await db.query('delete from public.web_conversations where id = $1', [id]);",
      'await db.query(`delete from public.web_conversations t where t.id = $1 and ${exclusion.sql}`, [id]);',
    ].join('\n'),
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1);
});

test('a delete on a table that cascades into a holdable store fails', () => {
  const { unguarded } = run({
    subject: "await db.query('delete from public.organizations where id = $1', [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1);
  assert.equal(unguarded[0].table, 'organizations');
  assert.ok(
    unguarded[0].held.length > 0,
    'deleting a workspace must be reported as reaching a holdable store by cascade',
  );
});

test('a delete whose table is computed from a registry of holdable tables fails', () => {
  const { unguarded } = run({
    subject: `const tables = ['web_artifacts', 'user_projects'];
      await db.query(\`delete from public.\${table} where id = $1\`, [id]);`,
    baseline: EMPTY_BASELINE,
  });
  assert.equal(unguarded.length, 1);
  assert.equal(unguarded[0].table, '<computed>');
});

test('a delete on a store no hold can name is not the guard’s business', () => {
  const { errors, unguarded } = run({
    subject: "await db.query('delete from public.usage_events where id = $1', [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(unguarded, []);
});

test('a recorded gap silences the failure and only while it is real', () => {
  const entry = {
    file: SUBJECT,
    table: 'web_conversations',
    why: 'a reason',
    fix: 'a fix',
  };
  const present = run({
    subject: "await db.query('delete from public.web_conversations where id = $1', [id]);",
    baseline: { unguarded: [entry] },
  });
  assert.deepEqual(present.errors, []);
  assert.deepEqual(present.unguarded, []);
  assert.deepEqual(present.known, [entry]);

  const gone = run({ subject: 'export const nothing = 1;', baseline: { unguarded: [entry] } });
  assert.equal(gone.errors.length, 1);
  assert.match(gone.errors[0], /no longer destroys a held store/);
});

test('a recorded gap without a reason or a fix fails', () => {
  const { errors } = run({
    subject: "await db.query('delete from public.web_conversations where id = $1', [id]);",
    baseline: { unguarded: [{ file: SUBJECT, table: 'web_conversations', why: '', fix: '  ' }] },
  });
  assert.equal(errors.length, 2);
  assert.match(errors[0], /carries no reason/);
  assert.match(errors[1], /does not say what would close it/);
});

test('a store the database lets a hold name and the contract does not declare fails', () => {
  const { errors } = run({
    baseline: EMPTY_BASELINE,
    contract: (source) => source.replace(/\n\s*\{\s*resourceType: 'work_run',[\s\S]*?\n\s*\},/, ''),
  });
  assert.ok(
    errors.some((error) => /a hold may name "work_run"/.test(error)),
    `expected the undeclared store to be reported, got ${JSON.stringify(errors)}`,
  );
});

test('a predicate that stops reading a hold scope fails', () => {
  const { errors } = run({
    baseline: EMPTY_BASELINE,
    gate: (source) => source.replace(/or \(h\.scope = 'custodian'[^\n]*\n/, ''),
  });
  assert.ok(
    errors.some((error) => /never names the "custodian" scope/.test(error)),
    `expected the dropped scope to be reported, got ${JSON.stringify(errors)}`,
  );
});

test('a predicate that stops reading the custodian table fails', () => {
  const { errors } = run({
    baseline: EMPTY_BASELINE,
    gate: (source) => source.replace(/legal_hold_custodians/g, 'legal_holds'),
  });
  assert.ok(
    errors.some((error) => /never reads legal_hold_custodians/.test(error)),
    `expected the dropped table to be reported, got ${JSON.stringify(errors)}`,
  );
});

test('a predicate that stops restricting itself to active holds fails', () => {
  const { errors } = run({
    baseline: EMPTY_BASELINE,
    gate: (source) => source.replace(/h\.released_at is null/g, 'true'),
  });
  assert.ok(
    errors.some((error) => /does not restrict itself to active holds/.test(error)),
    `expected the dropped release check to be reported, got ${JSON.stringify(errors)}`,
  );
});

test('an empty contract fails rather than passing everything by default', () => {
  const { errors } = run({
    baseline: EMPTY_BASELINE,
    contract: (source) =>
      source.replace(
        /HOLDABLE_RESOURCES: readonly HoldableResource\[\] = \[[\s\S]*?\n\];/,
        'HOLDABLE_RESOURCES: readonly HoldableResource[] = [\n];',
      ),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /enumerates nothing/);
});

test('the reach of a delete is computed from the schema, not from a list', () => {
  const resources = readHoldableResources(REPO_ROOT);
  const reach = destructiveReach({
    holdableTables: resources.map((entry) => entry.table),
    foreignKeys: [
      { child: 'web_conversations', parent: 'workspaces', action: 'cascade' },
      { child: 'workspaces', parent: 'tenants', action: 'restrict' },
    ],
  });
  assert.deepEqual([...(reach.get('workspaces') ?? [])], ['web_conversations']);
  assert.equal(reach.get('tenants'), undefined, 'a restricting key does not propagate a delete');
});

// AUDIT-LEGAL-HOLD-INERT-GATE-CREDIT-01: a delete is a delete however its text is joined,
// and a refusal nobody awaits refuses nothing.
test('a delete whose table is joined by string concatenation is seen', () => {
  const constant = run({
    subject: "await db.query('delete from ' + 'web_conversations' + ' where id = $1', [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.equal(constant.unguarded.length, 1);
  assert.equal(constant.unguarded[0].table, 'web_conversations');

  const named = run({
    subject:
      "const TABLE = 'web_conversations';\nawait db.query('delete from public.' + TABLE + ' where id = $1', [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.equal(named.unguarded.length, 1);
  assert.equal(named.unguarded[0].table, 'web_conversations');

  const computed = run({
    subject: `const tables = ['web_artifacts', 'user_projects'];
      await db.query('delete from public.' + table + ' where id = $1', [id]);`,
    baseline: EMPTY_BASELINE,
  });
  assert.equal(computed.unguarded.length, 1);
  assert.equal(computed.unguarded[0].table, '<computed>');
});

test('a concatenated delete passes once the hold predicate is joined into it', () => {
  const { unguarded } = run({
    subject:
      "const exclusion = legalHoldExclusion('conversation', { alias: 't', nextParamIndex: 2 });\n" +
      "await db.query('delete from public.web_conversations t where t.id = $1 and ' + exclusion.sql, [id]);",
    baseline: EMPTY_BASELINE,
  });
  assert.deepEqual(unguarded, []);
});

test('a refusal that is called and never awaited gates nothing', () => {
  const unawaited = eraser([
    '  const hold = isSubjectUnderLegalHold(userId);',
    '  if (hold.held) return { held: true };',
  ]);
  assert.equal(run({ subject: unawaited, baseline: EMPTY_BASELINE }).unguarded.length, 1);
  const chained = eraser([
    '  const hold = isSubjectUnderLegalHold(userId).then((value) => value);',
    '  if (hold.held) return { held: true };',
  ]);
  assert.equal(run({ subject: chained, baseline: EMPTY_BASELINE }).unguarded.length, 1);
});

test('a wrapper that returns the refusal, called without await, gates nothing', () => {
  const wrapped = [
    'function check(userId) {',
    '  return isSubjectUnderLegalHold(userId);',
    '}',
    'export async function erase(db, userId, id) {',
    '  const hold = check(userId);',
    '  if (hold.held) return { held: true };',
    BARE_DELETE,
    '}',
  ].join('\n');
  assert.equal(run({ subject: wrapped, baseline: EMPTY_BASELINE }).unguarded.length, 1);
  const awaitedWrapper = wrapped.replace(
    'const hold = check(userId);',
    'const hold = await check(userId);',
  );
  assert.deepEqual(run({ subject: awaitedWrapper, baseline: EMPTY_BASELINE }).unguarded, []);
});

// AUDIT-LEGAL-HOLD-INERT-GATE-CREDIT-01: text that only mentions the exclusion is not the predicate.
test('an exclusion that is dropped, commented out or cut short is not joined into the delete', () => {
  const EXCLUSION =
    "const exclusion = legalHoldExclusion('conversation', { alias: 't', nextParamIndex: 2 });\n";
  const DELETE = "await db.query('delete from public.web_conversations t where t.id = $1 and '";
  for (const operand of [
    "(false ? exclusion.sql : '')",
    'exclusion.sql.slice(0, 0)',
    'exclusion.sql.length',
    "(flag ? exclusion.sql : 'true')",
  ]) {
    const { unguarded } = run({
      subject: `${EXCLUSION}${DELETE} + ${operand}, [id]);`,
      baseline: EMPTY_BASELINE,
    });
    assert.equal(unguarded.length, 1, operand);
  }
  const commented = run({
    subject: `${EXCLUSION}await db.query('delete from public.web_conversations t where t.id = $1 -- ' + exclusion.sql, [id]);`,
    baseline: EMPTY_BASELINE,
  });
  assert.equal(commented.unguarded.length, 1);
  const templated = run({
    subject: `${EXCLUSION}await db.query(\`delete from public.web_conversations t where t.id = $1 -- \${exclusion.sql}\`, [id]);`,
    baseline: EMPTY_BASELINE,
  });
  assert.equal(templated.unguarded.length, 1);
});

test('an async wrapper that returns the awaited verdict, called without await, gates nothing', () => {
  const wrapped = [
    'async function check(userId) {',
    '  const held = await isSubjectUnderLegalHold(userId);',
    '  return held;',
    '}',
    'export async function erase(db, userId, id) {',
    '  const hold = check(userId);',
    '  if (hold.held) return { held: true };',
    BARE_DELETE,
    '}',
  ].join('\n');
  assert.equal(run({ subject: wrapped, baseline: EMPTY_BASELINE }).unguarded.length, 1);
  const awaitedWrapper = wrapped.replace(
    'const hold = check(userId);',
    'const hold = await check(userId);',
  );
  assert.deepEqual(run({ subject: awaitedWrapper, baseline: EMPTY_BASELINE }).unguarded, []);
});
