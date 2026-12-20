import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { checkMobileHygiene, hasDirectIo } from './check-mobile-hygiene.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const SCREEN = 'apps/mobile/src/features/notes/components/NoteList.tsx';

function tree(files) {
  const root = makeTempDir('mobile-hygiene-');
  const all = { 'apps/mobile/src/features/notes/index.ts': 'export {};\n', ...files };
  for (const [relative, source] of Object.entries(all)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
  return root;
}

function screenFetching(body) {
  return `export function NoteList() {\n  async function load(url: string) {\n    ${body}\n  }\n  return null;\n}\n`;
}

test('a UI file that only orchestrates passes', () => {
  const root = tree({ [SCREEN]: 'export function NoteList() {\n  return null;\n}\n' });
  assert.deepEqual(checkMobileHygiene(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a UI file that calls fetch itself fails', () => {
  const root = tree({ [SCREEN]: screenFetching('return fetch(url);') });
  const errors = checkMobileHygiene(root);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /NoteList\.tsx performs direct network\/auth\/client I\/O in a UI file/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a fetch alias or member in a UI file is the same direct call (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const body of [
    'const send = fetch;\n    return send(url);',
    'const { fetch: send } = globalThis;\n    return send(url);',
    'return globalThis.fetch(url);',
    'const send = globalThis.fetch.bind(globalThis);\n    return send(url);',
    'const a = fetch;\n    const b = a;\n    return b(url);',
    'return fetch.apply(globalThis, [url]);',
    "return globalThis['fetch'](url);",
  ]) {
    const root = tree({ [SCREEN]: screenFetching(body) });
    const errors = checkMobileHygiene(root);
    assert.equal(errors.length, 1, body);
    assert.match(errors[0], /direct network\/auth\/client I\/O/);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the same alias outside a UI file is a service, not a screen', () => {
  const root = tree({
    'apps/mobile/src/features/notes/services/notes.ts':
      'const send = fetch;\nexport const load = (url: string) => send(url);\n',
  });
  assert.deepEqual(checkMobileHygiene(root), []);
  fs.rmSync(root, { recursive: true, force: true });
});

test('naming the fetch type is not a call', () => {
  assert.equal(hasDirectIo('type Fetch = typeof globalThis.fetch;\nexport const x = 1;\n'), false);
});

test('this repository passes', () => {
  assert.deepEqual(checkMobileHygiene(process.cwd()), []);
});
