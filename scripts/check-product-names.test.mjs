import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  MANIFEST_FIELDS,
  REGISTRY_PATH,
  readCopyrightName,
  readRegistry,
  runProductNamesCheck,
} from './check-product-names.mjs';
import { makeTempDir } from './lib/test-temp-dir.mjs';

const NAMES = {
  chat: 'AGI Chat',
  mobile: 'AGI Mobile',
  desktop: 'AGI Desktop',
  cli: 'AGI CLI',
  extension: 'AGI Extension',
  code: 'AGI Code',
  work: 'AGI Work',
};

const COPYRIGHT_NAME = 'AGI';

function registrySource(names) {
  return `export const PRODUCT_COPYRIGHT_NAME = '${COPYRIGHT_NAME}';\n\nexport const PRODUCT_NAMES = {\n${Object.entries(
    names,
  )
    .map(([key, value]) => `  ${key}: '${value}',`)
    .join('\n')}\n} as const;\n`;
}

function fixture({ desktop = NAMES.desktop, source = '', names = NAMES } = {}) {
  const root = makeTempDir('product-names-');
  const write = (relative, contents) => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, relative), contents);
  };
  write(REGISTRY_PATH, registrySource(names));
  write(
    'apps/mobile/app.config.js',
    `const APP_DISPLAY_NAME = '${names.mobile}';\nconst config = {\n  name: 'Mobile',\n};\n`,
  );
  write('apps/desktop/electron-builder.yml', `appId: x\nproductName: ${desktop}\n`);
  write('apps/extension/manifest.json', JSON.stringify({ name: names.extension }));
  write('apps/extension-vscode/package.json', JSON.stringify({ displayName: names.code }));
  write('apps/web/app/page.tsx', source);
  return root;
}

test('reads every product from the registry', () => {
  assert.deepEqual(readRegistry(fixture()), NAMES);
});

test('checks one display field per app that cannot import the registry', () => {
  assert.deepEqual(MANIFEST_FIELDS.map((field) => field.product).sort(), [
    'code',
    'desktop',
    'extension',
    'mobile',
  ]);
});

test('reads the copyright name from the registry', () => {
  assert.equal(readCopyrightName(fixture()), COPYRIGHT_NAME);
});

test('fails when the extension manifest shows the product name without the family name', () => {
  const root = fixture();
  fs.writeFileSync(
    path.join(root, 'apps/extension/manifest.json'),
    JSON.stringify({ name: 'Extension' }),
  );
  assert.deepEqual(runProductNamesCheck(root), [
    'apps/extension/manifest.json: shows "Extension", the registry names this app "AGI Extension"',
  ]);
});

test('holds the mobile display name, not the native project name, to the registry', () => {
  const root = fixture();
  fs.writeFileSync(
    path.join(root, 'apps/mobile/app.config.js'),
    "const APP_DISPLAY_NAME = 'Mobile';\nconst config = {\n  name: 'AGI Mobile',\n};\n",
  );
  assert.deepEqual(runProductNamesCheck(root), [
    'apps/mobile/app.config.js: shows "Mobile", the registry names this app "AGI Mobile"',
  ]);
});

test('passes when every app shows its registry name', () => {
  assert.deepEqual(runProductNamesCheck(fixture()), []);
});

test('fails when an app manifest drifts from the registry', () => {
  const failures = runProductNamesCheck(fixture({ desktop: 'Desktop' }));
  assert.deepEqual(failures, [
    'apps/desktop/electron-builder.yml: shows "Desktop", the registry names this app "AGI Desktop"',
  ]);
});

test('fails when the registry renames an app its manifest still shows by the old name', () => {
  const failures = runProductNamesCheck(
    fixture({ names: { ...NAMES, desktop: 'AGI Studio' }, desktop: NAMES.desktop }),
  );
  assert.deepEqual(failures, [
    'apps/desktop/electron-builder.yml: shows "AGI Desktop", the registry names this app "AGI Studio"',
  ]);
});

test('fails when a manifest has lost its display field', () => {
  const root = fixture();
  fs.writeFileSync(path.join(root, 'apps/extension-vscode/package.json'), JSON.stringify({}));
  assert.deepEqual(runProductNamesCheck(root), [
    'apps/extension-vscode/package.json: shows "null", the registry names this app "AGI Code"',
  ]);
});

test('fails on a retired product spelling in shipped source', () => {
  const failures = runProductNamesCheck(fixture({ source: "const label = 'Open AGI Web';\n" }));
  assert.deepEqual(failures, ['apps/web/app/page.tsx:1: retired product spelling "AGI Web"']);
});

test('fails when shipped source writes the family name twice', () => {
  const failures = runProductNamesCheck(
    fixture({ source: "const label = 'Open AGI AGI Desktop';\n" }),
  );
  assert.deepEqual(failures, [
    'apps/web/app/page.tsx:1: family name written twice "AGI AGI Desktop"',
  ]);
});

test('fails when source puts the family name in front of a registry name', () => {
  const composed = [
    'const a = `${PRODUCT_COPYRIGHT_NAME} ${PRODUCT_NAMES.desktop}`;',
    'const b = <h1>{PRODUCT_COPYRIGHT_NAME} {PRODUCT_NAMES.code}</h1>;',
    'const c = `Open AGI ${PRODUCT_NAMES.chat}`;',
    'const d = `Open ${PRODUCT_NAMES.chat} by ${PRODUCT_COPYRIGHT_NAME}`;',
  ].join('\n');
  const failures = runProductNamesCheck(fixture({ source: `${composed}\n` }));
  assert.deepEqual(
    failures.map((failure) => failure.split(':').slice(0, 2).join(':')),
    ['apps/web/app/page.tsx:1', 'apps/web/app/page.tsx:2', 'apps/web/app/page.tsx:3'],
  );
});

test('does not flag a longer word that merely starts with a retired spelling', () => {
  assert.deepEqual(runProductNamesCheck(fixture({ source: "const host = 'AGI Website';\n" })), []);
});
