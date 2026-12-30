import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetPageAccountForTests, notePageAccount } from '@shared/stores/page-account';
import { savePreferenceNamespace } from './preferences-client';

const steps = vi.hoisted(() => [] as string[]);
const whileRenewing = vi.hoisted(() => ({ run: () => {} }));

vi.mock('@/lib/identity/token', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  refreshIdentitySession: vi.fn(async () => {
    steps.push('renewed');
    whileRenewing.run();
    return true;
  }),
}));

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

const REFUSED = { error: 'Invalid or missing CSRF token', code: 'CSRF_VALIDATION_FAILED' };

/** A server that hands out a new token each time and takes only the tokens in `accepted`. */
function serve(accepted: readonly string[]) {
  let minted = 0;
  const saves: { token: string | null; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/csrf') {
        minted += 1;
        steps.push(`token-${minted}`);
        return answer(200, { token: `token-${minted}`, expiresIn: 3_600_000 });
      }
      const token = new Headers(init?.headers).get('x-csrf-token');
      saves.push({ token, body: JSON.parse(String(init?.body)) });
      return accepted.includes(token ?? '') ? answer(200, { version: '2' }) : answer(403, REFUSED);
    }),
  );
  return saves;
}

function signIn(account: string): void {
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: account, sid: `s-${account}` }))}.s`;
}

describe('a save that lands while the sign-in is being renewed', () => {
  beforeEach(async () => {
    steps.length = 0;
    const { clearCsrfToken } = await import('@/lib/client/csrf');
    clearCsrfToken();
    whileRenewing.run = () => {};
    signIn('first');
    notePageAccount('first');
  });

  afterEach(() => {
    document.cookie = '__session=; Max-Age=0';
    __resetPageAccountForTests();
  });

  it('renews the sign-in and sends the same change once more with a new token', async () => {
    const saves = serve(['token-2']);
    await expect(savePreferenceNamespace('time', { breaks: true })).resolves.toEqual({
      version: '2',
    });
    expect(steps).toEqual(['token-1', 'renewed', 'token-2']);
    expect(saves.map(({ token }) => token)).toEqual(['token-1', 'token-2']);
    expect(saves[1]?.body).toEqual(saves[0]?.body);
  });

  it('stops after the second refusal and says so in words a person can act on', async () => {
    const saves = serve([]);
    await expect(savePreferenceNamespace('time', { breaks: true })).rejects.toThrow(
      'Nothing was sent. Reload the page and try again.',
    );
    expect(saves).toHaveLength(2);
  });

  it('keeps the change from an account that signed in while the sign-in was renewed', async () => {
    const saves = serve(['token-2']);
    whileRenewing.run = () => signIn('second');
    await expect(savePreferenceNamespace('time', { breaks: true })).rejects.toThrow(
      'Nothing was sent. Reload the page and try again.',
    );
    expect(saves).toHaveLength(1);
  });

  it('keeps the change from an account that signed in before it, on every try', async () => {
    const saves = serve(['token-1', 'token-2']);
    signIn('second');
    for (let i = 0; i < 2; i += 1) {
      await expect(savePreferenceNamespace('time', { breaks: true })).rejects.toThrow(
        'Nothing was sent. Reload the page and try again.',
      );
    }
    expect(saves).toHaveLength(0);
  });

  it('keeps it from that account after this page has let go of the first one', async () => {
    const saves = serve(['token-1']);
    signIn('second');
    notePageAccount(null);
    await expect(savePreferenceNamespace('time', { breaks: true })).rejects.toThrow();
    notePageAccount('second');
    await expect(savePreferenceNamespace('time', { breaks: true })).resolves.toEqual({
      version: '2',
    });
    expect(saves).toHaveLength(1);
  });

  it('sends again when the session token could not be read before', async () => {
    document.cookie = '__session=; Max-Age=0';
    const saves = serve(['token-2']);
    whileRenewing.run = () => signIn('first');
    await expect(savePreferenceNamespace('time', { breaks: true })).resolves.toEqual({
      version: '2',
    });
    expect(saves).toHaveLength(2);
  });
});
