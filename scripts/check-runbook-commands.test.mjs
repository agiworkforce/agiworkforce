import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  readRunbookReferences,
  resolveCommandTarget,
  runRunbookCommandsCheck,
} from './check-runbook-commands.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const RUNBOOK = `# Restore drill

Status: Current
Owner: Platform lead
Last updated: 2026-09-20

The drill runs \`scripts/db-restore-drill.mjs\` and reads
\`AGI_RESTORE_DRILL_SOURCE_URL\` from the environment.

\`\`\`bash
node scripts/db-restore-drill.mjs
pnpm check:restore
gh workflow run db-restore-drill.yml
\`\`\`

The workflow lives at \`.github/workflows/db-restore-drill.yml\`.
`;

function makeRoot(mutate = () => {}) {
  const root = makeTempDir('runbook-commands-');
  const write = (relative, contents) => {
    fs.mkdirSync(path.join(root, path.dirname(relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), contents);
  };
  const state = { runbook: RUNBOOK, keepSources: true };
  mutate(state, write);
  write('docs/runbooks/database-restore-drill.md', state.runbook);
  if (state.keepSources) {
    write('scripts/db-restore-drill.mjs', 'export default 1;\n');
    write('.github/workflows/db-restore-drill.yml', 'name: drill\n');
    write(
      'apps/web/lib/restore.ts',
      "export const url = process.env['AGI_RESTORE_DRILL_SOURCE_URL'];\n",
    );
    write(
      'package.json',
      JSON.stringify({ name: 'root', scripts: { 'check:restore': 'node scripts/x.mjs' } }),
    );
  }
  return root;
}

function failuresFor(mutate) {
  return runRunbookCommandsCheck(makeRoot(mutate));
}

test('a runbook whose commands, paths and settings all exist passes', () => {
  assert.deepEqual(
    failuresFor(() => {}),
    [],
  );
});

test('the reader separates fenced commands from backticked prose tokens', () => {
  const { commands, tokens } = readRunbookReferences(RUNBOOK);
  assert.deepEqual(commands, [
    'node scripts/db-restore-drill.mjs',
    'pnpm check:restore',
    'gh workflow run db-restore-drill.yml',
  ]);
  assert.ok(tokens.includes('scripts/db-restore-drill.mjs'));
  assert.ok(tokens.includes('AGI_RESTORE_DRILL_SOURCE_URL'));
});

test('the reader joins a command continued across a backslash', () => {
  const { commands } = readRunbookReferences(
    '```bash\nnode scripts/x.mjs \\\n  --flag value\n```\n',
  );
  assert.deepEqual(commands, ['node scripts/x.mjs --flag value']);
});

test('a command resolves to the file, script or workflow it runs', () => {
  assert.deepEqual(resolveCommandTarget('node scripts/x.mjs'), {
    kind: 'file',
    value: 'scripts/x.mjs',
  });
  assert.deepEqual(resolveCommandTarget('pnpm --filter @agiworkforce/web test'), {
    kind: 'script',
    value: 'test',
    filter: '@agiworkforce/web',
  });
  assert.deepEqual(resolveCommandTarget('gh workflow run drill.yml'), {
    kind: 'workflow',
    value: 'drill.yml',
  });
  assert.equal(resolveCommandTarget('psql "$AGI_DATABASE_URL"'), null);
  assert.equal(resolveCommandTarget('node scripts/<name>.mjs'), null);
});

test('a script a runbook tells an operator to run but that no longer exists fails', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      'node scripts/db-restore-drill.mjs',
      'node scripts/db-restore-drill-renamed.mjs',
    );
  });
  assert.ok(
    failures.some((failure) =>
      failure.includes('scripts/db-restore-drill-renamed.mjs does not exist'),
    ),
    failures.join('\n'),
  );
});

test('a package script a runbook names but the manifest does not define fails', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace('pnpm check:restore', 'pnpm check:nothing');
  });
  assert.ok(
    failures.some((failure) => failure.includes('names script "check:nothing"')),
    failures.join('\n'),
  );
});

test('a pnpm built-in that runs no script is not looked up as one', () => {
  assert.equal(resolveCommandTarget('pnpm install --frozen-lockfile'), null);
  assert.equal(resolveCommandTarget('pnpm --filter @agiworkforce/web add zod'), null);
  assert.deepEqual(resolveCommandTarget('pnpm run install'), {
    kind: 'script',
    value: 'install',
    filter: null,
  });
  assert.deepEqual(
    failuresFor((state) => {
      state.runbook = state.runbook.replace(
        'pnpm check:restore',
        'pnpm check:restore\npnpm install --frozen-lockfile',
      );
    }),
    [],
  );
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace('pnpm check:restore', 'pnpm run install');
  });
  assert.ok(
    failures.some((failure) => failure.includes('names script "install"')),
    failures.join('\n'),
  );
});

