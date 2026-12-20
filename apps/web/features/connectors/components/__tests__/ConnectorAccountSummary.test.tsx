import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { connectorAccountsPath } from '@agiworkforce/cloud-contracts';

import { ConnectorAccountSummary } from '../ConnectorAccountSummary';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

function jsonResponse(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as unknown as Response;
}

describe('ConnectorAccountSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the connected account when the grant carries a label', async () => {
    mocks.fetch.mockResolvedValue(
      jsonResponse({
        connectorId: 'gmail',
        accounts: [
          { accountKey: 'default', accountLabel: 'me@example.com', needsReauthorization: false },
        ],
      }),
    );

    render(<ConnectorAccountSummary connectorId="gmail" />);

    expect(await screen.findByText('me@example.com')).toBeInTheDocument();
    expect(mocks.fetch.mock.calls[0]?.[0]).toBe(connectorAccountsPath('gmail'));
  });

  it('still lists a grant stored before the identity scopes were requested, without asking to reconnect', async () => {
    mocks.fetch.mockResolvedValue(
      jsonResponse({
        connectorId: 'gmail',
        accounts: [{ accountKey: 'default', accountLabel: null, needsReauthorization: false }],
      }),
    );

    render(<ConnectorAccountSummary connectorId="gmail" />);

    expect(
      await screen.findByText('The provider did not share the account name.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Needs reconnecting')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
