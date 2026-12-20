import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
const gate = vi.hoisted(() => ({ evaluate: vi.fn() }));
vi.mock('@/lib/services/connector-policy-gate', () => ({
  connectableConnectorIdsForUser: vi.fn(),
  evaluateConnectorAuthorizationStart: vi.fn(),
  evaluatePluginPolicyForUser: vi.fn(),
  evaluateConnectorPolicyForUser: gate.evaluate,
}));

import { assertMemberConnectorAllowed } from '../member-connector-policy';

const request = new NextRequest('http://localhost/api/artifacts/save-to-drive');
const db = { query: vi.fn() } as never;

beforeEach(() => gate.evaluate.mockReset());

describe('the workspace connector policy outside chat', () => {
  it('passes the member, workspace and connector to the same gate chat uses', async () => {
    gate.evaluate.mockResolvedValue({
      allowed: true,
      code: 'ungoverned',
      reason: '',
      organizationId: null,
    });

    await assertMemberConnectorAllowed({
      db,
      userId: 'user-1',
      organizationId: 'org-1',
      request,
      connectorId: 'google-drive',
    });

    expect(gate.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        organizationId: 'org-1',
        connectorId: 'google-drive',
      }),
    );
  });

  it('refuses with the plain reason the gate gives', async () => {
    gate.evaluate.mockResolvedValue({
      allowed: false,
      code: 'connector_blocked',
      reason: 'Your workspace does not allow Google Drive.',
      organizationId: 'org-1',
    });

    await expect(
      assertMemberConnectorAllowed({ db, userId: 'user-1', request, connectorId: 'google-drive' }),
    ).rejects.toMatchObject({
      message: 'Your workspace does not allow Google Drive.',
      statusCode: 403,
    });
  });
});
