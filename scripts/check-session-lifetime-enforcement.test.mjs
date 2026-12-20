import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  CREDENTIAL_AGE_BOUNDS,
  POLICY_ENV,
  POLICY_MODULE,
  REPO_ROOT,
  ROUTE_GATE,
  UNBOUNDED_CREDENTIALS,
  checkSessionLifetimeEnforcement,
  credentialVerifiers,
} from './check-session-lifetime-enforcement.mjs';

const roots = [];

const GATE = [
  "import { assertSessionWithinAbsoluteLifetime } from '@/lib/auth/session-age';",
  "import { verifyDeveloperTokenSignature } from '@/lib/server/developer-token';",
  "import { getRequestIdentity } from '@/lib/server/identity';",
  'async function verifyBearerToken(token) {',
  '  const developerToken = verifyDeveloperTokenSignature(token);',
  '  return identity.verifySessionToken(token, {});',
  '}',
  'export async function getClerkAuthUser(request) {',
  '  await ApiKeyService.verifyKey(token);',
  '  await verifyBearerToken(token);',
  '  const { subject, sessionId } = await getRequestIdentity();',
  '  await assertSessionWithinAbsoluteLifetime(sessionId, subject);',
  '}',
].join('\n');

const POLICY = `export const SESSION_ABSOLUTE_LIFETIME_HOURS_ENV = '${POLICY_ENV}';\n`;

const BOUNDS = [
  {
    verifier: 'verifyKey',
    credential: 'an API key',
    boundedIn: 'lib/api-key-service.ts',
    proves: /expires_at IS NULL OR expires_at > now\(\)/i,
    why: 'the key row is returned only while it is unrevoked and unexpired',
  },
  {
    verifier: 'verifyDeveloperTokenSignature',
    credential: 'a device access token',
    boundedIn: 'lib/developer-token.ts',
    proves: /expires_at > now\(\)/i,
    why: 'the token is honoured only while its refresh family still holds a live row',
  },
];

