import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  admitsBeforeDispatch,
  checkInferenceAdmission,
  KNOWN_UNADMITTED,
  usesProviderFactory,
} from './check-inference-admission.mjs';

function scan(files, known = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'inference-admission-'));
  try {
    for (const [name, source] of Object.entries(files)) {
      const full = path.join(root, 'apps/web/lib', name);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, source, 'utf8');
    }
    return checkInferenceAdmission(root, ['apps/web/lib'], known);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const SELF_ROUTED = `
  import { buildServerProviderAdapter, resolveProviderFromModel } from '@/lib/services/provider-adapter-service';
  export async function summarise(model) {
    return buildServerProviderAdapter(resolveProviderFromModel(model)).stream(request, signal);
  }
`;

const ADMITTED = `
  export async function summarise(account) {
    const admission = await admitManagedCloudRoute({ kind: 'utility', account });
    if (admission.status !== 'admitted') return null;
    return buildServerProviderAdapter(admission.dispatchProvider).stream(request, signal);
  }
`;

const CREDENTIAL_INDIRECTION = `
  export async function assess(dependencies) {
    const credentials = (dependencies.getCredentials ?? resolveServerProviderCredentials)('vercel');
    return credentials;
  }
`;

test('a module that picks its own provider is reported', () => {
  assert.deepEqual(scan({ 'summary.ts': SELF_ROUTED }).unexpected, ['apps/web/lib/summary.ts']);
});

test('a module that dispatches the admitted route passes', () => {
  const result = scan({ 'summary.ts': ADMITTED });
  assert.deepEqual(result.dispatching, ['apps/web/lib/summary.ts']);
  assert.deepEqual(result.unexpected, []);
});

test('a factory passed by reference counts, an import alone does not', () => {
  assert.equal(usesProviderFactory(CREDENTIAL_INDIRECTION), true);
  assert.equal(
    usesProviderFactory(
      "import { buildServerProviderAdapter } from '@/lib/x';\nexport const y = 1;",
    ),
    false,
  );
});

test('a commented-out admission does not count', () => {
  assert.equal(
    admitsBeforeDispatch('// admitManagedCloudRoute(call)\nbuildServerProviderAdapter(p)'),
    false,
  );
});

test('a known entry that admits now, or no longer dispatches, is stale', () => {
  const result = scan({ 'summary.ts': ADMITTED }, { 'apps/web/lib/summary.ts': 'reason' });
  assert.deepEqual(result.stale, ['apps/web/lib/summary.ts']);
});

test('every known entry says why', () => {
  for (const [file, reason] of Object.entries(KNOWN_UNADMITTED)) {
    assert.ok(reason.length >= 40, `${file} needs a reason`);
  }
});
