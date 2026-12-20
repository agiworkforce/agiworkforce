import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';

import {
  checkEnvGatedTests,
  FROZEN_PENDING_CI,
  FROZEN_UNCLASSIFIED,
  formatReport,
  githubEnvWrites,
  neverRuns,
  PENDING_CI_ROW,
  registerHasRow,
} from './check-env-gated-tests.mjs';

const roots = [];
after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

const GATED = `import { describe, it } from 'vitest';
describe.skipIf(!process.env.FAKE_FLAG)('live', () => { // llm-guardrail-allow: fixture source the env gate guard parses
  it('runs', () => {});
});
`;

function workflow(steps, extraJobs = '') {
  return `name: ci
on: push
jobs:
  web:
    runs-on: ubuntu-latest
    steps:
${steps}
${extraJobs}`;
}

const DIRECT_STEP = `      - name: Test web
        run: pnpm --filter @fixture/web exec vitest run`;

/** A workspace with a web package (vitest, a config env) and an other package. */
function fixture({ files = {}, ci = workflow(DIRECT_STEP), turboEnv = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'env-gated-'));
  roots.push(root);
  const base = {
    'package.json': JSON.stringify({ name: 'fixture', scripts: { test: 'turbo run test' } }),
    'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n",
    'turbo.json': JSON.stringify({ tasks: { test: { env: turboEnv } } }),
    'apps/web/package.json': JSON.stringify({
      name: '@fixture/web',
      scripts: { test: 'vitest run' },
    }),
    'apps/web/vitest.config.ts': `import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['**/*.test.ts'], exclude: ['e2e/**'], env: { CONFIG_FLAG: '1' } },
});
`,
    'apps/other/package.json': JSON.stringify({
      name: '@fixture/other',
      scripts: { test: 'vitest run' },
    }),
    'apps/other/b.test.ts': "import { it } from 'vitest';\nit('plain', () => {});\n",
    'audit/registers/known-flaws.md': `| ID | Severity |\n| -- | -- |\n| FIXTURE-ROW-01 | Low |\n| ${PENDING_CI_ROW} | Low |\n`,
    '.github/workflows/ci.yml': ci,
    'apps/web/live.test.ts': GATED,
  };
  for (const [rel, text] of Object.entries({ ...base, ...files })) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  return root;
}

const NONE = { entries: [], raw: '{"entries":[]}', missing: false };

function run(root, options = {}) {
  return checkEnvGatedTests(root, {
    declarations: NONE,
    frozenPendingCi: {},
    frozenUnclassified: {},
    ...options,
  });
}

function pairs(result) {
  return result.undeclared.map((f) => `${f.name} ${f.file} ${f.reason}`).sort();
}

function declare(entries) {
  return { entries, raw: JSON.stringify({ entries }), missing: false };
}

