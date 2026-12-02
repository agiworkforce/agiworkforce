import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const GATE = join(REPO_ROOT, 'scripts', 'check-audit-progress.mjs');

// A hook or an outer worktree can export these; the fixture must be its own repository.
const fixtureEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'].includes(name),
  ),
);

function runOn({
  register,
  blockers = [],
  ignoredBlockers = [],
  excludedBlockers = [],
  classification,
  args = [],
}) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-progress-'));
  try {
    const init = spawnSync('git', ['init', '--quiet'], { cwd: dir, env: fixtureEnv });
    assert.equal(init.status, 0, String(init.stderr));
    if (register !== undefined) {
      mkdirSync(join(dir, 'audit', 'registers'), { recursive: true });
      writeFileSync(join(dir, 'audit/registers/known-flaws.md'), register, 'utf8');
    }
    const local = [...ignoredBlockers, ...excludedBlockers];
    if (blockers.length > 0 || local.length > 0) {
      mkdirSync(join(dir, 'audit', 'blockers'), { recursive: true });
      for (const name of [...blockers, ...local]) {
        writeFileSync(join(dir, 'audit/blockers', name), '# blocker\n', 'utf8');
      }
      if (ignoredBlockers.length > 0) {
        writeFileSync(
          join(dir, '.gitignore'),
          ignoredBlockers.map((name) => `/audit/blockers/${name}\n`).join(''),
          'utf8',
        );
      }
      if (excludedBlockers.length > 0) {
        writeFileSync(
          join(dir, '.git', 'info', 'exclude'),
          excludedBlockers.map((name) => `/audit/blockers/${name}\n`).join(''),
          'utf8',
        );
      }
    }
    if (classification !== undefined) {
      mkdirSync(join(dir, 'audit', 'registers'), { recursive: true });
      writeFileSync(
        join(dir, 'audit/registers/release-classification.csv'),
        ['id,class,reason,approved_by,decided_on', ...classification, ''].join('\n'),
        'utf8',
      );
    }
    return spawnSync(process.execPath, [GATE, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: fixtureEnv,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const header = [
  '# Known flaws register',
  '',
  '## Web',
  '',
  '| id | severity | summary | where | first seen | owner | still open because |',
  '| --- | --- | --- | --- | --- | --- | --- |',
];

const register = (...rows) => [...header, ...rows, ''].join('\n');
const row = (id, severity, summary = 's') =>
  `| ${id} | ${severity} | ${summary} | w | 2026-10-23 | Web | r |`;

test('passes when the register has no open rows and no blocker file exists', () => {
  const result = runOn({ register: register() });
  assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
  assert.match(result.stdout, /all closed/);
  assert.equal(result.stderr.trim(), '');
});

test('fails on a High row and reports counts per severity and release class', () => {
  const result = runOn({
    register: register(row('WEB-A-01', 'High'), row('WEB-B-01', 'Low'), row('WEB-C-01', 'Medium')),
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /3 open rows/);
  assert.match(result.stderr, /0 Critical, 1 High, 1 Medium, 1 Low/);
  assert.match(result.stderr, /1 release-blocking, 1 important, 1 post-release/);
  assert.match(result.stderr, /WEB-A-01 \(High, severity\)/);
  assert.doesNotMatch(result.stderr, /WEB-B-01|WEB-C-01/);
});

test('ordinary Medium and Low rows do not block a release', () => {
  const result = runOn({ register: register(row('WEB-B-01', 'Low'), row('WEB-C-01', 'Medium')) });
  assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
  assert.match(result.stdout, /nothing release-blocking/);
});

test('a Low row that touches security, privacy, billing or data integrity blocks', () => {
  const leak = runOn({
    register: register(row('WEB-B-01', 'Low', 'The export leaks the API key')),
  });
  assert.equal(leak.status, 1);
  assert.match(leak.stderr, /WEB-B-01 \(Low, security, privacy/);
  const billing = runOn({
    register: [
      ...header.slice(0, 2),
      '## Billing',
      '',
      ...header.slice(4),
      row('BIL-A-01', 'Low'),
      '',
    ].join('\n'),
  });
  assert.equal(billing.status, 1, 'every row in the Billing section is protected');
});

test('only the founder can waive a High row, with the risk recorded', () => {
  const high = register(row('WEB-A-01', 'High'));
  const engineer = runOn({
    register: high,
    classification: ['WEB-A-01,post-release,out of scope,engineering,2026-11-28'],
  });
  assert.equal(engineer.status, 1);
  assert.match(engineer.stderr, /only the founder can waive it/);
  const founder = runOn({
    register: high,
    classification: ['WEB-A-01,post-release,accepted risk: cosmetic,founder,2026-11-28'],
  });
  assert.equal(founder.status, 0, `${founder.stderr}${founder.stdout}`);
});

test('a protected defect cannot be waived, only shown not to be protected', () => {
  const leak = register(row('WEB-B-01', 'Medium', "Leaks another user's chat title"));
  const waived = runOn({
    register: leak,
    classification: ['WEB-B-01,important,"launch sooner",founder,2026-11-28'],
  });
  assert.equal(waived.status, 1);
  assert.match(waived.stderr, /cannot be waived/);
  const reviewed = runOn({
    register: register(row('WEB-B-01', 'Medium', 'The word secret appears in a tooltip')),
    classification: ['WEB-B-01,important,not-protected: copy only,engineering,2026-11-28'],
  });
  assert.equal(reviewed.status, 0, `${reviewed.stderr}${reviewed.stdout}`);
});

test('a classification for a row that is no longer open fails until it is removed', () => {
  const result = runOn({
    register: register(),
    classification: ['WEB-GONE-01,important,fixed,engineering,2026-11-28'],
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /WEB-GONE-01 is classified but is not an open row/);
});

test('--demo fails only on demo-blocking rows', () => {
  const rows = register(row('WEB-A-01', 'High'), row('WEB-B-01', 'Low'));
  const clean = runOn({ register: rows, args: ['--demo'] });
  assert.equal(clean.status, 0, `${clean.stderr}${clean.stdout}`);
  const blocked = runOn({
    register: rows,
    args: ['--demo'],
    classification: ['WEB-B-01,demo-blocking,breaks the research demo,engineering,2026-11-28'],
  });
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /WEB-B-01/);
});

test('fails while a release blocker file remains, even with an empty register', () => {
  const result = runOn({ register: register(), blockers: ['14-cli.md'] });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 release blocker file/);
  assert.match(result.stderr, /audit\/blockers\/14-cli\.md/);
});

test('a local-only blocker file that git ignores still counts', () => {
  const result = runOn({
    register: register(),
    blockers: ['14-cli.md'],
    ignoredBlockers: ['90-local-gitignore.md'],
    excludedBlockers: ['91-local-exclude.md'],
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /3 release blocker files/);
  assert.match(result.stderr, /audit\/blockers\/90-local-gitignore\.md/);
  assert.match(result.stderr, /audit\/blockers\/91-local-exclude\.md/);

  const onlyExcluded = runOn({ register: register(), excludedBlockers: ['91-local-exclude.md'] });
  assert.equal(onlyExcluded.status, 1, 'a blocker kept out of git must still stop a release');
  assert.match(onlyExcluded.stderr, /1 release blocker file/);

  const json = runOn({
    register: register(),
    blockers: ['14-cli.md'],
    excludedBlockers: ['91-local-exclude.md'],
    args: ['--json'],
  });
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout).blockers, [
    'audit/blockers/14-cli.md',
    'audit/blockers/91-local-exclude.md',
  ]);
});

test('fails closed when the blockers folder cannot be read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'audit-progress-unreadable-'));
  try {
    mkdirSync(join(dir, 'audit', 'registers'), { recursive: true });
    writeFileSync(join(dir, 'audit/registers/known-flaws.md'), register(), 'utf8');
    // A file where the folder should be cannot be listed, whatever the user's permissions.
    writeFileSync(join(dir, 'audit/blockers'), '', 'utf8');
    const result = spawnSync(process.execPath, [GATE], {
      cwd: dir,
      encoding: 'utf8',
      env: fixtureEnv,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /cannot list audit\/blockers \(ENOTDIR\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fails closed when the register is missing', () => {
  const result = runOn({ register: undefined });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /cannot read/);
});

test('fails closed when the register carries no table header', () => {
  const result = runOn({ register: '# Known flaws\n\nProse only.\n' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no "\| id \| severity \|" table header/);
});

test('fails closed on a row whose severity it cannot read', () => {
  const result = runOn({ register: register(row('WEB-A-01', 'Severe')) });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /severity outside Critical, High, Medium, Low/);
});

test('fails on an unclosed code fence instead of reporting the hidden rows closed', () => {
  const result = runOn({
    register: [...header, '', '```text', 'never closed', row('WEB-A-01', 'High'), ''].join('\n'),
  });
  assert.equal(result.status, 1, 'an unclosed fence must not read as a clean register');
  assert.match(result.stderr, /unclosed ``` code fence opened at line 8/);
});

test('does not count a sample row inside a fence', () => {
  const result = runOn({
    register: [...header, '', '~~~text', row('WEB-SAMPLE-01', 'High'), '~~~', ''].join('\n'),
  });
  assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
});

test('fails when a flaw ID is listed twice (a duplicated register)', () => {
  const result = runOn({ register: register(row('WEB-A-01', 'Low'), row('WEB-A-01', 'Low')) });
  assert.equal(result.status, 1, 'a doubled register must not report a doubled count as fact');
  assert.match(result.stderr, /listed more than once/);
  assert.match(result.stderr, /WEB-A-01 \(lines 7, 8\)/);
});

test('returns a coherent verdict when run against the real register', () => {
  const result = spawnSync(process.execPath, [GATE], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.ok(result.status === 0 || result.status === 1, `unexpected exit ${result.status}`);
  if (result.status === 0) {
    assert.match(result.stdout, /passed/);
    assert.equal(result.stderr.trim(), '');
  } else {
    assert.notEqual(result.stderr.trim(), '', 'a failing gate must say why');
    assert.doesNotMatch(result.stderr, /not in a state this gate can measure/);
    assert.equal(result.stdout.trim(), '', 'a failing gate must not print a passing summary');
  }
});

test('the release-completion command invokes the gate', () => {
  const launch = readFileSync(join(REPO_ROOT, 'scripts', 'launch-readiness-check.sh'), 'utf8');
  assert.match(launch, /node scripts\/check-audit-progress\.mjs/);
});

test('no ordinary developer flow invokes the gate', () => {
  const scripts = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).scripts ?? {};
  const wired = Object.entries(scripts).filter(([, body]) =>
    body.includes('check-audit-progress.mjs'),
  );
  assert.deepEqual(wired, [], 'the release gate must stay out of lint/typecheck/test/CI');

  const workflowDir = join(REPO_ROOT, '.github', 'workflows');
  const wiredWorkflows = readdirSync(workflowDir).filter((file) =>
    readFileSync(join(workflowDir, file), 'utf8').includes('check-audit-progress.mjs'),
  );
  assert.deepEqual(
    wiredWorkflows,
    [],
    'a gate that exits 1 while release-blocking flaws are open would make CI permanently red',
  );
});