const SESSION_BOUNDS = [
  {
    verifier: 'verifySessionToken',
    credential: 'a provider session token',
    boundedIn: 'lib/session-age.ts',
    proves: /hasOutlivedAbsoluteLifetime\(/,
    why: 'the session start is measured against the absolute lifetime',
    calledFromGate: /assertSessionWithinAbsoluteLifetime\(/,
  },
  {
    verifier: 'getRequestIdentity',
    credential: 'the browser session cookie',
    boundedIn: 'lib/session-age.ts',
    proves: /hasOutlivedAbsoluteLifetime\(/,
    why: 'the session start is measured against the absolute lifetime',
    calledFromGate: /assertSessionWithinAbsoluteLifetime\(/,
  },
];

const UNBOUNDED = [];

function tree(overrides = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'session-lifetime-'));
  roots.push(root);
  const files = {
    'lib/api-auth.ts': GATE,
    'lib/session-policy.ts': POLICY,
    'lib/api-key-service.ts':
      "export const row = db.query('expires_at IS NULL OR expires_at > now()');\n",
    'lib/developer-token.ts': "export const row = db.query('expires_at > now()');\n",
    'lib/session-age.ts': 'export const past = hasOutlivedAbsoluteLifetime(startedAt, now);\n',
    ...overrides,
  };
  for (const [relativePath, contents] of Object.entries(files)) {
    if (contents === null) continue;
    const absolute = path.join(root, relativePath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  }
  return root;
}

function check(overrides = {}, options = {}) {
  return checkSessionLifetimeEnforcement(tree(overrides), {
    gate: 'lib/api-auth.ts',
    policy: 'lib/session-policy.ts',
    roots: ['lib'],
    bounds: [...BOUNDS, ...SESSION_BOUNDS],
    unbounded: UNBOUNDED,
    ...options,
  });
}

test.after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('a gate whose every credential class is answered passes', () => {
  const { errors, report } = check();
  assert.deepEqual(errors, []);
  assert.equal(report.verifiers, 4);
  assert.equal(report.bounded, 4);
  assert.equal(report.unbounded, 0);
});

test('a bound the gate stopped asking for is code nothing runs', () => {
  const { errors } = check({
    'lib/api-auth.ts': GATE.replace(
      '  await assertSessionWithinAbsoluteLifetime(sessionId, subject);\n',
      '',
    ),
  });
  assert.ok(errors.length >= 1, 'a bound nothing calls passed');
  assert.match(errors.join('\n'), /the gate no longer asks it/);
});

test('reads the credential classes out of the gate, not out of a list', () => {
  const verifiers = credentialVerifiers(GATE);
  assert.deepEqual(verifiers, [
    'getRequestIdentity',
    'verifyDeveloperTokenSignature',
    'verifyKey',
    'verifySessionToken',
  ]);
});

test('a fifth way in that nobody classified fails', () => {
  const { errors } = check({
    'lib/api-auth.ts': `${GATE}\nconst extra = await verifySignedLinkToken(token);\n`,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /verifySignedLinkToken/);
  assert.match(errors[0], /how long that credential may keep working/);
});

test('a bound that its own module no longer proves fails', () => {
  const { errors } = check({
    'lib/developer-token.ts': "export const row = db.query('select 1');\n",
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /no longer bounds a device access token/);
});

test('a bound naming a module that is gone fails', () => {
  const { errors } = check({ 'lib/api-key-service.ts': null });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /does not exist/);
});

test('an entry for a credential class the gate stopped calling fails', () => {
  const { errors } = check({
    'lib/api-auth.ts': GATE.replace('await ApiKeyService.verifyKey(token);', ''),
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /verifyKey is classified here/);
});

test('the unbounded record goes stale the moment the gate consults the policy', () => {
  const { errors } = check(
    {},
    {
      bounds: BOUNDS,
      unbounded: [
        {
          verifier: 'verifySessionToken',
          credential: 'a provider session token',
          reliesOn: 'the provider refuses a token past its own short expiry, which renews on use',
        },
        {
          verifier: 'getRequestIdentity',
          credential: 'the browser session cookie',
          reliesOn: 'the provider refuses a token past its own short expiry, which renews on use',
        },
      ],
    },
  );
  assert.match(errors.join('\n'), /no longer unbounded/);
});

test('an unbounded credential with a one-word reason fails', () => {
  const { errors } = check(
    {},
    {
      bounds: BOUNDS,
      unbounded: [
        {
          verifier: 'verifySessionToken',
          credential: 'a provider session token',
          reliesOn: 'the provider refuses a token past its own short expiry, which renews on use',
        },
        { verifier: 'getRequestIdentity', credential: 'the cookie', reliesOn: 'the provider' },
      ],
    },
  );
  assert.match(errors.join('\n'), /stated in full/);
});

test('a second module reading the lifetime directly fails the single source rule', () => {
  const { errors } = check({
    'lib/middleware-gate.ts': `const hours = process.env['${POLICY_ENV}'];\n`,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /One module answers how long a session may last/);
});

test('a policy module that stopped declaring the lifetime fails', () => {
  const { errors } = check({ 'lib/session-policy.ts': 'export const nothing = 1;\n' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], new RegExp(`no longer declares ${POLICY_ENV}`));
});

test('a gate that no longer verifies anything fails rather than passing empty', () => {
  const { errors } = check({ 'lib/api-auth.ts': 'export const nothing = 1;\n' });
  assert.ok(
    errors.some((error) => /no credential verifier found/.test(error)),
    errors.join('\n'),
  );
});

test('the repository itself passes, with every real credential class accounted for', () => {
  const { errors, report } = checkSessionLifetimeEnforcement();
  assert.deepEqual(errors, []);
  assert.equal(report.verifiers, CREDENTIAL_AGE_BOUNDS.length + UNBOUNDED_CREDENTIALS.length);
  assert.equal(report.unbounded, 0, 'a credential class is keeping working past the lifetime');
  assert.ok(report.verifiers >= 4, `${ROUTE_GATE} yielded ${report.verifiers} credential classes`);
  assert.equal(report.policyReferences >= 1, true, POLICY_MODULE);
});

test('a bound that exists only in a comment proves nothing (AUDIT-SESSION-LIFETIME-INERT-PROOF-CREDIT-01)', () => {
  const { errors } = check({
    'lib/api-key-service.ts': '// expires_at IS NULL OR expires_at > now()\nexport {};\n',
    'lib/developer-token.ts': '/* expires_at > now() */\nexport {};\n',
    'lib/session-age.ts': '// hasOutlivedAbsoluteLifetime(startedAt, now)\nexport {};\n',
  });
  assert.match(errors.join('\n'), /no longer bounds an API key/);
  assert.match(errors.join('\n'), /no longer bounds a device access token/);
  assert.match(errors.join('\n'), /no longer bounds a provider session token/);
  assert.match(errors.join('\n'), /no longer bounds the browser session cookie/);
});

test('a gate that only mentions or declares the lifetime check never asks it', () => {
  for (const gate of [
    GATE.replace(
      '  await assertSessionWithinAbsoluteLifetime(sessionId, subject);\n',
      '  // await assertSessionWithinAbsoluteLifetime(sessionId, subject);\n',
    ),
    GATE.replace(
      "import { assertSessionWithinAbsoluteLifetime } from '@/lib/auth/session-age';",
      'async function assertSessionWithinAbsoluteLifetime(sessionId, subject) {}',
    ).replace('  await assertSessionWithinAbsoluteLifetime(sessionId, subject);\n', ''),
  ]) {
    const { errors } = check({ 'lib/api-auth.ts': gate });
    assert.match(errors.join('\n'), /the gate no longer asks it/, gate);
  }
});

test('an unrelated local of the same name does not hide a member verifier (AUDIT-CREDENTIAL-VERIFIER-LOCAL-NAME-EXEMPTION-01)', () => {
  const gate = `${GATE}\nfunction verifySignedLinkToken() {}\nconst extra = await external.verifySignedLinkToken(token);\n`;
  assert.ok(credentialVerifiers(gate).includes('verifySignedLinkToken'));
  const { errors } = check({ 'lib/api-auth.ts': gate });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /authenticates through verifySignedLinkToken/);
});

test('a bare call to the gate own wrapper is not a credential class of its own', () => {
  assert.equal(credentialVerifiers(GATE).includes('verifyBearerToken'), false);
});

const REAL_SESSION_BOUNDS = CREDENTIAL_AGE_BOUNDS.filter(
  (entry) =>
    entry.calledFromGate && ['verifySessionToken', 'getRequestIdentity'].includes(entry.verifier),
).map((entry) => ({ ...entry, boundedIn: 'lib/session-age.ts' }));

function checkWithRealSessionBounds(overrides) {
  return check(overrides, { bounds: [...BOUNDS, ...REAL_SESSION_BOUNDS] });
}

test('a bound written as a string nothing uses proves nothing (AUDIT-SESSION-LIFETIME-INERT-PROOF-CREDIT-01)', () => {
  const { errors } = check({
    'lib/api-key-service.ts':
      "const UNUSED = 'expires_at IS NULL OR expires_at > now()';\nexport {};\n",
    'lib/developer-token.ts': "export const NOTE = 'expires_at > now()';\n",
  });
  assert.match(errors.join('\n'), /no longer bounds an API key/);
  assert.match(errors.join('\n'), /no longer bounds a device access token/);
});

test('a bound is proved by a statement a call is handed, directly, through a template or through a name it is read by', () => {
  for (const source of [
    "export const row = db.query('expires_at > now()');\n",
    'export const row = sql`select 1 where expires_at > now()`;\n',
    "const SQL = 'select 1 where expires_at > now()';\nexport const row = () => db.query(SQL);\n",
    'export const row = db.query(`select 1 ${table} where expires_at > now()`);\n',
    "export const row = db.query({ text: 'select 1 where expires_at > now()', values: [] });\n",
  ]) {
    const { errors } = check({ 'lib/developer-token.ts': source });
    assert.deepEqual(errors, [], source);
  }
});

test('a bound in a function nothing calls is on another path (AUDIT-SESSION-LIFETIME-INERT-PROOF-CREDIT-01)', () => {
  const dead = [
    "function unused() { return db.query('expires_at > now()'); }\nexport {};\n",
    "const unused = () => db.query('expires_at > now()');\nexport {};\n",
  ];
  for (const source of dead) {
    const { errors } = check({ 'lib/developer-token.ts': source });
    assert.match(errors.join('\n'), /no longer bounds a device access token/, source);
  }
  const live = [
    "export function used() { return db.query('expires_at > now()'); }\n",
    "function inner() { return db.query('expires_at > now()'); }\nexport const used = () => inner();\n",
    "function inner() { return db.query('expires_at > now()'); }\ninner();\n",
    "function inner() { return db.query('expires_at > now()'); }\nexport { inner };\n",
    "export class Store { read() { return db.query('expires_at > now()'); } }\n",
  ];
  for (const source of live) {
    const { errors } = check({ 'lib/developer-token.ts': source });
    assert.deepEqual(errors, [], source);
  }
});

test('a call in a function nested where nothing runs it, or a string only logged or returned unread, proves nothing (AUDIT-SESSION-LIFETIME-INERT-PROOF-CREDIT-01)', () => {
  const dead = [
    "export function used() { const later = () => db.query('expires_at > now()'); return 1; }\n",
    "export function used() { function later() { return db.query('expires_at > now()'); } return 1; }\n",
    "export function used() { logger.info('expires_at > now()'); }\n",
    "export function used() { console.warn('expires_at > now()'); }\n",
    "function statement() { return 'expires_at > now()'; }\nexport function used() { const unread = statement(); return 1; }\n",
  ];
  for (const source of dead) {
    const { errors } = check({ 'lib/developer-token.ts': source });
    assert.match(errors.join('\n'), /no longer bounds a device access token/, source);
  }
  const live = [
    "export function used() { const later = () => db.query('expires_at > now()'); return later(); }\n",
    "export function used() { return rows.map(() => db.query('expires_at > now()')); }\n",
    "export function used() { return (() => db.query('expires_at > now()'))(); }\n",
    "function statement() { return 'expires_at > now()'; }\nexport function used() { return db.query(statement()); }\n",
  ];
  for (const source of live) {
    const { errors } = check({ 'lib/developer-token.ts': source });
    assert.deepEqual(errors, [], source);
  }
});

test('the lifetime check on another object, or in a function nothing calls, is not this credential check', () => {
  assert.ok(REAL_SESSION_BOUNDS.length >= 1);
  for (const source of [
    'export const past = other.hasOutlivedAbsoluteLifetime(startedAt, now);\n',
    'function unused() { return hasOutlivedAbsoluteLifetime(startedAt, now); }\nexport {};\n',
  ]) {
    const { errors } = checkWithRealSessionBounds({ 'lib/session-age.ts': source });
    assert.match(errors.join('\n'), /no longer bounds a provider session token/, source);
  }
  assert.deepEqual(
    checkWithRealSessionBounds({
      'lib/session-age.ts': 'export const past = hasOutlivedAbsoluteLifetime(startedAt, now);\n',
    }).errors,
    [],
  );
});

test('a gate that asks the lifetime check only on a path nothing runs does not ask it', () => {
  const gate = GATE.replace(
    '  await assertSessionWithinAbsoluteLifetime(sessionId, subject);\n',
    '',
  ).concat(
    '\nfunction neverCalled(sessionId, subject) { return assertSessionWithinAbsoluteLifetime(sessionId, subject); }\n',
  );
  const { errors } = check({ 'lib/api-auth.ts': gate });
  assert.match(errors.join('\n'), /the gate no longer asks it/);
});

test('an imported verifier is a credential class whatever a local of the same name does elsewhere (AUDIT-CREDENTIAL-VERIFIER-LOCAL-NAME-EXEMPTION-01)', () => {
  const gate = `${GATE}
import { verifySignedLinkToken } from '@/lib/signed-links';
function unrelated() {
  const verifySignedLinkToken = (value) => value;
  return verifySignedLinkToken('x');
}
export async function link(token) {
  return verifySignedLinkToken(token);
}
`;
  assert.ok(credentialVerifiers(gate).includes('verifySignedLinkToken'));
  const { errors } = check({ 'lib/api-auth.ts': gate });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /authenticates through verifySignedLinkToken/);
});

test('a verifier the gate declares for itself, at the top or in the function that calls it, is its own wrapper', () => {
  for (const gate of [
    `${GATE}\nfunction verifyLocal(token) { return token; }\nexport const a = (t) => verifyLocal(t);\n`,
    `${GATE}\nexport function b(t) { const verifyLocal = (v) => v; return verifyLocal(t); }\n`,
  ]) {
    assert.equal(credentialVerifiers(gate).includes('verifyLocal'), false, gate);
  }
});

test('a verifier handed in as a parameter, destructured or read from a module is still a credential class (AUDIT-CREDENTIAL-VERIFIER-LOCAL-NAME-EXEMPTION-01)', () => {
  for (const gate of [
    `${GATE}\nexport function c(verifyLocal, t) { return verifyLocal(t); }\n`,
    `${GATE}\nexport async function d(t) { const { verifyLocal } = await import('@/lib/signed-links'); return verifyLocal(t); }\n`,
    `${GATE}\nexport function e(t) { const { verifyLocal } = require('@/lib/signed-links'); return verifyLocal(t); }\n`,
    `${GATE}\nexport function f(t, links) { const { verifyLocal } = links; return verifyLocal(t); }\n`,
    `${GATE}\nexport function g(t) { const verifyLocal = require('@/lib/signed-links').verifyLocal; return verifyLocal(t); }\n`,
    `${GATE}\nconst verifyLocal = makeVerifier();\nexport const h = (t) => verifyLocal(t);\n`,
  ]) {
    assert.ok(credentialVerifiers(gate).includes('verifyLocal'), gate);
  }
});
