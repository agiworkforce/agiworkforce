import { beforeEach, describe, expect, it, vi } from 'vitest';
import { savePreferenceNamespace } from './preferences-client';

const steps = vi.hoisted(() => [] as string[]);

vi.mock('@/lib/identity/token', () => ({
  refreshIdentitySession: vi.fn(async () => {
    steps.push('renewed');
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

describe('a save that lands while the sign-in is being renewed', () => {
  beforeEach(async () => {
    steps.length = 0;
    const { clearCsrfToken } = await import('@/lib/client/csrf');
    clearCsrfToken();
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
});
