import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  GUARD_MODULE,
  REPO_ROOT,
  RENDERER_DIR,
  checkDesktopLocalEgress,
  unguardedCalls,
} from './check-desktop-local-egress.mjs';

const roots = [];

function fixture(files = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'agi-local-egress-'));
  roots.push(root);
  mkdirSync(path.join(root, RENDERER_DIR, 'lib'), { recursive: true });
  cpSync(path.join(REPO_ROOT, GUARD_MODULE), path.join(root, GUARD_MODULE));
  writeFileSync(
    path.join(root, RENDERER_DIR, 'placeholder.ts'),
    'export const nothing = 1;\n',
    'utf8',
  );
  for (const [name, source] of Object.entries(files)) {
    const destination = path.join(root, RENDERER_DIR, name);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, source, 'utf8');
  }
  return root;
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('the repository as it stands passes', () => {
  assert.deepEqual(checkDesktopLocalEgress(), []);
});

test('a module that goes through the chokepoint passes', () => {
  const root = fixture({
    'features/models.ts': `
import { guardedFetch } from '../lib/egressGuard';
export async function probe(baseUrl: string) {
  return guardedFetch(\`\${baseUrl}/models\`);
}
`,
  });
  assert.deepEqual(checkDesktopLocalEgress(root), []);
});

test('a module that calls fetch directly fails, and is named with its line', () => {
  const root = fixture({
    'features/models.ts': `
export async function probe(baseUrl: string) {
  return fetch(\`\${baseUrl}/models\`);
}
`,
  });
  const failures = checkDesktopLocalEgress(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /features\/models\.ts:3/);
  assert.match(failures[0], /guardedFetch/);
});

test('a host that arrived in a variable is caught, which the eslint rule cannot see', () => {
  const root = fixture({
    'features/models.ts': `
export async function probe(endpoint: string) {
  const target = endpoint;
  return fetch(target, { method: 'GET' });
}
`,
  });
  assert.equal(checkDesktopLocalEgress(root).length, 1);
});

test('declaring or implementing a fetch member is not a call', () => {
  const source = `
export interface Context {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}
export function make(): Context {
  return {
    fetch(input, init) {
      return bound(input, init);
    },
  };
}
`;
  assert.deepEqual(unguardedCalls(source, 'apps/desktop/src/services/context.ts'), []);
});

test('a method call on some other object is not the global fetch', () => {
  const source =
    'export function load(client: { fetch(url: string): void }) {\n  client.fetch(url);\n}\n';
  assert.deepEqual(unguardedCalls(source, 'apps/desktop/src/features/load.ts'), []);
});

test('a bare fetch statement is still a call', () => {
  const source = 'export function ping(url: string) {\n  fetch(url);\n}\n';
  assert.equal(unguardedCalls(source, 'apps/desktop/src/features/ping.ts').length, 1);
});

test('the chokepoint itself is the one place allowed to dial', () => {
  assert.deepEqual(unguardedCalls('return fetch(input, init);\n', GUARD_MODULE), []);
});

test('a chokepoint that stops classifying the destination fails', () => {
  const root = fixture();
  writeFileSync(
    path.join(root, GUARD_MODULE),
    "import { isPrivateTrustBoundary } from '../stores/privacyBoundary';\nexport async function guardedFetch(input: RequestInfo) {\n  isPrivateTrustBoundary();\n  return fetch(input);\n}\n",
    'utf8',
  );
  const failures = checkDesktopLocalEgress(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /classifies the destination/);
});

test('a chokepoint that stops reading the trust boundary fails', () => {
  const root = fixture();
  writeFileSync(
    path.join(root, GUARD_MODULE),
    "import { isOurCloudHost } from '@agiworkforce/trust-boundaries';\nexport async function guardedFetch(input: RequestInfo) {\n  isOurCloudHost('example.com');\n  return fetch(input);\n}\n",
    'utf8',
  );
  const failures = checkDesktopLocalEgress(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /trust boundary/);
});

