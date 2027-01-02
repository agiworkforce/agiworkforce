import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type ConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type OAuthStoreModule = typeof import('@/lib/connectors/oauth-store');

const mocks = vi.hoisted(() => ({ call: vi.fn(), addresses: vi.fn() }));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ConnectorToolsModule>()),
  callConnectorServerTool: mocks.call,
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OAuthStoreModule>()),
  connectorAccountAddresses: mocks.addresses,
}));

import { readConnectorApproval } from '../connector-approval-read';

const reply = { serverId: 'gmail', toolName: 'reply', args: { messageId: 'm1', body: 'Yes.' } };
const read = () => readConnectorApproval({ userId: 'user-1', organizationId: null, ...reply });

describe('what is read for a question', () => {
  beforeEach(() => {
    mocks.call.mockReset();
    mocks.addresses.mockReset();
  });

  it('is an email marked as not read when the database fails, never nothing', async () => {
    mocks.addresses.mockRejectedValue(new Error('database'));
    const shown = await read();
    expect(shown.mail).toMatchObject({ kind: 'reply', to: null, subject: null, text: 'Yes.' });
    expect(shown.contentHash).toBeUndefined();
  });

  it('does not wait for a mail service that does not answer', async () => {
    vi.useFakeTimers();
    mocks.addresses.mockResolvedValue([]);
    mocks.call.mockReturnValue(new Promise(() => undefined));
    const waiting = read();
    await vi.advanceTimersByTimeAsync(8_000);
    expect((await waiting).mail?.to).toBeNull();
    vi.useRealTimers();
  });
});
