import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import type { CheckContext } from '../src/check-programs.ts';
import { MOST_TESTS, relatedTests } from '../src/related-tests.ts';
import { openSandbox } from '../src/sandbox.ts';
import { runTests } from '../src/tests.ts';
import { createWorkspace } from '../src/workspace.ts';

import { closeWorlds, createWorld, SEED } from './world.ts';

const REPOSITORY_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const never = new AbortController().signal;

afterEach(closeWorlds);

/** Real test programs, taken from this repository, over a small package. */
async function contextWith(
  files: Record<string, string>,
  program: string,
  from: string,
): Promise<CheckContext> {
  const world = await createWorld(files);
  const { config, source, root, git } = await world.runner();
  const workspace = await createWorkspace(root, 'task', git, never);
  const place = join(workspace.tree, 'node_modules', program);
  mkdirSync(dirname(place), { recursive: true });
  symlinkSync(join(REPOSITORY_ROOT, from, 'node_modules', program), place);
  return {
    workspace,
    // The programs live in this repository, which a sandbox may hide, so there is none here.
    sandbox: await openSandbox(config, { ...source, PATH: '/nonexistent' }, root, never),
    signal: never,
    has: () => Promise.resolve(false),
  };
}

const package_ = (fields: object) => JSON.stringify({ name: 'p', ...fields });
const suite = (imports: string) => ({
  'src/good.test.js': `${imports}test('good', () => { expect([1].length).toBe(1); });\n`,
  'src/bad.test.js': `${imports}test('bad', () => { expect([1].length).toBe(2); });\ntest('fine', () => {});\n`,
  'src/broken.test.js': `${imports}require('./not-there');\n`,
  'src/helper.js': 'module.exports = {};\n',
});

const PROGRAMS = [
  {
    program: 'vitest',
    from: '',
    files: {
      'package.json': package_({ scripts: { test: 'vitest run' } }),
      ...suite("import { expect, test } from 'vitest';\n"),
    },
  },
  {
    program: 'jest',
    from: 'apps/mobile',
    files: { 'package.json': package_({ devDependencies: { jest: '*' }, jest: {} }), ...suite('') },
  },
].filter(({ program, from }) => existsSync(join(REPOSITORY_ROOT, from, 'node_modules', program)));

describe('running test files', () => {
  it.each(PROGRAMS)('names the files that failed under $program', async (setup) => {
    const context = await contextWith(setup.files, setup.program, setup.from);
    const all = ['src/good.test.js', 'src/bad.test.js', 'src/broken.test.js', 'src/helper.js'];
    const report = await runTests(context, all);
    expect(report.state).toBe('failed');
    expect([...report.failedFiles].sort()).toEqual(['src/bad.test.js', 'src/broken.test.js']);
    expect(report.passedFiles).toEqual(['src/good.test.js']);
    expect(report).toMatchObject({ passed: 2, failed: 1 });
    expect(report.commands[0]).toContain('src/bad.test.js');

    expect(await runTests(context, ['src/good.test.js'])).toMatchObject({
      state: 'passed',
      passed: 1,
      failed: 0,
      exitCode: 0,
    });
  });

  it('says what it could not run instead of calling it good', async () => {
    const files = {
      'package.json': package_({ scripts: { test: 'vitest run' } }),
      'src/a.test.js': '',
      'crates/a/Cargo.toml': '[package]\nname = "a"\n',
      'crates/a/src/lib.rs': '',
    };
    const context = await contextWith(files, 'nothing', '');
    const report = await runTests(context, ['src/a.test.js', 'crates/a/src/lib.rs']);
    expect(report.state).toBe('skipped');
    expect(report.notes.join(' ')).toMatch(/vitest is not installed.*has no cargo/);
  });
});

describe('the tests that reach a change', () => {
  const importing = (path: string) => `import x from '${path}';\n`;

  async function related(files: Record<string, string>, changed: string[]) {
    const world = await createWorld({ ...SEED, ...files });
    const { root, git } = await world.runner();
    return relatedTests(await createWorkspace(root, 'task', git, never), changed);
  }

  it('are the changed ones, those that import it and those one module further', async () => {
    const found = await related(
      {
        'apps/web/package.json': '{}',
        'apps/web/lib/price.ts': 'export default 1;\n',
        'apps/web/lib/basket.ts': importing('./price'),
        'apps/web/lib/__tests__/price.test.ts': importing('../price'),
        'apps/web/lib/__tests__/basket.test.ts': importing('@/lib/basket'),
        'apps/web/other/price.ts': 'export default 2;\n',
        'apps/web/other/price.test.ts': importing('./price'),
        'apps/web/e2e/price.spec.ts': importing('../lib/price'),
        'apps/cli/package.json': '{}',
        'apps/cli/price.test.ts': importing('../web/lib/price'),
      },
      ['apps/web/lib/price.ts', 'apps/web/new.test.ts'],
    );
    expect(found).toEqual({
      tests: [
        'apps/web/new.test.ts',
        'apps/web/lib/__tests__/price.test.ts',
        'apps/web/lib/__tests__/basket.test.ts',
      ],
      left: 0,
    });
  });

  it('finds what imports an index by its folder', async () => {
    const found = await related(
      { 'src/cart/index.js': 'export default 1;\n', 'src/a.test.js': importing('./cart') },
      ['src/cart/index.js'],
    );
    expect(found.tests).toEqual(['src/a.test.js']);
  });

  it('stops at a number, and says how many it left', async () => {
    const files = Object.fromEntries(
      Array.from({ length: MOST_TESTS + 3 }, (_, index) => [
        `src/t${index}.test.js`,
        importing('./hub'),
      ]),
    );
    const found = await related({ ...files, 'src/hub.js': 'export default 1;\n' }, ['src/hub.js']);
    expect(found.tests).toHaveLength(MOST_TESTS);
    expect(found.left).toBe(3);
  });
});