test('a --filter target is found by the manifest name, not by its directory', () => {
  const withWorkspace = (command) => (state, write) => {
    state.runbook = state.runbook.replace('pnpm check:restore', command);
    write('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n  - 'packages/*/*'\n");
    write(
      'apps/extension-vscode/package.json',
      JSON.stringify({ name: 'agi-workforce', scripts: { test: 'vitest run' } }),
    );
    write(
      'packages/ai/routing/package.json',
      JSON.stringify({ name: '@agiworkforce/routing', scripts: { build: 'tsc' } }),
    );
  };

  assert.deepEqual(failuresFor(withWorkspace('pnpm --filter agi-workforce test')), []);
  assert.deepEqual(failuresFor(withWorkspace('pnpm --filter @agiworkforce/routing build')), []);

  const missingScript = failuresFor(withWorkspace('pnpm --filter agi-workforce package'));
  assert.ok(
    missingScript.some(
      (failure) =>
        failure.includes('names script "package"') &&
        failure.includes('apps/extension-vscode/package.json'),
    ),
    missingScript.join('\n'),
  );

  const unknown = failuresFor(withWorkspace('pnpm --filter extension-vscode test'));
  assert.ok(
    unknown.some((failure) => failure.includes('names package "extension-vscode"')),
    unknown.join('\n'),
  );
});

test('a workflow a runbook names but .github/workflows does not hold fails', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      'gh workflow run db-restore-drill.yml',
      'gh workflow run gone.yml',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('names workflow "gone.yml"')),
    failures.join('\n'),
  );
});

test('a backticked path in the prose that does not exist fails', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      '`.github/workflows/db-restore-drill.yml`',
      '`.github/workflows/never-written.yml`',
    );
  });
  assert.ok(
    failures.some((failure) =>
      failure.includes('points at .github/workflows/never-written.yml, which does not exist'),
    ),
    failures.join('\n'),
  );
});

test('a setting a runbook names but nothing in the tree reads fails', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      'AGI_RESTORE_DRILL_SOURCE_URL',
      'AGI_RESTORE_DRILL_RENAMED_URL',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('name setting AGI_RESTORE_DRILL_RENAMED_URL')),
    failures.join('\n'),
  );
});

test('ignored worktrees cannot satisfy a runbook setting', () => {
  const root = makeRoot((state) => {
    state.runbook = state.runbook.replaceAll(
      'AGI_RESTORE_DRILL_SOURCE_URL',
      'AGI_RESTORE_DRILL_IGNORED_URL',
    );
  });
  execFileSync('git', ['init', '-q'], { cwd: root });
  fs.writeFileSync(path.join(root, '.gitignore'), '.worktrees/\n');
  fs.mkdirSync(path.join(root, '.worktrees'), { recursive: true });
  fs.writeFileSync(path.join(root, '.worktrees', 'ignored.ts'), 'AGI_RESTORE_DRILL_IGNORED_URL\n');
  const failures = runRunbookCommandsCheck(root);
  assert.ok(failures.some((failure) => failure.includes('AGI_RESTORE_DRILL_IGNORED_URL')));
});

test('a file git ignores cannot satisfy a runbook path or command', () => {
  const root = makeRoot((state) => {
    state.runbook = state.runbook
      .replace('`scripts/db-restore-drill.mjs`', '`apps/web/.env.local`')
      .replace('node scripts/db-restore-drill.mjs', 'node scripts/local-only.mjs');
  });
  execFileSync('git', ['init', '-q'], { cwd: root });
  fs.writeFileSync(path.join(root, '.gitignore'), '.env.local\nscripts/local-only.mjs\n');
  fs.writeFileSync(path.join(root, 'apps/web/.env.local'), 'SECRET=1\n');
  fs.writeFileSync(path.join(root, 'scripts/local-only.mjs'), 'export default 1;\n');
  assert.deepEqual(runRunbookCommandsCheck(root), [
    'docs/runbooks/database-restore-drill.md: tells an operator to run "node scripts/local-only.mjs" but scripts/local-only.mjs is ignored by git, so a fresh clone does not have it',
    'docs/runbooks/database-restore-drill.md: points at apps/web/.env.local, which is ignored by git, so a fresh clone does not have it',
  ]);
});

test('a glob that only ignored files match points at nothing', () => {
  const root = makeRoot((state) => {
    state.runbook = state.runbook.replace('`scripts/db-restore-drill.mjs`', '`apps/web/.env.*`');
  });
  execFileSync('git', ['init', '-q'], { cwd: root });
  fs.writeFileSync(path.join(root, '.gitignore'), '.env.local\n');
  fs.writeFileSync(path.join(root, 'apps/web/.env.local'), 'SECRET=1\n');
  assert.deepEqual(runRunbookCommandsCheck(root), [
    'docs/runbooks/database-restore-drill.md: points at apps/web/.env.*, which does not exist',
  ]);
  fs.writeFileSync(path.join(root, 'apps/web/.env.example'), 'SECRET=\n');
  assert.deepEqual(runRunbookCommandsCheck(root), []);
});

test('an untracked file git does not ignore still satisfies a runbook path', () => {
  const root = makeRoot(() => {});
  execFileSync('git', ['init', '-q'], { cwd: root });
  assert.deepEqual(runRunbookCommandsCheck(root), []);
});

test('a runbook missing one of its three headers fails', () => {
  for (const header of ['Status: Current', 'Owner: Platform lead', 'Last updated: 2026-09-20']) {
    const failures = failuresFor((state) => {
      state.runbook = state.runbook.replace(`${header}\n`, '');
    });
    assert.ok(
      failures.some((failure) => failure.includes('header')),
      `${header}: ${failures.join('\n')}`,
    );
  }
});

test('a path with a line range is checked without the range', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      '`scripts/db-restore-drill.mjs`',
      '`scripts/db-restore-drill.mjs:12-18`',
    );
  });
  assert.deepEqual(failures, []);
});

test('the repository runbooks pass the real check', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  assert.deepEqual(runRunbookCommandsCheck(root), []);
});

test('an unmatched glob fails even when its parent directory exists (AUDIT-RUNBOOK-GLOB-PARENT-CREDIT-01)', () => {
  const failures = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      '`scripts/db-restore-drill.mjs`',
      '`scripts/db-restore-drill.mjs` and `scripts/missing-*.mjs`',
    );
  });
  assert.ok(
    failures.some((failure) => failure.includes('points at scripts/missing-*.mjs')),
    failures.join('\n'),
  );
});

test('a glob passes only when an entry on disk matches it, and brackets stay literal', () => {
  assert.deepEqual(
    failuresFor((state, write) => {
      state.runbook = state.runbook.replace(
        '`scripts/db-restore-drill.mjs`',
        '`scripts/db-restore-*.mjs`, `apps/web/app/api/[id]/*` and `apps/**/restore.ts`',
      );
      write('apps/web/app/api/[id]/route.ts', 'export {};\n');
    }),
    [],
  );
  const bracket = failuresFor((state, write) => {
    state.runbook = state.runbook.replace(
      '`scripts/db-restore-drill.mjs`',
      '`apps/web/app/api/[id]/*`',
    );
    write('apps/web/app/api/i/route.ts', 'export {};\n');
  });
  assert.ok(
    bracket.some((failure) => failure.includes('points at apps/web/app/api/[id]/*')),
    bracket.join('\n'),
  );
  const missingDeep = failuresFor((state) => {
    state.runbook = state.runbook.replace(
      '`scripts/db-restore-drill.mjs`',
      '`apps/**/never-written.ts`',
    );
  });
  assert.ok(
    missingDeep.some((failure) => failure.includes('points at apps/**/never-written.ts')),
    missingDeep.join('\n'),
  );
});

test('an inherited object member is not a package script (AUDIT-RUNBOOK-INHERITED-SCRIPT-CREDIT-01)', () => {
  for (const name of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
    const failures = failuresFor((state) => {
      state.runbook = state.runbook.replace('pnpm check:restore', `pnpm run ${name}`);
    });
    assert.ok(
      failures.some((failure) => failure.includes(`names script "${name}"`)),
      `${name}: ${failures.join('\n')}`,
    );
  }
});

test('a manifest script whose value is not a command string is not a script', () => {
  const root = makeRoot();
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ name: 'root', scripts: { 'check:restore': { run: 'x' } } }),
  );
  const failures = runRunbookCommandsCheck(root);
  assert.ok(
    failures.some((failure) => failure.includes('names script "check:restore"')),
    failures.join('\n'),
  );
});
