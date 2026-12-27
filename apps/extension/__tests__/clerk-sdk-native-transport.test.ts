import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('installed Clerk native transport', () => {
  it.each([
    { instance: 'production', prefix: 'pk_live_', cookieName: '__client' },
    { instance: 'development', prefix: 'pk_test_', cookieName: '__clerk_db_jwt' },
  ])(
    'reads and attaches the $instance Sync Host cookie through the native client API',
    ({ prefix, cookieName }) => {
      const output = execFileSync(process.execPath, ['--input-type=module', '-'], {
        cwd: appRoot,
        encoding: 'utf8',
        input: `
        import assert from 'node:assert/strict';
        import { registerHooks } from 'node:module';
        globalThis.agiClerkProbe = { cookieReads: [] };
        const modules = {
          '@clerk/clerk-js/no-rhc': \
            'export class Clerk { static sdkMetadata = {}; __internal_onBeforeRequest(handler) { this.beforeRequest = handler; } __internal_onAfterResponse() {} async load(options) { this.loadOptions = options; return this; } }',
          'webextension-polyfill': \
            'export default { runtime: { getManifest: () => ({ permissions: ["storage", "cookies"], host_permissions: ["https://clerk-test.invalid/*"], background: { service_worker: "src/background.js" } }) }, cookies: { get: async (options) => { globalThis.agiClerkProbe.cookieReads.push(options); return { value: "test-client-cookie" }; } }, storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } } };',
        };
        registerHooks({
          resolve(specifier, context, nextResolve) {
            return modules[specifier]
              ? { url: 'data:text/javascript,' + encodeURIComponent(modules[specifier]), shortCircuit: true }
              : nextResolve(specifier, context);
          },
        });
        const { createClerkClient } = await import('@clerk/chrome-extension/client');
        const client = await createClerkClient({
          publishableKey: '${prefix}Y2xlcmstdGVzdC5pbnZhbGlkJA',
          syncHost: 'https://clerk-test.invalid',
          background: true,
        });
        assert.equal(client.loadOptions.standardBrowser, false);
        const request = {
          url: new URL('https://clerk-test.invalid/v1/client'),
          headers: new Headers(),
          credentials: 'include',
        };
        await client.beforeRequest(request);
        assert.deepEqual(globalThis.agiClerkProbe.cookieReads, [{ name: '${cookieName}', url: 'https://clerk-test.invalid' }]);
        if ('${prefix}' === 'pk_live_') {
          assert.equal(request.headers.get('authorization'), 'Bearer test-client-cookie');
          assert.equal(request.url.searchParams.get('_is_native'), '1');
        } else {
          assert.equal(request.headers.get('authorization'), null);
          assert.equal(request.url.searchParams.get('__clerk_db_jwt'), 'test-client-cookie');
        }
        assert.equal(request.credentials, 'omit');
        process.stdout.write('native-sync-verified');
      `,
      });

      expect(output).toBe('native-sync-verified');
    },
  );

  it('still lists a session it no longer selects after the service refused a token and failed', () => {
    const output = execFileSync(process.execPath, ['--input-type=module', '-'], {
      cwd: appRoot,
      encoding: 'utf8',
      input: `
        import { registerHooks } from 'node:module';
        const polyfill = 'export default { runtime: { getManifest: () => ({ permissions: ["storage", "cookies"], host_permissions: ["https://clerk-test.invalid/*"], background: { service_worker: "src/background.js" } }) }, cookies: { get: async () => ({ value: "test-client-cookie" }) }, storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } } };';
        registerHooks({
          resolve(specifier, context, nextResolve) {
            return specifier === 'webextension-polyfill'
              ? { url: 'data:text/javascript,' + encodeURIComponent(polyfill), shortCircuit: true }
              : nextResolve(specifier, context);
          },
        });
        const now = Date.now();
        const session = {
          object: 'session', id: 'sess_a', status: 'active', user: { object: 'user', id: 'user_a' },
          expire_at: now + 1e8, abandon_at: now + 1e8, last_active_at: now, created_at: now, updated_at: now,
        };
        const client = {
          object: 'client', id: 'client_a', sessions: [session], last_active_session_id: 'sess_a',
          created_at: now, updated_at: now,
        };
        let failing = false;
        const answer = (status, body) =>
          new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        globalThis.fetch = async (input) => {
          const { pathname } = new URL(String(input.url ?? input));
          if (pathname.endsWith('/environment')) return answer(200, { response: { object: 'environment', id: 'env' } });
          if (pathname.endsWith('/tokens')) return answer(401, { errors: [{ code: 'authentication_invalid' }] });
          return failing ? answer(500, { errors: [{ code: 'internal' }] }) : answer(200, { response: client });
        };
        const { createClerkClient } = await import('@clerk/chrome-extension/client');
        const clerk = await createClerkClient({
          publishableKey: 'pk_live_Y2xlcmstdGVzdC5pbnZhbGlkJA',
          syncHost: 'https://clerk-test.invalid',
          background: true,
        });
        const state = () => [clerk.session?.id ?? null, clerk.client.signedInSessions.map(({ id }) => id)];
        const before = state();
        failing = true;
        await clerk.session.getToken({ skipCache: true }).catch(() => undefined);
        for (let waited = 0; clerk.session && waited < 100; waited += 1)
          await new Promise((resolve) => setTimeout(resolve, 100));
        process.stdout.write(JSON.stringify([before, state()]), () => process.exit(0));
      `,
    });

    expect(JSON.parse(output)).toEqual([
      ['sess_a', ['sess_a']],
      [null, ['sess_a']],
    ]);
  }, 20_000);
});