describe('what counts as set', () => {
  it('fails a gate that no workflow sets', () => {
    const result = run(fixture());
    assert.deepEqual(pairs(result), ['FAKE_FLAG apps/web/live.test.ts set-nowhere']);
    assert.match(formatReport(result), /Set by no workflow at all:\n {2}FAKE_FLAG/);
  });

  it('passes when the step that runs the file sets it', () => {
    const ci = workflow(`${DIRECT_STEP}
        env:
          FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci }))), []);
  });

  it('does not count a commented-out YAML line', () => {
    const ci = workflow(`${DIRECT_STEP}
        env:
          OTHER: '1'
          # FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci }))), ['FAKE_FLAG apps/web/live.test.ts set-nowhere']);
  });

  it('does not count a name that appears only in a YAML comment beside the step', () => {
    const ci = workflow(`      # FAKE_FLAG is set by the Test step env
${DIRECT_STEP} # FAKE_FLAG=1`);
    assert.deepEqual(pairs(run(fixture({ ci }))), ['FAKE_FLAG apps/web/live.test.ts set-nowhere']);
  });

  it('does not count an empty value', () => {
    const ci = workflow(`${DIRECT_STEP}
        env:
          FAKE_FLAG: ''`);
    assert.deepEqual(pairs(run(fixture({ ci }))), ['FAKE_FLAG apps/web/live.test.ts set-nowhere']);
  });

  it('does not count an echo string or a shell comment', () => {
    const ci = workflow(`      - name: Note
        run: |
          echo "FAKE_FLAG is not set here"
          echo "FAKE_FLAG=1"
          # export FAKE_FLAG=1
${DIRECT_STEP}`);
    assert.deepEqual(pairs(run(fixture({ ci }))), ['FAKE_FLAG apps/web/live.test.ts set-nowhere']);
  });

  it('counts a name a grouped block writes to GITHUB_ENV in an earlier step', () => {
    const ci = workflow(`      - name: Setup
        run: |
          {
            echo "FAKE_FLAG=1"
          } >> "$GITHUB_ENV"
${DIRECT_STEP}`);
    assert.deepEqual(pairs(run(fixture({ ci }))), []);
  });

  it('counts an inline prefix and an export on the runner command', () => {
    const inline = workflow(`      - name: Test web
        run: FAKE_FLAG=1 pnpm --filter @fixture/web exec vitest run`);
    assert.deepEqual(pairs(run(fixture({ ci: inline }))), []);
    const exported = workflow(`      - name: Test web
        run: |
          export FAKE_FLAG=1
          pnpm --filter @fixture/web exec vitest run`);
    assert.deepEqual(pairs(run(fixture({ ci: exported }))), []);
  });

  it('counts a variable only for the step that runs the file, not another step of the job', () => {
    const ci = workflow(`      - name: Other step
        run: pnpm --filter @fixture/other exec vitest run
        env:
          FAKE_FLAG: '1'
${DIRECT_STEP}`);
    assert.deepEqual(pairs(run(fixture({ ci }))), [
      'FAKE_FLAG apps/web/live.test.ts set-elsewhere',
    ]);
  });

  it('counts a variable only for the job that runs the file', () => {
    const ci = workflow(
      DIRECT_STEP,
      `  other:
    runs-on: ubuntu-latest
    env:
      FAKE_FLAG: '1'
    steps:
      - name: Test other
        run: pnpm --filter @fixture/other exec vitest run`,
    );
    assert.deepEqual(pairs(run(fixture({ ci }))), [
      'FAKE_FLAG apps/web/live.test.ts set-elsewhere',
    ]);
  });

  it('names a variable set in the workflow but dropped by turbo strict env mode', () => {
    const ci = workflow(`      - name: Test
        run: pnpm test
        env:
          FAKE_FLAG: '1'`);
    const result = run(fixture({ ci }));
    assert.deepEqual(pairs(result), ['FAKE_FLAG apps/web/live.test.ts dropped-by-turbo']);
    assert.match(formatReport(result), /dropped by turbo strict env mode/);
    assert.deepEqual(pairs(run(fixture({ ci, turboEnv: ['FAKE_FLAG'] }))), []);
  });

  it('does not run a turbo dry run', () => {
    const ci = workflow(`      - name: Graph
        run: pnpm exec turbo run test --dry=json
        env:
          FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci, turboEnv: ['FAKE_FLAG'] }))), [
      'FAKE_FLAG apps/web/live.test.ts runs-nowhere',
    ]);
  });

  it('counts a variable the vitest config sets in test.env', () => {
    const files = {
      'apps/web/live.test.ts': GATED.replace('FAKE_FLAG', 'CONFIG_FLAG'),
    };
    assert.deepEqual(pairs(run(fixture({ files }))), []);
  });

  it('reports a gated file that no CI job runs', () => {
    const files = {
      'apps/web/e2e/journey.spec.ts': `import { test } from '@playwright/test';
test.skip(!process.env.E2E_FLAG, 'needs the flag'); // llm-guardrail-allow: fixture source the env gate guard parses
test('journey', async () => {});
`,
    };
    assert.ok(
      pairs(run(fixture({ files }))).includes('E2E_FLAG apps/web/e2e/journey.spec.ts runs-nowhere'),
    );
  });
});

describe('reading gates from code', () => {
  it('ignores a gate written only in a comment', () => {
    const files = {
      'apps/web/live.test.ts': `import { it } from 'vitest';
// describe.skipIf(!process.env.FAKE_FLAG)
/* it.runIf(process.env.FAKE_FLAG) */
it('always runs', () => {});
`,
    };
    const result = run(fixture({ files }));
    assert.deepEqual(pairs(result), []);
    assert.equal(result.gatedFiles, 0);
  });

  it('follows a gate imported from a helper module', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
import { liveEnabled } from './helpers/live';
describe.skipIf(!liveEnabled)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
      'apps/web/helpers/live.ts': `export const liveEnabled =
  process.env.HELPER_FLAG === '1' && isLoopback(process.env.HELPER_URL);
function isLoopback(url: string | undefined) {
  return Boolean(url && url.includes('localhost'));
}
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), [
      'HELPER_FLAG apps/web/live.test.ts set-nowhere',
      'HELPER_URL apps/web/live.test.ts set-nowhere',
    ]);
    const ci = workflow(`${DIRECT_STEP}
        env:
          HELPER_FLAG: '1'
          HELPER_URL: postgres://localhost/x_test`);
    assert.deepEqual(pairs(run(fixture({ files, ci }))), []);
  });

  it('reads the alias, node:test and Playwright idioms', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
const live = process.env.ALIAS_FLAG ? describe : describe.skip;
live('aliased', () => { it('runs', () => {}); });
it('option', { skip: !process.env.OPTION_FLAG }, () => {});
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), [
      'ALIAS_FLAG apps/web/live.test.ts set-nowhere',
      'OPTION_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('does not treat an update mode as a skip gate', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
describe('conformance', () => {
  if (process.env.UPDATE_FIXTURE === '1') {
    it('regenerates the fixture', () => {});
    return;
  }
  it('asserts every row', () => {});
});
describe.skipIf(process.env.GOLDEN_REWRITE === '1')('golden', () => { it('compares', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), []);
  });

  it('does not treat a self re-exec child marker as a gate', () => {
    const files = {
      'apps/web/live.test.ts': `import { it } from 'vitest';
import { spawnSync } from 'node:child_process';
it.runIf(process.env.REEXEC_CHILD === '1')('child body', () => {});
it('parent spawns the child', () => {
  spawnSync(process.execPath, [__filename], { env: { ...process.env, REEXEC_CHILD: '1' } });
});
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), []);
  });

  it('follows a sign-in helper that throws without a secret', () => {
    const files = {
      'apps/web/e2e/signed-in.spec.ts': `import { test } from '@playwright/test';
import { signIn } from './harness';
test.beforeEach(async ({ page }) => {
  await signIn(page);
});
test('dashboard', async () => {});
`,
      'apps/web/e2e/harness.ts': `function requireSecret(): string {
  const secret = process.env.HARNESS_SECRET;
  if (!secret) throw new Error('HARNESS_SECRET missing');
  return secret;
}
export async function signIn(page: unknown): Promise<void> {
  const secret = requireSecret();
  await (page as { goto(url: string): Promise<void> }).goto('/sign-in');
}
`,
    };
    const result = run(fixture({ files }));
    assert.deepEqual(pairs(result), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
      'HARNESS_SECRET apps/web/e2e/signed-in.spec.ts runs-nowhere',
    ]);
    assert.match(formatReport(result), /signed-in\.spec\.ts:4 \(throws in signIn\(\)\)/);
  });

  it('prints a gate whose value is awaited at run time', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
const ready = await probe();
async function probe() { return (await fetch('http://localhost:5432')).ok; }
describe.skipIf(!ready)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    const result = run(fixture({ files }));
    assert.deepEqual(pairs(result), []);
    assert.match(formatReport(result), /live\.test\.ts:4 depends on a value awaited at run time/);
    assert.ok(result.problems.some((p) => /a new gate the guard cannot classify/.test(p)));
  });

  it('prints a gated file CI runs only through a launcher it does not model', () => {
    const files = {
      'apps/web/package.json': JSON.stringify({
        name: '@fixture/web',
        scripts: { test: 'vitest run', 'test:integration': 'node ./out/test/runTests.js' },
      }),
      'apps/web/src/test/runTests.ts': 'export {};\n',
      'apps/web/src/test/suite/smoke.test.ts': GATED.replace('FAKE_FLAG', 'LAUNCHER_FLAG'),
      'apps/web/vitest.config.ts': `export default { test: { include: ['live.test.ts'] } };\n`,
    };
    const ci = workflow(`      - name: Integration
        run: pnpm --filter @fixture/web test:integration`);
    const result = run(fixture({ files, ci }));
    assert.ok(!pairs(result).some((p) => p.startsWith('LAUNCHER_FLAG')));
    assert.match(
      formatReport(result),
      /smoke\.test\.ts:2 CI runs it through `node \.\/out\/test\/runTests\.js`/,
    );
    assert.equal(result.problems.length, 1);
    const frozen = run(fixture({ files, ci }), {
      frozenUnclassified: {
        'apps/web/src/test/suite/smoke.test.ts': { sites: 1, reason: 'a launcher in a fixture' },
      },
    });
    assert.deepEqual(frozen.problems, []);
  });

  it('keeps a name an unresolvable predicate reads when CI sets only the other', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
import { isTestKey } from 'external-key-checks';
describe.skipIf(!(isTestKey(process.env.PAIR_KEY) && process.env.PAIR_FLAG === '1'))('live', () => { // llm-guardrail-allow: fixture source the env gate guard parses
  it('runs', () => {});
});
`,
    };
    const ci = workflow(`${DIRECT_STEP}
        env:
          PAIR_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ files, ci }))), [
      'PAIR_KEY apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('decides a readiness check over a constant list and a constant pattern', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
const PREFIXES = ['sk_test_', 'rk_test_'];
const LOCAL = /localhost/;
function ready() {
  const key = process.env.READY_KEY ?? '';
  return PREFIXES.some((p) => key.startsWith(p)) && LOCAL.test(process.env.READY_URL ?? '');
}
describe.skipIf(!ready())('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    const ci = workflow(`${DIRECT_STEP}
        env:
          READY_KEY: test-fixture-key
          READY_URL: postgres://localhost/x`);
    const result = run(fixture({ files, ci }));
    assert.deepEqual(pairs(result), ['READY_KEY apps/web/live.test.ts value-refused']);
    assert.match(formatReport(result), /to a value the gate refuses/);
    const real = workflow(`${DIRECT_STEP}
        env:
          READY_KEY: sk_test_fixture
          READY_URL: postgres://localhost/x`);
    assert.deepEqual(pairs(run(fixture({ files, ci: real }))), []);
  });

  it('prints a gate it cannot classify instead of passing it silently', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
import { ready } from './missing-helper';
describe.skipIf(!ready)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    const result = run(fixture({ files }));
    assert.equal(result.unclassified.length, 1);
    assert.match(
      formatReport(result),
      /Not classified \(1;[^\n]*\n {2}apps\/web\/live\.test\.ts:3 depends on ready/,
    );
    assert.ok(result.problems.some((p) => /a new gate the guard cannot classify/.test(p)));
  });
});

describe('the declaration list', () => {
  const localOnly = {
    kind: 'local-only',
    variables: ['FAKE_FLAG'],
    files: ['apps/web/*.test.ts'],
    reason: 'Needs a real third-party account key that no workflow holds for this fixture.',
  };
  const pending = {
    kind: 'pending-ci',
    row: PENDING_CI_ROW,
    variables: ['FAKE_FLAG'],
    files: ['apps/web/*.test.ts'],
    reason: 'Needs only an opt-in flag in the step that runs it; not wired yet in this fixture.',
  };
  const frozen = { FAKE_FLAG: ['apps/web/live.test.ts'] };

  it('suppresses a declared local-only pair', () => {
    const result = run(fixture(), { declarations: declare([localOnly]) });
    assert.deepEqual(pairs(result), []);
    assert.deepEqual(result.problems, []);
  });

  it('accepts a frozen pending-ci pair whose row is in the register', () => {
    const result = run(fixture(), { declarations: declare([pending]), frozenPendingCi: frozen });
    assert.deepEqual(result.problems, []);
    assert.deepEqual(pairs(result), []);
  });

  it('fails a pending-ci entry whose row is gone', () => {
    const files = {
      'audit/registers/known-flaws.md':
        '| ID | Severity |\n| -- | -- |\n| FIXTURE-ROW-01 | Low |\n',
    };
    const result = run(fixture({ files }), {
      declarations: declare([pending]),
      frozenPendingCi: frozen,
    });
    assert.ok(result.problems.some((p) => p.includes(`row ${PENDING_CI_ROW} is not in`)));
  });

  it('fails a pending-ci entry that cites any other row, even one in the register', () => {
    const result = run(fixture(), {
      declarations: declare([{ ...pending, row: 'FIXTURE-ROW-01' }]),
      frozenPendingCi: frozen,
    });
    assert.ok(
      result.problems.some((p) =>
        p.includes(`must cite row ${PENDING_CI_ROW}, not FIXTURE-ROW-01`),
      ),
      result.problems.join('\n'),
    );
  });

  it('fails a pending-ci entry widened by another variable or another file', () => {
    const wider = run(fixture(), {
      declarations: declare([{ ...pending, variables: ['FAKE_FLAG', 'NEW_FLAG'] }]),
      frozenPendingCi: frozen,
    });
    assert.ok(wider.problems.some((p) => /pending-ci is closed and NEW_FLAG/.test(p)));
    const files = { 'apps/web/second.test.ts': GATED };
    const newFile = run(fixture({ files }), {
      declarations: declare([pending]),
      frozenPendingCi: frozen,
    });
    assert.ok(
      newFile.problems.some((p) =>
        /apps\/web\/second\.test\.ts \(FAKE_FLAG\) is a new pair/.test(p),
      ),
    );
  });

  it('fails a stale entry once CI sets the variable', () => {
    const ci = workflow(`${DIRECT_STEP}
        env:
          FAKE_FLAG: '1'`);
    const result = run(fixture({ ci }), { declarations: declare([localOnly]) });
    assert.ok(
      result.problems.some((p) => /stale, no file it names is still gated on FAKE_FLAG/.test(p)),
    );
  });

  it('fails an entry naming a file that is no longer gated', () => {
    const files = {
      'apps/web/plain.test.ts': "import { it } from 'vitest';\nit('plain', () => {});\n",
    };
    const result = run(fixture({ files }), {
      declarations: declare([
        { ...localOnly, files: ['apps/web/live.test.ts', 'apps/web/plain.test.ts'] },
      ]),
    });
    assert.ok(
      result.problems.some((p) => /stale, apps\/web\/plain\.test\.ts is no longer gated/.test(p)),
    );
  });

  it('fails an entry naming a file that no longer exists', () => {
    const result = run(fixture(), {
      declarations: declare([
        { ...localOnly, files: ['apps/web/live.test.ts', 'apps/web/gone.test.ts'] },
      ]),
    });
    assert.ok(result.problems.some((p) => /apps\/web\/gone\.test\.ts no longer exists/.test(p)));
  });

  it('fails an entry with an expiry key and an entry without a checkable reason', () => {
    const expiring = run(fixture(), {
      declarations: declare([{ ...localOnly, until: 'next release' }]),
    });
    assert.ok(expiring.problems.some((p) => /key "until"/.test(p)));
    const terse = run(fixture(), { declarations: declare([{ ...localOnly, reason: 'local' }]) });
    assert.ok(terse.problems.some((p) => /needs a reason/.test(p)));
  });
});

describe('helpers', () => {
  it('reads GITHUB_ENV writes, not echoes', () => {
    const writes = githubEnvWrites(`echo "A=1" >> "$GITHUB_ENV"
echo "B is unset"
echo "C="  >> $GITHUB_ENV
{
  echo "D=postgres://localhost/x"
  # echo "E=1"
} >> "$GITHUB_ENV"
`);
    assert.deepEqual([...writes.keys()].sort(), ['A', 'D']);
  });

  it('finds a register row only as a table row', () => {
    assert.equal(registerHasRow('| X-01 | Low |', 'X-01'), true);
    assert.equal(registerHasRow('closed X-01 in a commit', 'X-01'), false);
  });
});

const SET_STEP = workflow(`${DIRECT_STEP}
        env:
          FAKE_FLAG: '1'`);

describe('what a test file sets for itself', () => {
  const vitest = "import { afterEach, beforeEach, describe, it, vi } from 'vitest';\n";

  it('does not count an afterEach restore', () => {
    const files = {
      'apps/web/live.test.ts': `${vitest}const saved = process.env.FAKE_FLAG;
describe.skipIf(!process.env.FAKE_FLAG)('live', () => { // llm-guardrail-allow: fixture source the env gate guard parses
  afterEach(() => { process.env.FAKE_FLAG = saved; });
  it('runs', () => {});
});
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('does not count an assignment inside a later test', () => {
    const files = {
      'apps/web/live.test.ts': `${vitest}describe.skipIf(!process.env.FAKE_FLAG)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
describe('stub', () => { it('sets', () => { process.env.FAKE_FLAG = 'stub'; }); });
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('does not count an env literal handed to code under test', () => {
    const files = {
      'apps/web/live.test.ts': `${vitest}import { build } from './build';
describe.skipIf(!process.env.FAKE_FLAG)('live', () => { // llm-guardrail-allow: fixture source the env gate guard parses
  it('runs', () => { build({ env: { FAKE_FLAG: '1' } }); });
});
`,
      'apps/web/build.ts': 'export const build = (x: unknown) => x;\n',
    };
    assert.deepEqual(pairs(run(fixture({ files }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('counts a top-level assignment only before a gate evaluated at collection', () => {
    const before = {
      'apps/web/live.test.ts': `${vitest}process.env.FAKE_FLAG = '1';
describe.skipIf(!process.env.FAKE_FLAG)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    assert.deepEqual(pairs(run(fixture({ files: before }))), []);
    const after = {
      'apps/web/live.test.ts': `${vitest}describe.skipIf(!process.env.FAKE_FLAG)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
process.env.FAKE_FLAG = '1';
`,
    };
    assert.deepEqual(pairs(run(fixture({ files: after }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  it('counts a beforeEach set only for a gate evaluated when the test runs', () => {
    const runtime = {
      'apps/web/live.test.ts': `${vitest}beforeEach(() => { process.env.FAKE_FLAG = '1'; });
it('runs', (ctx) => { if (!process.env.FAKE_FLAG) ctx.skip(); });
`,
    };
    assert.deepEqual(pairs(run(fixture({ files: runtime }))), []);
    const collected = {
      'apps/web/live.test.ts': `${vitest}beforeEach(() => { process.env.FAKE_FLAG = '1'; });
describe.skipIf(!process.env.FAKE_FLAG)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    assert.deepEqual(pairs(run(fixture({ files: collected }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
  });

  const unset = ['FAKE_FLAG apps/web/live.test.ts set-nowhere'];
  const collected =
    "describe.skipIf(!process.env.FAKE_FLAG)('live', () => { it('runs', () => {}); });\n"; // llm-guardrail-allow: fixture source the env gate guard parses
  const atRun = "it('runs', (ctx) => { if (!process.env.FAKE_FLAG) ctx.skip(); });\n";
  const only = (body) =>
    pairs(run(fixture({ files: { 'apps/web/live.test.ts': `${vitest}${body}` } })));

  it('does not count an empty value, in dot or bracket form, at top level or in vi.stubEnv', () => {
    assert.deepEqual(only(`process.env.FAKE_FLAG = '';\n${collected}`), unset);
    assert.deepEqual(only(`process.env['FAKE_FLAG'] = '';\n${collected}`), unset);
    assert.deepEqual(only(`vi.stubEnv('FAKE_FLAG', '');\n${collected}`), unset);
  });

  it('does not count a value that is not a non-empty literal or a const bound to one', () => {
    assert.deepEqual(only(`process.env.FAKE_FLAG = process.env.FAKE_FLAG;\n${collected}`), unset);
    assert.deepEqual(
      only(`process.env.FAKE_FLAG = process.env.OTHER_FLAG as string;\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(`process.env['FAKE_FLAG'] = process.env.OTHER_FLAG as string;\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(`vi.stubEnv('FAKE_FLAG', process.env.OTHER_FLAG as string);\n${collected}`),
      unset,
    );
    assert.deepEqual(only(`process.env.FAKE_FLAG ??= '1';\n${collected}`), unset);
    assert.deepEqual(only(`const on = '';\nprocess.env.FAKE_FLAG = on;\n${collected}`), unset);
    assert.deepEqual(only(`const on = '1';\nprocess.env.FAKE_FLAG = on;\n${collected}`), []);
    assert.deepEqual(only(`process.env['FAKE_FLAG'] = '1';\n${collected}`), []);
  });

  it('does not count a let-bound, imported or unbound value, and counts ||= with a literal', () => {
    assert.deepEqual(only(`let on = '1';\nprocess.env.FAKE_FLAG = on;\n${collected}`), unset);
    assert.deepEqual(
      only(`import { on } from './values';\nprocess.env.FAKE_FLAG = on;\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(`declare const on: string;\nvi.stubEnv('FAKE_FLAG', on);\n${collected}`),
      unset,
    );
    assert.deepEqual(only(`process.env.FAKE_FLAG ||= '1';\n${collected}`), []);
  });

  it('does not count an assignment inside an if, a try or a conditional hook', () => {
    assert.deepEqual(
      only(`if (process.env.OTHER_FLAG) process.env.FAKE_FLAG = '1';\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(`if (process.env.OTHER_FLAG) { process.env['FAKE_FLAG'] = '1'; }\n${collected}`),
      unset,
    );
    assert.deepEqual(only(`try { process.env.FAKE_FLAG = '1'; } catch {}\n${collected}`), unset); // llm-guardrail-allow: empty catch is fixture source for the self-set rule
    assert.deepEqual(
      only(`process.env.OTHER_FLAG && (process.env.FAKE_FLAG = '1');\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(
        `beforeEach(() => { if (process.env.OTHER_FLAG) process.env.FAKE_FLAG = '1'; });\n${atRun}`,
      ),
      unset,
    );
    assert.deepEqual(
      only(
        `if (process.env.OTHER_FLAG) beforeEach(() => { process.env.FAKE_FLAG = '1'; });\n${atRun}`,
      ),
      unset,
    );
  });

  it('does not count a beforeEach that restores a saved value or stubs a non-literal', () => {
    const saved = 'const saved = process.env.FAKE_FLAG;\n';
    assert.deepEqual(
      only(`${saved}beforeEach(() => { process.env.FAKE_FLAG = saved; });\n${atRun}`),
      unset,
    );
    assert.deepEqual(
      only(`${saved}beforeEach(() => { process.env['FAKE_FLAG'] = saved; });\n${atRun}`),
      unset,
    );
    assert.deepEqual(
      only(
        `beforeEach(() => { vi.stubEnv('FAKE_FLAG', process.env.FAKE_FLAG ?? ''); });\n${atRun}`,
      ),
      unset,
    );
    assert.deepEqual(only(`beforeEach(() => { vi.stubEnv('FAKE_FLAG', ''); });\n${atRun}`), unset);
    assert.deepEqual(only(`beforeEach(() => { vi.stubEnv('FAKE_FLAG', 'on'); });\n${atRun}`), []);
    assert.deepEqual(only(`beforeEach(() => vi.stubEnv('FAKE_FLAG', 'on'));\n${atRun}`), []);
  });

  it('counts a child env only when the child re-runs this same file', () => {
    const spawn =
      "import { execFileSync } from 'node:child_process';\nimport { fileURLToPath } from 'node:url';\n";
    const env = "{ env: { ...process.env, FAKE_FLAG: '1' } }";
    assert.deepEqual(
      only(`${spawn}execFileSync('git', ['--version'], ${env});\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(
        `${spawn}${collected}it('spawns', () => { execFileSync('git', ['--version'], ${env}); });\n`,
      ),
      unset,
    );
    assert.deepEqual(
      only(`${spawn}execFileSync('node', ['other.test.ts'], ${env});\n${collected}`),
      unset,
    );
    assert.deepEqual(
      only(
        `${spawn}execFileSync(process.execPath, [fileURLToPath(import.meta.url)], ${env});\n${collected}`,
      ),
      [],
    );
    assert.deepEqual(
      only(
        `${spawn}const self = fileURLToPath(import.meta.url);\nexecFileSync(process.execPath, [self], ${env});\n${collected}`,
      ),
      [],
    );
    assert.deepEqual(
      only(
        `${spawn}execFileSync('pnpm', ['vitest', 'run', 'apps/web/live.test.ts'], ${env});\n${collected}`,
      ),
      [],
    );
  });

  it('does not count a path built from this file, only the path itself', () => {
    const spawn =
      "import { execFileSync, fork } from 'node:child_process';\nimport path from 'node:path';\nimport { fileURLToPath } from 'node:url';\n";
    const env = "{ env: { ...process.env, FAKE_FLAG: '1' } }";
    const sibling = [
      `const here = path.dirname(fileURLToPath(import.meta.url));\nexecFileSync(process.execPath, [path.join(here, 'fixture.mjs')], ${env});\n`,
      `const __dirname = path.dirname(fileURLToPath(import.meta.url));\nexecFileSync('pnpm', ['exec', 'tsx', path.join(__dirname, 'cli.ts')], ${env});\n`,
      `execFileSync(process.execPath, [fileURLToPath(new URL('./fixture.mjs', import.meta.url))], ${env});\n`,
      `const script = new URL('./fixture.mjs', import.meta.url).pathname;\nexecFileSync(process.execPath, [script], ${env});\n`,
      `execFileSync('wc', ['-l', 'live.test.ts'], ${env});\n`,
    ];
    for (const body of [
      ...sibling,
      `fork(fileURLToPath(new URL('./fixture.mjs', import.meta.url)), ${env});\n`,
      `const a = fileURLToPath(import.meta.url);\nconst b = a;\nexecFileSync(process.execPath, [b], ${env});\n`,
      `const me = 'apps/web/live.test.ts';\nexecFileSync(process.execPath, [me], ${env});\n`,
      `execFileSync(process.execPath, [import.meta.dirname], ${env});\n`,
    ])
      assert.deepEqual(only(`${spawn}${body}${collected}`), unset, body);
    const self = [
      `execFileSync(process.execPath, [__filename], ${env});\n`,
      `execFileSync(process.execPath, [import.meta.filename], ${env});\n`,
      `execFileSync(process.execPath, [fileURLToPath(import.meta.filename)], ${env});\n`,
      `const self = import.meta.filename;\nexecFileSync(process.execPath, ['--test', self], ${env});\n`,
      `fork(fileURLToPath(import.meta.url), ${env});\n`,
    ];
    for (const body of self) assert.deepEqual(only(`${spawn}${body}${collected}`), [], body);
  });

  it('counts a bare __filename only in a file that declares no binding of that name', () => {
    const spawn = "import { execFileSync } from 'node:child_process';\n";
    const env = "{ env: { ...process.env, FAKE_FLAG: '1' } }";
    const call = `execFileSync(process.execPath, [__filename], ${env});\n`;
    assert.deepEqual(only(`${spawn}${call}${collected}`), []);
    assert.deepEqual(
      only(
        `${spawn}import { fileURLToPath } from 'node:url';\nconst __filename = fileURLToPath(import.meta.url);\n${call}${collected}`,
      ),
      [],
    );
    for (const binding of [
      "let __filename = 'apps/web/other.test.ts';\n",
      "var __filename = 'apps/web/other.test.ts';\n",
      "import { other as __filename } from './other';\n",
      "import __filename from './other';\n",
      "import * as __filename from './other';\n",
      'function helper(__filename: string) { return __filename; }\n',
      'function __filename() { return 1; }\n',
      "it('later', () => { const __filename = 'apps/web/other.test.ts'; });\n",
      'try { void 0; } catch (__filename) { void __filename; }\n',
      'class __filename {}\n',
      'const Named = class __filename {};\n',
      'enum __filename { A }\n',
      'namespace __filename { export const a = 1; }\n',
      "import __filename = require('./other');\n",
      "const { other: __filename } = { other: 'apps/web/other.test.ts' };\n",
    ])
      assert.deepEqual(only(`${spawn}${binding}${call}${collected}`), unset, binding);
    assert.deepEqual(
      only(
        `${spawn}function run(__filename: string) { execFileSync(process.execPath, [__filename], ${env}); }\nrun('apps/web/other.test.ts');\n${collected}`,
      ),
      unset,
    );
  });

  it('counts a module const self only where no enclosing local shadows it', () => {
    const spawn =
      "import { execFileSync } from 'node:child_process';\nimport { fileURLToPath } from 'node:url';\nconst self = fileURLToPath(import.meta.url);\n";
    const env = "{ env: { ...process.env, FAKE_FLAG: '1' } }";
    const call = `execFileSync(process.execPath, [self], ${env});`;
    assert.deepEqual(only(`${spawn}${call}\n${collected}`), []);
    assert.deepEqual(
      only(
        `${spawn}function other() { const self = 'apps/web/other.test.ts'; return self; }\n${call}\n${collected}`,
      ),
      [],
    );
    for (const body of [
      `function spawnIt() { const self = 'apps/web/other.test.ts'; ${call} }\nspawnIt();\n`,
      `function spawnIt(self: string) { ${call} }\nspawnIt('apps/web/other.test.ts');\n`,
      `{ const self = 'apps/web/other.test.ts'; ${call} }\n`,
      `for (const self of ['apps/web/other.test.ts']) { ${call} }\n`,
      `const spawnIt = function self() { ${call} };\nspawnIt();\n`,
      `try { throw new Error('x'); } catch (self) { ${call} }\n`,
      `function spawnIt({ self }: { self: string }) { ${call} }\nspawnIt({ self: 'apps/web/other.test.ts' });\n`,
      `function spawnIt() { const [self] = ['apps/web/other.test.ts']; ${call} }\nspawnIt();\n`,
      `switch (1) { case 1: const self = 'apps/web/other.test.ts'; ${call} }\n`,
      `switch (1) { case 0: const self = 'apps/web/other.test.ts'; break; default: ${call} }\n`,
      `function spawnIt() { if (true) { var self = 'apps/web/other.test.ts'; } ${call} }\nspawnIt();\n`,
    ])
      assert.deepEqual(only(`${spawn}${body}${collected}`), unset, body);
  });
});

describe('what removes a name or a run in CI', () => {
  it('honours unset and env -u before the test command', () => {
    const unset = workflow(`      - name: Test web
        run: |
          unset FAKE_FLAG
          pnpm --filter @fixture/web exec vitest run
        env:
          FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci: unset }))), [
      'FAKE_FLAG apps/web/live.test.ts set-elsewhere',
    ]);
    const envU = workflow(`      - name: Test web
        run: env -u FAKE_FLAG pnpm --filter @fixture/web exec vitest run
        env:
          FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci: envU }))), [
      'FAKE_FLAG apps/web/live.test.ts set-elsewhere',
    ]);
  });

  it('honours a turbo negation and a command-line env mode over turbo.json', () => {
    const ci = (cmd) =>
      workflow(`      - name: Test
        run: ${cmd}
        env:
          FAKE_FLAG: '1'`);
    const turbo = (config) => ({ 'turbo.json': JSON.stringify(config) });
    const negated = fixture({
      ci: ci('pnpm test'),
      files: turbo({ tasks: { test: { env: ['FAKE_*', '!FAKE_FLAG'] } } }),
    });
    assert.deepEqual(pairs(run(negated)), ['FAKE_FLAG apps/web/live.test.ts dropped-by-turbo']);
    for (const flag of ['--env-mode=strict', '--env-mode strict']) {
      const strict = fixture({
        ci: ci(`pnpm exec turbo run test ${flag}`),
        files: turbo({ envMode: 'loose', tasks: { test: {} } }),
      });
      assert.deepEqual(pairs(run(strict)), ['FAKE_FLAG apps/web/live.test.ts dropped-by-turbo']);
    }
    const loose = fixture({ ci: ci('pnpm exec turbo run test --env-mode=loose') });
    assert.deepEqual(pairs(run(loose)), []);
  });

  it('does not count a step or a job whose if: is always false', () => {
    const step = workflow(`      - name: Test web
        if: false
        run: pnpm --filter @fixture/web exec vitest run
        env:
          FAKE_FLAG: '1'
${DIRECT_STEP}`);
    assert.deepEqual(pairs(run(fixture({ ci: step }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
    const job = workflow(
      DIRECT_STEP,
      `  never:
    if: \${{ false }}
    runs-on: ubuntu-latest
    env:
      FAKE_FLAG: '1'
    steps:
${DIRECT_STEP}`,
    );
    assert.deepEqual(pairs(run(fixture({ ci: job }))), [
      'FAKE_FLAG apps/web/live.test.ts set-nowhere',
    ]);
    const conditional = workflow(`${DIRECT_STEP}
        if: matrix.lane == 'rest'
        env:
          FAKE_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ ci: conditional }))), []);
    assert.equal(neverRuns('${{ false && always() }}'), true);
    assert.equal(neverRuns("'a' == 'b'"), true);
    assert.equal(neverRuns('!cancelled()'), false);
    assert.equal(neverRuns('false && github.x || true'), false);
  });
});

describe('gate idioms', () => {
  const vitest = "import { describe, it } from 'vitest';\n";
  const failing = ['FAKE_FLAG apps/web/live.test.ts set-nowhere'];
  const check = (body, extra = {}) => {
    const files = { 'apps/web/live.test.ts': body, ...extra };
    assert.deepEqual(pairs(run(fixture({ files }))), failing);
    assert.deepEqual(pairs(run(fixture({ files, ci: SET_STEP }))), []);
  };

  it('reads a describe alias exported from a helper module', () => {
    check(
      `${vitest}import { dbDescribe } from './db';\ndbDescribe('x', () => { it('a', () => {}); });\n`,
      {
        'apps/web/db.ts': `import { describe } from 'vitest';
export const dbDescribe = process.env.FAKE_FLAG ? describe : describe.skip;
`,
      },
    );
  });

  it('keeps an alias whose condition the guard cannot decide', () => {
    for (const condition of [
      "(process.env.FAKE_FLAG ?? '').length > 0",
      "new URL(process.env.FAKE_FLAG ?? 'http://x').hostname === 'localhost'",
    ]) {
      check(
        `${vitest}import { dbDescribe } from './db';\ndbDescribe('x', () => { it('a', () => {}); });\n`,
        {
          'apps/web/db.ts': `import { describe } from 'vitest';
export const dbDescribe = ${condition} ? describe : describe.skip;
`,
        },
      );
    }
  });

  it('decides a length comparison, so a mode that is off when unset is not a gate', () => {
    const files = {
      'apps/web/live.test.ts': `${vitest}describe.skipIf((process.env.REWRITE_MODE ?? '').length > 0)('x', () => { it('a', () => {}); });\n`, // llm-guardrail-allow: fixture source the env gate guard parses
    };
    assert.deepEqual(pairs(run(fixture({ files }))), []);
  });

  it('counts a beforeEach set only for the describe that holds the hook', () => {
    const files = {
      'apps/web/live.test.ts': `import { beforeEach, describe, it } from 'vitest';
describe('sets', () => { beforeEach(() => { process.env.FAKE_FLAG = '1'; }); it('a', () => {}); });
describe('gated', () => { it('b', (ctx) => { if (!process.env.FAKE_FLAG) ctx.skip(); }); });
`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), failing);
  });

  it('reads a higher-order itIf and a describe.each that is empty when unset', () => {
    check(
      `${vitest}const itIf = (c: unknown) => (c ? it : it.skip);\nitIf(process.env.FAKE_FLAG)('x', () => {});\n`,
    );
    check(
      `${vitest}describe.each(process.env.FAKE_FLAG ? [1] : [])('x %s', () => { it('a', () => {}); });\n`,
    );
  });

  it('reads env through node:process and a local alias of process.env', () => {
    check(
      `${vitest}import { env } from 'node:process';\ndescribe.skipIf(!env.FAKE_FLAG)('x', () => { it('a', () => {}); });\n`,
    );
    check(
      `${vitest}const e = process.env;\ndescribe.skipIf(!e.FAKE_FLAG)('x', () => { it('a', () => {}); });\n`,
    );
  });

  it('reads a static class field', () => {
    check(
      `${vitest}class Live { static url = process.env.FAKE_FLAG; }\ndescribe.skipIf(!Live.url)('x', () => { it('a', () => {}); });\n`,
    );
    // Its value is read too: a rewrite mode that is off when unset is not a gate.
    const files = {
      'apps/web/live.test.ts': `${vitest}class Mode { static rewrite = process.env.REWRITE_MODE === '1'; }\ndescribe.skipIf(Mode.rewrite)('x', () => { it('a', () => {}); });\n`,
    };
    assert.deepEqual(pairs(run(fixture({ files }))), []);
  });

  it('reads a Playwright testIgnore chosen by an environment variable', () => {
    const ci = workflow(`      - name: e2e
        run: pnpm --filter @fixture/web exec playwright test`);
    const files = {
      'apps/web/playwright.config.ts': `import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './e2e', testIgnore: process.env.PW_FLAG ? [] : ['**/live.spec.ts'] });
`,
      'apps/web/e2e/live.spec.ts':
        "import { test } from '@playwright/test';\ntest('a', async () => {});\n",
    };
    assert.ok(
      pairs(run(fixture({ files, ci }))).includes('PW_FLAG apps/web/e2e/live.spec.ts runs-nowhere'),
    );
    const set = workflow(`      - name: e2e
        run: pnpm --filter @fixture/web exec playwright test
        env:
          PW_FLAG: '1'`);
    assert.ok(!pairs(run(fixture({ files, ci: set }))).some((p) => p.startsWith('PW_FLAG')));
  });

  it('reads tests registered through a local function under an if', () => {
    check(
      `${vitest}function register() { describe('x', () => { it('a', () => {}); }); }\nif (process.env.FAKE_FLAG) register();\n`,
    );
  });

  it('reads a vitest include or exclude chosen by an environment variable', () => {
    const excludedUnlessOther = {
      'apps/web/vitest.config.ts': `import { defineConfig } from 'vitest/config';
const skipLive = process.env.OTHER_FLAG ? [] : ['**/live.test.ts'];
export default defineConfig({ test: { include: ['**/*.test.ts'], exclude: ['e2e/**', ...skipLive] } });
`,
    };
    // The in-file flag is set, but the config drops the file unless OTHER_FLAG is set too.
    assert.deepEqual(pairs(run(fixture({ files: excludedUnlessOther, ci: SET_STEP }))), [
      'FAKE_FLAG apps/web/live.test.ts runs-nowhere',
      'OTHER_FLAG apps/web/live.test.ts runs-nowhere',
    ]);
    const both = workflow(`${DIRECT_STEP}
        env:
          FAKE_FLAG: '1'
          OTHER_FLAG: '1'`);
    assert.deepEqual(pairs(run(fixture({ files: excludedUnlessOther, ci: both }))), []);
    const includedOnlyWhenSet = {
      'apps/web/live.test.ts': null,
      'apps/web/vitest.config.ts': `import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['**/unit.test.ts', ...(process.env.DB_FLAG ? ['**/*.db.test.ts'] : [])] } });
`,
      'apps/web/store.db.test.ts':
        "import { it } from 'vitest';\nit('hits the database', () => {});\n",
      'apps/web/unit.test.ts': "import { it } from 'vitest';\nit('plain', () => {});\n",
    };
    assert.deepEqual(pairs(run(fixture({ files: includedOnlyWhenSet }))), [
      'DB_FLAG apps/web/store.db.test.ts runs-nowhere',
    ]);
  });

  it('reads a Playwright test.skip callback', () => {
    const ci = workflow(`      - name: e2e
        run: pnpm --filter @fixture/web exec playwright test`);
    for (const skip of [
      'test.skip(() => !process.env.FAKE_FLAG);', // llm-guardrail-allow: fixture source the env gate guard parses
      "test.skip(({ browserName }) => !process.env.FAKE_FLAG, 'needs the flag');", // llm-guardrail-allow: fixture source the env gate guard parses
    ]) {
      const files = {
        'apps/web/playwright.config.ts':
          "import { defineConfig } from '@playwright/test';\nexport default defineConfig({ testDir: './e2e' });\n",
        'apps/web/e2e/a.spec.ts': `import { test } from '@playwright/test';\n${skip}\ntest('a', async () => {});\n`,
      };
      assert.ok(
        pairs(run(fixture({ files, ci }))).includes('FAKE_FLAG apps/web/e2e/a.spec.ts set-nowhere'),
      );
    }
  });
});

const PINNED_PENDING_CI = {
  AGI_CHAT_FILE_INTAKE_TEST_DATABASE_URL: [
    'apps/web/db/neon/chat-file-intakes-migration.live.test.ts',
    'apps/web/lib/server/chat-file-intake/__tests__/store.live.test.ts',
  ],
  AGI_EARLY_ACCESS_TEST_DATABASE_URL: [
    'apps/web/lib/services/__tests__/free-usage-program.live.test.ts',
  ],
  AGI_FENCE_EDIT_TEST_DATABASE_URL: [
    'apps/web/lib/server/assistant-content-edits.concurrency.live.test.ts',
  ],
  AGI_FIGURE_TEST_PYTHON: [
    'apps/web/lib/e2b/__tests__/python-figure-provenance.integration.test.ts',
  ],
  AGI_LEDGER_0425_TEST_DATABASE_URL: [
    'apps/web/lib/services/__tests__/managed-usage-ledger-service.live.test.ts',
  ],
  AGI_LEDGER_CONCURRENCY_TEST_DATABASE_URL: [
    'apps/web/app/api/llm/v1/chat/completions/lib/agent-approval-level.live.test.ts',
    'apps/web/app/api/memory/__tests__/agent-memory-routes.live.test.ts',
    'apps/web/db/neon/agent-bound-runs.live.test.ts',
    'apps/web/db/neon/agent-computer-rules-migration.live.test.ts',
    'apps/web/db/neon/agent-run-task-grants-migration.live.test.ts',
    'apps/web/db/neon/agi-agents-migration.live.test.ts',
    'apps/web/db/neon/cloud-agent-run-superseded-workflow-migration.live.test.ts',
    'apps/web/db/neon/cogs-summary-absorbed-migration.live.test.ts',
    'apps/web/db/neon/cost-event-stopped-outcome-migration.live.test.ts',
    'apps/web/db/neon/github-installation-authority-migration.live.test.ts',
    'apps/web/db/neon/lease-recovery-settles-recorded-spend-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-absorbed-cost-cap-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-concurrent-devices.live.test.ts',
    'apps/web/db/neon/managed-usage-plan-breaker-lock-order.live.test.ts',
    'apps/web/db/neon/managed-usage-queued-shortfall-migration.live.test.ts',
    'apps/web/db/neon/managed-usage-reservations-only-through-admission-migration.live.test.ts',
    'apps/web/db/neon/mandatory-inference-restrictions-migration.live.test.ts',
    'apps/web/db/neon/mobile-push-session-lifetimes.live.test.ts',
    'apps/web/db/neon/provider-cost-events-updated-at-migration.live.test.ts',
    'apps/web/features/admin/services/__tests__/product-metrics.live.test.ts',
    'apps/web/lib/agents/__tests__/agent-stop.live.test.ts',
    'apps/web/lib/agents/__tests__/agent-thread-cards.live.test.ts',
    'apps/web/lib/connectors/__tests__/connect-intent-completed.live.test.ts',
    'apps/web/lib/server/__tests__/rolling-usage-reset.live.test.ts',
    'apps/web/lib/services/__tests__/agent-memory.live.test.ts',
    'apps/web/lib/services/__tests__/agent-notifications.live.test.ts',
    'apps/web/lib/services/__tests__/cloud-agent-approval-claim.live.test.ts',
    'apps/web/lib/services/__tests__/custom-agent-service.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-lease-recovery-cost.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-ledger-service.live.test.ts',
    'apps/web/lib/services/__tests__/managed-usage-organization-refusal-audit.live.test.ts',
    'apps/web/lib/services/__tests__/seat-funding.live.test.ts',
    'apps/web/lib/services/__tests__/superseded-workflow-spend.live.test.ts',
  ],
  AGI_LEDGER_TEST_DATABASE_URL: [
    'apps/web/db/neon/managed-usage-windows-count-own-spend-migration.live.test.ts',
  ],
  AGI_LIVE_ABSENT_DATABASE_URL: ['apps/web/lib/ads/__tests__/ads-sql.live.test.ts'],
  AGI_ORG_SPEND_TEST_DATABASE_URL: ['apps/web/db/neon/organization-spend-ceiling.live.test.ts'],
  AGI_PLAN_KEYS_TEST_DATABASE_URL: ['apps/web/db/neon/canonical-plan-keys-migration.live.test.ts'],
  AGI_SETTINGS_REGISTRY_TEST_DATABASE_URL: ['apps/web/lib/server/settings-registry.live.test.ts'],
  AGI_STATS_TEST_DATABASE_URL: ['apps/web/features/admin/services/usage-breakdown.db.test.ts'],
  AGI_TEST_LIVE: ['apps/web/lib/connectors/__tests__/directory-connect.live.test.ts'],
  AGI_TEST_LIVE_ACCOUNT_ERASURE: [
    'apps/web/lib/server/__tests__/scheduled-account-erasure.live.test.ts',
  ],
  AGI_TEST_LIVE_ADS: ['apps/web/lib/ads/__tests__/ads-sql.live.test.ts'],
  AGI_TEST_LIVE_MOBILE_IAP: ['apps/web/lib/services/mobile-iap-store-purchases.live.test.ts'],
  AGI_TEST_LIVE_SUPPORT: [
    'apps/web/app/api/stripe-webhook/lib/__tests__/refund-state-events.live.test.ts',
    'apps/web/lib/support/actions/__tests__/conversation-actions.live.test.ts',
    'apps/web/lib/support/actions/__tests__/edge-cases.live.test.ts',
    'apps/web/lib/support/analytics/__tests__/metrics.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/conversation-store.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/edge-cases.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/list-paging.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/retention.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/review.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/service.live.test.ts',
    'apps/web/lib/support/conversation/__tests__/support-erasure.live.test.ts',
    'apps/web/lib/support/tickets/__tests__/case-service.live.test.ts',
    'apps/web/lib/support/tools/__tests__/registry.live.test.ts',
  ],
  AGI_TEST_LIVE_SUPPORT_EXCLUSIVE: ['apps/web/lib/support/tools/__tests__/usage-stop.live.test.ts'],
  AGI_TEST_LIVE_USAGE_PROMOTIONS: [
    'apps/web/lib/services/usage-limit-promotion-service.live.test.ts',
  ],
  AGI_WIPE_TEST_DATABASE_URL: ['scripts/ops/wipe-test-billing.live.test.mjs'],
  CHAT_FILE_PREPARATION_MAX_SIZE_CHECK: [
    'apps/web/lib/server/chat-file-preparation/__tests__/stated-maximum.test.ts',
  ],
  CORPUS_REPORT: ['apps/extension/__tests__/real-control-corpus.test.ts'],
  LIVE_OPENROUTER_CATALOG_CHECK: ['apps/web/lib/services/openrouter-video-catalog.live.test.ts'],
  QA_RENDER_IMAGE_ENVELOPE: [
    'apps/web/features/chat/components/messages/MessageBubble.functionalBlocks.test.tsx',
  ],
};

const PINNED_UNCLASSIFIED_SITES = {
  'apps/desktop/e2e/settings.spec.ts': 4,
  'apps/desktop/electron/__tests__/shellSandbox.test.ts': 1,
  'apps/desktop/wdio/specs/modal-sweep.spec.ts': 2,
  'apps/desktop/wdio/specs/sidebar-navigation.spec.ts': 1,
  'apps/desktop/wdio/specs/startup-recovery.spec.ts': 1,
  'apps/extension-vscode/src/test/suite/extension.smoke.test.ts': 1,
  'apps/web/app/api/llm/v1/chat/completions/__tests__/route.openai-compat-dispatch.test.ts': 1,
  'apps/web/app/api/llm/v1/chat/completions/lib/request-processor.route-health.test.ts': 1,
  'apps/web/e2e/auth-scene-privacy.spec.ts': 1,
  'apps/web/e2e/dev-design-studies.spec.ts': 1,
  'apps/web/e2e/marketing-mobile-nav.spec.ts': 1,
  'apps/web/e2e/marketing-mount-scroll.spec.ts': 1,
  'apps/web/e2e/marketing-stage-contrast.spec.ts': 1,
  'apps/web/e2e/rich-blocks-sticky.spec.ts': 3,
  'apps/web/lib/services/mobile-iap-store-purchases.live.test.ts': 2,
};

describe('the guard never reads the clock', () => {
  it('names no clock, date or file time in its source, so no entry can expire on a calendar day', () => {
    const source = fs
      .readFileSync(new URL('./check-env-gated-tests.mjs', import.meta.url), 'utf8')
      .replaceAll('fs.statSync(path.join(this.root, file)).isFile()', '');
    for (const banned of [
      /\bDate\b/,
      /\bnow\s*\(/,
      /\bperformance\b/,
      /\bhrtime\b/,
      /\buptime\b/,
      /\bTemporal\b/,
      /\bIntl\b/,
      /(?:m|c|a|birth)time(?:Ms|Ns)?\b/,
      /\b[lf]?stat(?:Sync)?\b/,
      /\bStats\b/,
      /\butimes(?:Sync)?\b/,
    ])
      assert.doesNotMatch(source, banned);
  });
});

describe('the closed sets in the guard', () => {
  it('pins FROZEN_PENDING_CI: a pair can only be removed, and removing one changes this test too', () => {
    assert.deepEqual(FROZEN_PENDING_CI, PINNED_PENDING_CI);
  });

  it('pins FROZEN_UNCLASSIFIED, each entry with a one-line reason', () => {
    assert.deepEqual(
      Object.fromEntries(Object.entries(FROZEN_UNCLASSIFIED).map(([file, e]) => [file, e.sites])),
      PINNED_UNCLASSIFIED_SITES,
    );
    for (const entry of Object.values(FROZEN_UNCLASSIFIED)) {
      assert.equal(typeof entry.reason, 'string');
      assert.ok(entry.reason.length >= 30 && !entry.reason.includes('\n'));
    }
  });

  it('flags a frozen pair CI now satisfies as stale', () => {
    const result = run(fixture({ ci: SET_STEP }), {
      frozenPendingCi: { FAKE_FLAG: ['apps/web/live.test.ts'] },
    });
    assert.ok(
      result.problems.some((p) =>
        /FROZEN_PENDING_CI: stale, apps\/web\/live\.test\.ts \(FAKE_FLAG\)/.test(p),
      ),
    );
  });

  it('fails a new unclassified gate, accepts a frozen one and flags a stale one', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
const ready = await Promise.resolve(process.env.FAKE_FLAG);
describe.skipIf(!ready)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    const fresh = run(fixture({ files }));
    assert.ok(fresh.problems.some((p) => /a new gate the guard cannot classify/.test(p)));
    const entry = { sites: 1, reason: 'an awaited value in a fixture' };
    const frozen = run(fixture({ files }), {
      frozenUnclassified: { 'apps/web/live.test.ts': entry },
    });
    assert.deepEqual(frozen.problems, []);
    const stale = run(fixture(), { frozenUnclassified: { 'apps/web/live.test.ts': entry } });
    assert.ok(stale.problems.some((p) => /FROZEN_UNCLASSIFIED: stale/.test(p)));
  });

  it('flags a frozen unclassified count that is higher than the file now holds', () => {
    const files = {
      'apps/web/live.test.ts': `import { describe, it } from 'vitest';
const ready = await Promise.resolve(process.env.FAKE_FLAG);
describe.skipIf(!ready)('live', () => { it('runs', () => {}); }); // llm-guardrail-allow: fixture source the env gate guard parses
`,
    };
    const result = run(fixture({ files }), {
      frozenUnclassified: { 'apps/web/live.test.ts': { sites: 2, reason: 'two awaited values' } },
    });
    assert.ok(
      result.problems.some((p) =>
        /FROZEN_UNCLASSIFIED: stale, apps\/web\/live\.test\.ts now has 1 unclassified site\(s\), not 2/.test(
          p,
        ),
      ),
      result.problems.join('\n'),
    );
  });

  it('flags a frozen pair that is now declared local-only as stale', () => {
    const localOnly = {
      kind: 'local-only',
      variables: ['FAKE_FLAG'],
      files: ['apps/web/live.test.ts'],
      reason: 'Needs a real third-party account key that no workflow holds for this fixture.',
    };
    const result = run(fixture(), {
      declarations: declare([localOnly]),
      frozenPendingCi: { FAKE_FLAG: ['apps/web/live.test.ts'] },
    });
    assert.ok(
      result.problems.some((p) =>
        /FROZEN_PENDING_CI: stale, apps\/web\/live\.test\.ts \(FAKE_FLAG\) is declared local-only now/.test(
          p,
        ),
      ),
      result.problems.join('\n'),
    );
  });
});

describe('declaration checks', () => {
  const localOnly = {
    kind: 'local-only',
    variables: ['FAKE_FLAG'],
    files: ['apps/web/*.test.ts'],
    reason: 'Needs a real third-party account key that no workflow holds for this fixture.',
  };

  it('fails an unknown kind and a reason padded out with spaces', () => {
    const result = run(fixture(), { declarations: declare([{ ...localOnly, kind: 'local' }]) });
    assert.ok(result.problems.some((p) => /kind must be local-only or pending-ci/.test(p)));
    const padded = run(fixture(), {
      declarations: declare([{ ...localOnly, reason: `local${' '.repeat(60)}only` }]),
    });
    assert.ok(padded.problems.some((p) => /needs a reason/.test(p)));
  });

  it('refuses a new pending-ci pair without calling the entry stale', () => {
    const pending = {
      ...localOnly,
      kind: 'pending-ci',
      row: PENDING_CI_ROW,
      reason: 'Needs only an opt-in flag in the step that runs it; not wired yet in this fixture.',
    };
    const result = run(fixture(), { declarations: declare([pending]), frozenPendingCi: {} });
    assert.ok(result.problems.some((p) => /is a new pair/.test(p)));
    assert.ok(!result.problems.some((p) => /stale/.test(p)), result.problems.join('\n'));
  });

  it('fails any key beyond the five an entry carries, so no entry can hold an expiry', () => {
    for (const key of [
      'until',
      'expiresAt',
      'expiry',
      'removeBy',
      'sunset',
      'target',
      'revisit',
      'due',
      'note',
      'owner',
    ]) {
      const result = run(fixture(), { declarations: declare([{ ...localOnly, [key]: 'soon' }]) });
      assert.ok(
        result.problems.some((p) =>
          p.includes(`key "${key}" is not one of kind, row, variables, files, reason`),
        ),
        key,
      );
    }
    const result = run(fixture(), {
      declarations: declare([{ ...localOnly, row: 'FIXTURE-ROW-01' }]),
    });
    assert.deepEqual(result.problems, []);
  });

  it('never scans reason prose for dates; the key whitelist is what keeps dates out', () => {
    const reason = `${localOnly.reason} Revisit on 2027-01-31, by the end of the month.`;
    const result = run(fixture(), { declarations: declare([{ ...localOnly, reason }]) });
    assert.deepEqual(result.problems, []);
  });

  it('needs a reason of at least 40 characters once whitespace is collapsed', () => {
    const reasonOf = (reason) =>
      run(fixture(), { declarations: declare([{ ...localOnly, reason }]) }).problems.some((p) =>
        /needs a reason/.test(p),
      );
    assert.equal(reasonOf('x'.repeat(39)), true);
    assert.equal(reasonOf('x'.repeat(40)), false);
    assert.equal(reasonOf(`  ${'x'.repeat(20)}     ${'x'.repeat(18)}  `), true);
    assert.equal(reasonOf(42), true);
  });

  it('fails a top-level key other than _description and entries, naming those two', () => {
    const extra = { ...declare([localOnly]) };
    extra.raw = JSON.stringify({ entries: [localOnly], meta: { note: 'x' } });
    const result = run(fixture(), { declarations: extra });
    assert.ok(
      result.problems.some((p) => p.includes('key "meta" is not one of _description, entries')),
      result.problems.join('\n'),
    );
    const dated = { ...declare([localOnly]) };
    dated.raw = JSON.stringify({ entries: [localOnly], expiresAt: 'x' });
    const date = run(fixture(), { declarations: dated });
    assert.ok(
      date.problems.some((p) => p.includes('key "expiresAt" is not one of _description, entries')),
    );
  });
});
