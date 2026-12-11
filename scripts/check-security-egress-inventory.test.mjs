import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { targetIsRepoChosen } from './check-security-egress-inventory.mjs';
import { outboundFetchCalls } from './lib/url-fetch-egress.mjs';
// The census this guard runs on is tested in its own file; no package script runs that file, so
// importing it here has `check:security-egress-inventory` run it with the guard's own tests.
import './lib/url-fetch-egress.test.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(repoRoot, 'scripts/check-security-egress-inventory.mjs');

const SHARED_TRANSPORT = `
import { assertResolvedPublicHostname, pinnedPublicFetch } from '@/lib/egress-policy';

export async function guardedFetch(target, options) {
  const fetchImpl = options.fetchImpl ?? pinnedPublicFetch;
  let current = target;
  for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
    await assertResolvedPublicHostname(current.href);
    const response = await fetchImpl(current.href, { method: 'GET', redirect: 'manual' });
    if (response.status < 300 || response.status >= 400) return { ok: true, response };
    current = new URL(response.headers.get('location'), current);
  }
  return { ok: false };
}
`;

const FETCH_TOOL = `
import { guardedFetch } from '@/lib/url-fetch/guarded-fetch';

export async function executeUrlFetch(args) {
  return guardedFetch(new URL(args.url), { maxRedirects: 5, headers: {} });
}
`;

const SEARCH_TOOL = `
import { guardedFetch } from '@/lib/url-fetch/guarded-fetch';

const VENDOR_ORIGIN = 'https://api.vendor.example';
const VENDOR_SEARCH_URL = \`\${VENDOR_ORIGIN}/search\`;

export async function vendorSearch(request) {
  return fetch(VENDOR_SEARCH_URL, { method: 'POST', body: request.body });
}

export async function fetchPageMetadata(url) {
  return guardedFetch(new URL(url), { maxRedirects: 3, headers: {} });
}
`;

const MCP_POLICY = `
import type { McpEgressPolicy } from '@agiworkforce/mcp';
import { credentialedFetch } from '@/lib/url-fetch/guarded-fetch';
import { assertResolvedPublicHostname } from './egress-policy';

export const MCP_EGRESS_POLICY: McpEgressPolicy = {
  assertAllowedUrl: (url) => assertResolvedPublicHostname(url),
  fetch: (input, init) => credentialedFetch(new URL(String(input)), { redirects: 'same-origin' }),
};
`;

/** The surfaces the guard asserts on every run, so a tree without them is never the subject. */
const BASE_TREE = {
  'apps/web/lib/url-fetch/guarded-fetch.ts': SHARED_TRANSPORT,
  'apps/web/lib/url-fetch/url-fetch-tool.ts': FETCH_TOOL,
  'apps/web/lib/web-search/web-search-tool.ts': SEARCH_TOOL,
  'apps/web/lib/mcp-egress-policy.ts': MCP_POLICY,
};

function withTree(files, run, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'egress-inventory-'));
  try {
    const tree = options.bare ? files : { ...BASE_TREE, ...files };
    for (const [name, contents] of Object.entries(tree)) {
      if (contents === null) continue;
      const full = path.join(root, name);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, contents);
    }
    run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function runGuard(root) {
  try {
    return { code: 0, output: execFileSync('node', [guard, '--root', root], { encoding: 'utf8' }) };
  } catch (error) {
    return { code: error.status, output: `${error.stdout ?? ''}${error.stderr ?? ''}` };
  }
}

