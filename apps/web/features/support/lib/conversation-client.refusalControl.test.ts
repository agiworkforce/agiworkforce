import { afterEach, describe, expect, it, vi } from 'vitest';

type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { issueSupportAction } from './conversation-client';

function refusedWith(href: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json(
        {
          code: 'SUPPORT_ACTION_EXCLUDED',
          message: 'That change is permanent.',
          control: { label: 'Open settings', href },
        },
        { status: 409 },
      ),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('issueSupportAction · the control a refusal links to', () => {
  it.each([
    ['protocol-relative', '//attacker.example/settings'],
    ['backslash', '/\\attacker.example/settings'],
    ['tab after the slash', '/\t/attacker.example/settings'],
    ['absolute https', 'https://attacker.example/settings'],
    ['javascript:', 'javascript:alert(1)'],
  ])('offers no control for a %s address', async (_, href) => {
    refusedWith(href);
    const result = await issueSupportAction('conversation-1', 'proposal-1');

    expect(result).toEqual({
      ok: false,
      failure: { kind: 'conflict', reason: null, message: 'That change is permanent.' },
    });
  });

  it('links a path of this app', async () => {
    refusedWith('/settings/account');
    const result = await issueSupportAction('conversation-1', 'proposal-1');

    expect(result).toMatchObject({
      ok: false,
      failure: {
        kind: 'conflict',
        control: { label: 'Open settings', href: '/settings/account' },
      },
    });
  });
});