test('the global fetch reached as a member or through an alias is a direct call too (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const body of [
    'return globalThis.fetch(endpoint);',
    'return window.fetch(endpoint);',
    'const send = fetch;\n  return send(endpoint);',
    'const { fetch: send } = globalThis;\n  return send(endpoint);',
    'const send = window.fetch.bind(window);\n  return send(endpoint);',
  ]) {
    const root = fixture({
      'features/models.ts': `export async function probe(endpoint: string) {\n  ${body}\n}\n`,
    });
    const failures = checkDesktopLocalEgress(root);
    assert.equal(failures.length, 1, body);
    assert.match(failures[0], /features\/models\.ts:\d+: calls fetch\(\) directly/);
  }
});

test('a chokepoint whose policy is only written in a comment fails (AUDIT-DESKTOP-EGRESS-TEXT-POLICY-01)', () => {
  const root = fixture();
  writeFileSync(
    path.join(root, GUARD_MODULE),
    '// isOurCloudHost(host) and isPrivateTrustBoundary() decide this upstream.\nexport async function guardedFetch(input: RequestInfo) {\n  return fetch(input);\n}\n',
    'utf8',
  );
  const failures = checkDesktopLocalEgress(root);
  assert.equal(failures.length, 2);
  assert.match(failures.join('\n'), /classifies the destination/);
  assert.match(failures.join('\n'), /trust boundary/);
});

test('a chokepoint that decides only after it has dialled fails', () => {
  const root = fixture();
  writeFileSync(
    path.join(root, GUARD_MODULE),
    "import { isPrivateTrustBoundary } from '../stores/privacyBoundary';\nimport { isOurCloudHost } from '@agiworkforce/trust-boundaries';\nexport async function guardedFetch(input: RequestInfo) {\n  const response = await fetch(input);\n  isPrivateTrustBoundary();\n  isOurCloudHost('example.com');\n  return response;\n}\n",
    'utf8',
  );
  assert.equal(checkDesktopLocalEgress(root).length, 2);
});

test('a local stand-in with the classifier name decides nothing', () => {
  const root = fixture();
  writeFileSync(
    path.join(root, GUARD_MODULE),
    "import { isPrivateTrustBoundary } from '../stores/privacyBoundary';\nfunction isOurCloudHost(_host: string) {\n  return false;\n}\nexport async function guardedFetch(input: RequestInfo) {\n  if (isPrivateTrustBoundary() && isOurCloudHost(String(input))) throw new Error('blocked');\n  return fetch(input);\n}\n",
    'utf8',
  );
  const failures = checkDesktopLocalEgress(root);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /classifies the destination/);
});

test('a parameter that defaults to the global fetch dials it', () => {
  assert.equal(
    unguardedCalls(
      'export async function probe(endpoint: string, send = globalThis.fetch) {\n  return send(endpoint);\n}\n',
      'apps/desktop/src/features/probe.ts',
    ).length,
    1,
  );
});

test('a name bound to the global fetch dials it, whatever the binding looks like (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const source of [
    'const fetchImpl = fetch;\nexport const probe = (u: string) => fetchImpl(u);\n',
    'export const probe = (u: string, fetchImpl = fetch) => fetchImpl(u);\n',
    'const a = fetch;\nconst b = a;\nexport const probe = (u: string) => b(u);\n',
    'export const probe = (u: string) => fetch.apply(globalThis, [u]);\n',
    "export const probe = (u: string) => globalThis['fetch'](u);\n",
    'export const probe = (u: string) => fetch.bind(globalThis)(u);\n',
  ]) {
    assert.equal(unguardedCalls(source, 'apps/desktop/src/features/probe.ts').length, 1, source);
  }
});

test('an injected fetchImpl that is not bound to the global fetch is not a direct dial', () => {
  assert.equal(
    unguardedCalls(
      'export const probe = (u: string, fetchImpl: (u: string) => Promise<Response>) => fetchImpl(u);\n',
      'apps/desktop/src/features/probe.ts',
    ).length,
    0,
  );
});
