import { describe, expect, it, vi } from 'vitest';

type ClientCsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<ClientCsrfModule>()),
  getCsrfToken: async () => 'csrf-token',
}));

import { plaidLinkRoutesOf } from './plaid-link';

const LINK_PATH = '/api/connectors/bank-accounts/link';
const EXCHANGE_PATH = '/api/connectors/bank-accounts/exchange';

describe('plaidLinkRoutesOf', () => {
  it('reads the two in-app paths the server names', () => {
    expect(
      plaidLinkRoutesOf({ plaidLinkPath: LINK_PATH, plaidExchangePath: EXCHANGE_PATH }),
    ).toEqual({ linkPath: LINK_PATH, exchangePath: EXCHANGE_PATH });
  });

  it.each([
    ['protocol-relative', '//attacker.example/link'],
    ['backslash', '/\\attacker.example/link'],
    ['tab after the slash', '/\t/attacker.example/link'],
    ['newline after the slash', '/\n/attacker.example/link'],
    ['sentinel host', '//in-app.invalid/link'],
    ['absolute https', 'https://attacker.example/link'],
  ])('sends no credentialed request to a %s address', (_, path) => {
    expect(plaidLinkRoutesOf({ plaidLinkPath: path, plaidExchangePath: EXCHANGE_PATH })).toBeNull();
    expect(plaidLinkRoutesOf({ plaidLinkPath: LINK_PATH, plaidExchangePath: path })).toBeNull();
  });
});
