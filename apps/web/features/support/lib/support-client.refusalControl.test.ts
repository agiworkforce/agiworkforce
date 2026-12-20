import { afterEach, describe, expect, it, vi } from 'vitest';

type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
  getCsrfToken: async () => 'csrf-token',
}));

import { proposeAction, runPostFollowUp } from './support-client';

function refusedWith(href: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json(
        {
          code: 'SUPPORT_ACTION_EXCLUDED',
          explain: 'That change is permanent.',
          control: { label: 'Open settings', href },
        },
        { status: 422 },
      ),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('proposeAction · the control a refusal links to', () => {
  it.each([
    ['protocol-relative', '//attacker.example/settings'],
    ['backslash', '/\\attacker.example/settings'],
    ['tab after the slash', '/\t/attacker.example/settings'],
    ['absolute https', 'https://attacker.example/settings'],
    ['javascript:', 'javascript:alert(1)'],
  ])('offers no control for a %s address', async (_, href) => {
    refusedWith(href);
    const result = await proposeAction('delete_account', 'app');

    expect(result).toMatchObject({ kind: 'refused', refusal: { control: null } });
  });

  it('links a path of this app', async () => {
    refusedWith('/settings/account');
    const result = await proposeAction('delete_account', 'app');

    expect(result).toMatchObject({
      kind: 'refused',
      refusal: { control: { label: 'Open settings', href: '/settings/account' } },
    });
  });
});

describe('runPostFollowUp · the address a follow-up opens', () => {
  function openedWith(url: string) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ url })),
    );
  }

  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['protocol-relative', '//attacker.example/portal'],
    ['tab after the slash', '/\t/attacker.example/portal'],
  ])('opens nothing for a %s address', async (_, url) => {
    openedWith(url);

    expect(await runPostFollowUp('/api/billing/portal')).toEqual({
      error: 'That did not open. Try it from Settings.',
    });
  });

  it('opens an https address or a path of this app', async () => {
    openedWith('https://billing.example.com/session/abc');
    expect(await runPostFollowUp('/api/billing/portal')).toEqual({
      url: 'https://billing.example.com/session/abc',
    });
    openedWith('/settings/billing');
    expect(await runPostFollowUp('/api/billing/portal')).toEqual({ url: '/settings/billing' });
  });
});