test('a fetch to a host that arrived from outside the module fails', () => {
  withTree(
    {
      'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  return fetch(row.endpoint, { method: 'POST' });
}
`,
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /apps\/web\/lib\/notifier\.ts::deliver/);
      assert.match(output, /without resolving the host first/);
    },
  );
});

test('the same fetch passes once the host is resolved in that function', () => {
  withTree(
    {
      'apps/web/lib/notifier.ts': `
import { assertResolvedPublicHostname } from '@/lib/egress-policy';

export async function deliver(row: { endpoint: string }) {
  await assertResolvedPublicHostname(row.endpoint);
  return fetch(row.endpoint, { method: 'POST', redirect: 'manual' });
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('resolving the first hop and then following redirects fails', () => {
  withTree(
    {
      'apps/web/lib/notifier.ts': `
import { assertResolvedPublicHostname } from '@/lib/egress-policy';

export async function deliver(row: { endpoint: string }) {
  await assertResolvedPublicHostname(row.endpoint);
  return fetch(row.endpoint, { method: 'POST' });
}
`,
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /follows redirects/);
    },
  );
});

test('an endpoint constant, an environment variable and a fixed host are the repository own choice', () => {
  withTree(
    {
      'apps/web/lib/vendor.ts': `
const VENDOR = 'https://vendor.example.com';

export async function ping(id: string) {
  await fetch(\`\${VENDOR}/ping\`);
  await fetch(\`https://vendor.example.com/items/\${id}\`);
  return fetch(process.env['VENDOR_URL'] ?? VENDOR);
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('a helper is judged by what this module passes it, not by its parameter', () => {
  withTree(
    {
      'apps/web/lib/reports.ts': `
const BASE = 'https://reports.example.com';

async function readJson(url: string) {
  return fetch(url);
}

export async function load() {
  return readJson(\`\${BASE}/daily\`);
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('a module that admits the URL only through its own allowlist passes', () => {
  withTree(
    {
      'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(url: string) {
  if (!isTrustedReleaseAssetUrl(url)) return false;
  const response = await fetch(url, { method: 'HEAD' });
  return response.ok;
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('a browser module is not asked to resolve hosts', () => {
  withTree(
    {
      'apps/web/lib/panel.tsx': `'use client';

export async function save(target: string) {
  return fetch(target, { method: 'POST' });
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('an empty tree fails rather than reporting success', () => {
  withTree(
    { 'README.md': 'nothing here' },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /no source file was found/);
    },
    { bare: true },
  );
});

test('a module under a feature server directory is inspected too', () => {
  withTree(
    {
      'apps/web/features/plugins/server/registry.ts': `
export async function read(location: { url: string }) {
  return fetch(location.url, { method: 'GET' });
}
`,
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /features\/plugins\/server\/registry\.ts::read/);
    },
  );
});

test('a tool surface that dials a caller-chosen URL itself fails', () => {
  withTree(
    {
      'apps/web/lib/web-search/web-search-tool.ts': SEARCH_TOOL.replace(
        'return guardedFetch(new URL(url), { maxRedirects: 3, headers: {} });',
        "return fetch(url, { redirect: 'manual' });",
      ),
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /fetchPageMetadata calls fetch\(\) directly/);
    },
  );
});

test('a literal vendor endpoint on a tool surface is not a caller-chosen URL', () => {
  withTree({}, (root) => assert.equal(runGuard(root).code, 0));
});

test('a tool surface that stops using the shared transport fails', () => {
  withTree(
    {
      'apps/web/lib/web-search/web-search-tool.ts': 'export const nothing = 1;\n',
      'apps/web/lib/url-fetch/url-fetch-tool.ts': 'export const other = 2;\n',
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /never calls guardedFetch/);
    },
  );
});

test('the shared transport going missing fails on its own', () => {
  withTree({ 'apps/web/lib/url-fetch/guarded-fetch.ts': null }, (root) => {
    const { code, output } = runGuard(root);
    assert.equal(code, 1);
    assert.match(output, /there is no one place that vets a hop/);
  });
});

test('an MCP policy that hands the client a fetch of its own fails', () => {
  withTree(
    {
      'apps/web/lib/mcp-egress-policy.ts': MCP_POLICY.replace(
        "fetch: (input, init) => credentialedFetch(new URL(String(input)), { redirects: 'same-origin' }),",
        'fetch: (input, init) => pinnedPublicFetch(input, init),',
      ).replace("import { credentialedFetch } from '@/lib/url-fetch/guarded-fetch';\n", ''),
    },
    (root) => {
      const { code, output } = runGuard(root);
      assert.equal(code, 1);
      assert.match(output, /hands the MCP client a fetch of its own/);
    },
  );
});

function expectRefused(files, pattern = /without resolving the host first/) {
  withTree(files, (root) => {
    const { code, output } = runGuard(root);
    assert.equal(code, 1, output);
    assert.match(output, pattern);
  });
}

test('a caller-supplied host interpolated into a fixed scheme is refused (AUDIT-EGRESS-TEMPLATE-TARGET-CENSUS-01)', () => {
  expectRefused({
    'apps/web/lib/notifier.ts': `
export async function deliver(row: { host: string }) {
  return fetch(\`https://\${row.host}/send\`, { method: 'POST' });
}
`,
  });
});

test('wrapping a caller-supplied target in a URL constructor does not make it the repository own', () => {
  expectRefused({
    'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  return fetch(new URL(row.endpoint), { method: 'POST' });
}
`,
  });
});

test('a relative path resolved against a module base is the repository own choice', () => {
  withTree(
    {
      'apps/web/lib/vendor.ts': `
const BASE = 'https://vendor.example.com/v1/';

export function client(fetchImpl: typeof fetch = fetch) {
  async function get(path: string) {
    const url = new URL(path, BASE);
    return fetchImpl(url);
  }
  return { quote: () => get('quote'), history: (id: string) => get(\`history/\${id}\`) };
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('an allowlist predicate named only in a comment admits nothing (AUDIT-DESKTOP-EGRESS-TEXT-POLICY-01)', () => {
  expectRefused({
    'apps/web/lib/assets.ts': `
// Callers are expected to check isAllowedUrl(url) first.
export async function head(url: string) {
  const response = await fetch(url, { method: 'HEAD' });
  return response.ok;
}
`,
  });
});

test('a vetting call named only in a comment, or made after the dial, vets nothing', () => {
  expectRefused({
    'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  // assertResolvedPublicHostname(row.endpoint) happens upstream
  return fetch(row.endpoint, { method: 'POST', redirect: 'manual' });
}
`,
  });
  expectRefused({
    'apps/web/lib/notifier.ts': `
import { assertResolvedPublicHostname } from '@/lib/egress-policy';

export async function deliver(row: { endpoint: string }) {
  const response = await fetch(row.endpoint, { method: 'POST', redirect: 'manual' });
  await assertResolvedPublicHostname(row.endpoint);
  return response;
}
`,
  });
});

test('resolving one value and dialling another vets nothing', () => {
  expectRefused(
    {
      'apps/web/lib/notifier.ts': `
import { assertResolvedPublicHostname } from '@/lib/egress-policy';

export async function deliver(row: { endpoint: string; callback: string }) {
  await assertResolvedPublicHostname(row.callback);
  return fetch(row.endpoint, { method: 'POST', redirect: 'manual' });
}
`,
    },
    /arrived from outside this module/,
  );
});

test('a client directive inside a comment does not excuse a server module', () => {
  expectRefused({
    'apps/web/lib/notifier.ts': `/*
'use client'
*/
export async function deliver(row: { endpoint: string }) {
  return fetch(row.endpoint, { method: 'POST' });
}
`,
  });
});

test('the global fetch reached through a member or an alias is still an outbound call (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const body of [
    'return globalThis.fetch(row.endpoint);',
    'const send = fetch;\n  return send(row.endpoint);',
    'const { fetch: send } = globalThis;\n  return send(row.endpoint);',
    'const send = globalThis.fetch.bind(globalThis);\n  return send(row.endpoint);',
  ]) {
    expectRefused({
      'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  ${body}
}
`,
    });
  }
});

test('a helper is judged at every call site in the module, through a parameter', () => {
  const [call] = outboundFetchCalls(
    `
const BASE = 'https://reports.example.com';
async function readJson(url: string) {
  return fetch(url);
}
export const load = () => readJson(\`\${BASE}/daily\`);
export const leak = (row: { url: string }) => readJson(row.url);
`,
    'reports.ts',
  );
  assert.equal(targetIsRepoChosen(call.targetNode, call.targetNode.getSourceFile()), false);
});

test('targetIsRepoChosen follows a local binding back to a module constant', () => {
  const [call] = outboundFetchCalls(
    "const BASE = 'https://x.example';\nexport async function send() {\n  const target = `${BASE}/x`;\n  return fetch(target);\n}\n",
    'send.ts',
  );
  assert.equal(targetIsRepoChosen(call.targetNode, call.targetNode.getSourceFile()), true);
});

test('a parameter that shadows a module constant is judged as the parameter', () => {
  const [call] = outboundFetchCalls(
    "const endpoint = 'https://x.example';\nexport function send(endpoint: string) {\n  return fetch(endpoint);\n}\n",
    'send.ts',
  );
  assert.equal(targetIsRepoChosen(call.targetNode, call.targetNode.getSourceFile()), false);
});

test('the origin, host or hostname of a constructed URL is the caller own host (AUDIT-EGRESS-TEMPLATE-TARGET-CENSUS-01)', () => {
  for (const target of [
    "new URL(row.endpoint).origin + '/x'",
    '`${new URL(row.endpoint).origin}/send`',
    '`https://${new URL(row.endpoint).host}/send`',
    '`https://${new URL(row.endpoint).hostname}/send`',
    'new URL(row.endpoint).searchParams.get("u")',
  ]) {
    expectRefused({
      'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  return fetch(${target}, { method: 'POST' });
}
`,
    });
  }
});

test('a hole after a leading slash can write the host, so it is not a path (AUDIT-EGRESS-TEMPLATE-TARGET-CENSUS-01)', () => {
  expectRefused({
    'apps/web/lib/notifier.ts': `
export async function deliver(row: { path: string }) {
  return fetch(\`/\${row.path}\`, { method: 'POST' });
}
`,
  });
});

test('a fixed path under a fixed host, and a URL built from constants, stay the repository own choice', () => {
  withTree(
    {
      'apps/web/lib/vendor.ts': `
const VENDOR = 'https://vendor.example.com';

export async function ping(id: string) {
  await fetch(\`/api/\${id}\`);
  await fetch(new URL('/items', VENDOR).origin + '/ping');
  return fetch(new URL(VENDOR).href);
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('an injected fetchImpl and a fetch bound to another name dial the same way (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const body of [
    'const fetchImpl = fetch;\n  return fetchImpl(row.endpoint);',
    'const a = fetch;\n  const b = a;\n  return b(row.endpoint);',
    "return globalThis['fetch'](row.endpoint);",
    'return fetch.apply(globalThis, [row.endpoint]);',
  ]) {
    expectRefused({
      'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  ${body}
}
`,
    });
  }
});

test('an allowlist asked about one value admits nothing about another dialled in the same module (AUDIT-DESKTOP-EGRESS-TEXT-POLICY-01)', () => {
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(row: { asset: string; callback: string }) {
  if (!isTrustedReleaseAssetUrl(row.asset)) return false;
  const response = await fetch(row.callback, { method: 'HEAD' });
  return response.ok;
}
`,
  });
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(url: string) {
  const response = await fetch(url, { method: 'HEAD' });
  return isTrustedReleaseAssetUrl(url) && response.ok;
}
`,
  });
});

test('a call or a constructor on a global builds its result out of its argument, so it is not the repository own (AUDIT-EGRESS-TEMPLATE-TARGET-CENSUS-01)', () => {
  for (const target of [
    'URL.parse(row.endpoint)?.origin',
    'new globalThis.URL(row.endpoint).origin',
    '`${new globalThis.URL(row.endpoint).origin}/send`',
  ]) {
    expectRefused({
      'apps/web/lib/notifier.ts': `
export async function deliver(row: { endpoint: string }) {
  return fetch(${target}, { method: 'POST' });
}
`,
    });
  }
});

test('an allowlist asked about one element or key admits nothing about another (AUDIT-DESKTOP-EGRESS-TEXT-POLICY-01)', () => {
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(urls: string[]) {
  if (!isTrustedReleaseAssetUrl(urls[0])) return false;
  const response = await fetch(urls[1], { method: 'HEAD' });
  return response.ok;
}
`,
  });
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(row: { asset: string; callback: string }) {
  if (!isTrustedReleaseAssetUrl(row['asset'])) return false;
  const response = await fetch(row['callback'], { method: 'HEAD' });
  return response.ok;
}
`,
  });
});

test('an allowlist asked about an element admits that same element, however it is spelled', () => {
  withTree(
    {
      'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

export async function head(row: { asset: string }, urls: string[]) {
  if (!isTrustedReleaseAssetUrl(row['asset']) || !isTrustedReleaseAssetUrl(urls[0])) return false;
  await fetch(row.asset, { method: 'HEAD', redirect: 'manual' });
  const response = await fetch(urls[0], { method: 'HEAD', redirect: 'manual' });
  return response.ok;
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
});

test('an allowlist applied where the URL is selected covers the helper that dials it, in every caller', () => {
  const helper = `
async function download(url: string) {
  return fetch(url, { method: 'GET' });
}
`;
  withTree(
    {
      'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';
${helper}
export async function load(asset: { url: string }) {
  const target = asset.url;
  if (!isTrustedReleaseAssetUrl(target)) return null;
  return download(target);
}
`,
    },
    (root) => assert.equal(runGuard(root).code, 0),
  );
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';
${helper}
export async function load(asset: { url: string }) {
  if (!isTrustedReleaseAssetUrl(asset.url)) return null;
  return download(asset.url);
}
export async function loadAny(row: { callback: string }) {
  return download(row.callback);
}
`,
  });
});

test('a function that is also handed around as a value has callers the allowlist credit cannot see', () => {
  expectRefused({
    'apps/web/lib/assets.ts': `
import { isTrustedReleaseAssetUrl } from '@/lib/releases/trusted-release-asset-url';

async function head(url: string) {
  return fetch(url, { method: 'HEAD' });
}

export async function load(asset: { url: string }, others: string[]) {
  if (!isTrustedReleaseAssetUrl(asset.url)) return null;
  await Promise.all(others.map(head));
  return head(asset.url);
}
`,
  });
});
