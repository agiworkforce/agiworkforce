import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hostBearingExpressions,
  hostBearingText,
  outboundFetchCalls,
} from './url-fetch-egress.mjs';

function callees(source) {
  return outboundFetchCalls(source, 'module.ts').map((call) => call.callee);
}

function authorityText(expression, source = '') {
  const [call] = outboundFetchCalls(`${source}\nfetch(${expression});`, 'module.ts');
  const sourceFile = call.targetNode.getSourceFile();
  return hostBearingExpressions(call.targetNode).map((part) => hostBearingText(part, sourceFile));
}

test('a name bound to the global fetch is the global fetch, whatever the name is (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const source of [
    'const fetchImpl = fetch;\nexport const f = (u) => fetchImpl(u);',
    'export const f = (u, fetchImpl = fetch) => fetchImpl(u);',
    'export const f = (u, fetchImpl: typeof fetch = globalThis.fetch) => fetchImpl(u);',
    'const a = fetch;\nconst b = a;\nexport const f = (u) => b(u);',
    "const send = globalThis['fetch'];\nexport const f = (u) => send(u);",
    'export const f = (u) => fetch.apply(globalThis, [u]);',
    'export const f = (u) => globalThis.fetch.apply(undefined, [u]);',
    "export const f = (u) => globalThis['fetch'](u);",
    'export const f = (u) => fetch.bind(globalThis)(u);',
  ]) {
    assert.deepEqual(callees(source), ['fetch'], source);
  }
});

test('an alias declared where a block, a case clause, a loop header or a hoisted var puts it is still the global fetch (AUDIT-DESKTOP-EGRESS-CALLEE-OMISSION-01)', () => {
  for (const source of [
    'export function f(k, u) { switch (k) { case 1: const send = fetch; return send(u); } }',
    'export function f(k, u) { switch (k) { default: { const send = fetch; return send(u); } } }',
    'export function f(u) { for (const send = fetch; ; ) { send(u); } }',
    'export function f(u) { if (u) { var send = fetch; } return send(u); }',
    'export function f(u, send) { if (u) { var send = fetch; } return send(u); }',
    'export function f(u) { try { var send = globalThis.fetch; } finally {} return send(u); }',
  ]) {
    assert.deepEqual(callees(source), ['fetch'], source);
  }
});

test('a block-scoped alias does not rename a same-named binding outside the block', () => {
  assert.deepEqual(
    callees('export function f(u, send) { { const send = fetch; } return send(u); }'),
    [],
  );
});

test('an injected fetchImpl that nothing binds to the global stays the injected transport', () => {
  assert.deepEqual(callees('export const f = (u, fetchImpl) => fetchImpl(u);'), ['fetchImpl']);
  assert.deepEqual(callees('export const f = (u, o) => o.fetchImpl(u);'), []);
});

test('an alias in one function does not rename an injected parameter of the same name in another', () => {
  const source = [
    'export const a = (u, fetchImpl = fetch) => fetchImpl(u);',
    'export const b = (u, fetchImpl) => fetchImpl(u);',
  ].join('\n');
  assert.deepEqual(callees(source), ['fetch', 'fetchImpl']);
});

test('fetch.apply takes its target from the argument list', () => {
  const [call] = outboundFetchCalls(
    'fetch.apply(globalThis, [row.endpoint, { redirect: "manual" }]);',
    'module.ts',
  );
  assert.equal(call.target, 'row.endpoint');
  assert.equal(call.redirect, 'manual');
});

test('an origin, host or hostname of a constructed URL names the machine the URL names (AUDIT-EGRESS-TEMPLATE-TARGET-CENSUS-01)', () => {
  for (const expression of [
    "new URL(row.endpoint).origin + '/x'",
    '`${new URL(row.endpoint).origin}/send`',
    '`https://${new URL(row.endpoint).host}/send`',
    '`https://${new URL(row.endpoint).hostname}/send`',
    "String(new URL(row.endpoint).origin) + '/y'",
  ]) {
    const parts = authorityText(expression);
    assert.ok(
      parts.some((part) => part === 'row.endpoint'),
      `${expression} -> ${JSON.stringify(parts)}`,
    );
  }
});

test('a request origin keeps its accessor in text a caller can match', () => {
  const [call] = outboundFetchCalls('fetch(`${request.nextUrl.origin}/api/x`);', 'module.ts');
  const sourceFile = call.targetNode.getSourceFile();
  const parts = hostBearingExpressions(call.targetNode, { retainAccessors: true }).map((part) =>
    hostBearingText(part, sourceFile),
  );
  assert.deepEqual(parts, ['request.nextUrl.origin']);
});

test('a hole right after a leading slash can write the second slash, a later one cannot', () => {
  assert.deepEqual(authorityText('`/${row.path}`'), ['row.path']);
  assert.deepEqual(authorityText('`/api/${row.path}`'), []);
  assert.deepEqual(authorityText("'/' + row.path"), ['row.path']);
});
