import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { makeTempDir } from './lib/test-temp-dir.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(repoRoot, 'scripts/check-css-tokens.mjs');
const REFERENCE = 'export const P = () => <i style={{ color: "var(--ghost)" }} />;\n';
const MISSING =
  /apps\/web\/app\/page\.tsx:1 references --ghost, which no stylesheet loaded by web defines/;

/**
 * A git checkout with the web surface's token sheet and one page that reads --ghost. The guard
 * also reports the other surfaces' absent sheets and the ladder owners this fixture leaves out;
 * the assertions read only the --ghost line, and a control without a definition proves the line
 * is produced at all.
 */
function runGuard({ globals = ':root { --real: red; }\n', files = {} } = {}) {
  const root = makeTempDir('agi-css-tokens-');
  const write = (relative, content) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), content);
  };
  write('apps/web/app/globals.css', globals);
  write('packages/ui/design-tokens/src/tailwind.css', '');
  write('apps/web/app/page.tsx', REFERENCE);
  for (const [relative, content] of Object.entries(files)) write(relative, content);
  execFileSync('git', ['init', '-q'], { cwd: root });
  const result = spawnSync(process.execPath, [guard], { cwd: root, encoding: 'utf8' });
  return `${result.stdout}${result.stderr}`;
}

test('a reference no stylesheet or script defines is reported', () => {
  assert.match(runGuard(), MISSING);
});

test('a module may read a token its own folder declares, and no other', () => {
  const part = '.part {\n  color: var(--tone);\n}\n';
  const whole = '.whole {\n  --tone: red;\n}\n';
  const unknown = /part\.module\.css:2 references --tone/;
  assert.doesNotMatch(
    runGuard({
      files: {
        'apps/web/ui/card/part.module.css': part,
        'apps/web/ui/card/card.module.css': whole,
      },
    }),
    unknown,
  );
  assert.match(
    runGuard({
      files: {
        'apps/web/ui/card/part.module.css': part,
        'apps/web/ui/list/list.module.css': whole,
      },
    }),
    unknown,
  );
});

test('a commented-out setProperty does not define a token (AUDIT-CSS-COMMENTED-RUNTIME-TOKEN-01)', () => {
  for (const source of [
    "// document.documentElement.style.setProperty('--ghost', 'red');\nexport {};\n",
    "/* document.documentElement.style.setProperty('--ghost', 'red'); */\nexport {};\n",
    "export const note = \"style.setProperty('--ghost', 'red')\";\n",
  ]) {
    assert.match(runGuard({ files: { 'apps/web/app/theme.ts': source } }), MISSING, source);
  }
});

test('a quoted key inside a comment or a string does not define a token', () => {
  for (const source of [
    "// const style = { '--ghost': 'red' };\nexport {};\n",
    "export const text = \"{ '--ghost': 'red' }\";\n",
  ]) {
    assert.match(runGuard({ files: { 'apps/web/app/theme.ts': source } }), MISSING, source);
  }
});

test('a declaration that exists only in a stylesheet comment does not define a token', () => {
  assert.match(runGuard({ globals: ':root { --real: red; /* --ghost: red; */ }\n' }), MISSING);
});

test('an executed setProperty, a style key or a live declaration defines the token', () => {
  for (const options of [
    {
      files: {
        'apps/web/app/theme.ts':
          "export const apply = (el: HTMLElement) => el.style.setProperty('--ghost', 'red');\n",
      },
    },
    { files: { 'apps/web/app/theme.ts': "export const style = { '--ghost': 'red' };\n" } },
    { globals: ':root { --real: red; --ghost: red; }\n' },
  ]) {
    const out = runGuard(options);
    assert.match(out, /CSS token check FAILED/, 'the guard ran to its report');
    assert.doesNotMatch(out, /references --ghost/, JSON.stringify(options));
  }
});
