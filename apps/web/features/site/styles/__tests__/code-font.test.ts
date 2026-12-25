import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const WEB_ROOT = resolve(__dirname, '../../../..');
const SETS_CODE_FACE = /font(?:-family)?:[^;]*var\(--(?:s-code|font-mona-mono)\b/u;

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : stylesheets(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

describe('the code face', () => {
  const rules = ['app', 'features/site']
    .flatMap((root) => stylesheets(join(WEB_ROOT, root)))
    .flatMap((path) =>
      Array.from(readFileSync(path, 'utf8').matchAll(/([^{}]*)\{([^{}]*)\}/gu), (match) => ({
        at: `${relative(WEB_ROOT, path)} ${(match[1] ?? '').trim().split('\n').at(-1)}`,
        body: match[2] ?? '',
      })),
    )
    .filter((rule) => SETS_CODE_FACE.test(rule.body));

  it('is set by the public site', () => {
    expect(rules.length).toBeGreaterThan(40);
  });

  it('is the default for code, so a page that says nothing about it still has it', () => {
    const base = readFileSync(join(WEB_ROOT, 'features/site/styles/base.css'), 'utf8');
    expect(base).toMatch(
      /^:where\(\[data-site\]\) :is\(code, pre, samp\)[^{]*\{[^}]*font-family: var\(--s-code\);/mu,
    );
  });

  it('is not overruled by the alternates the app turns on for its own face', () => {
    const base = readFileSync(join(WEB_ROOT, 'features/site/styles/base.css'), 'utf8');
    expect(base).toMatch(/^\[data-site\] \{[^}]*font-feature-settings: normal;/mu);
  });

  it('never joins the dashes of a command', () => {
    expect(
      rules.filter((rule) => !/font-variant-ligatures: none/u.test(rule.body)).map((r) => r.at),
    ).toEqual([]);
  });
});
