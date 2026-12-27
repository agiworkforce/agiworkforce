import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ withStepUp: vi.fn() }));

vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn(async () => 'csrf-token') }));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({
    withStepUp: mocks.withStepUp,
    dialog: <div data-testid="step-up-dialog" />,
  }),
}));

import DirectorySyncAdminPage from './DirectorySyncAdminPage';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '33333333-3333-4333-8333-333333333333';
const GROUP_ID = '44444444-4444-4444-8444-444444444444';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  } as Response;
}

const group = {
  id: GROUP_ID,
  connection_id: CONNECTION_ID,
  external_id: 'okta-group-1',
  display_name: 'Platform engineers',
  mapped_role: null,
  member_count: 3,
  updated_at: '2026-08-01T10:00:00.000Z',
};

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).includes('/groups') && init?.method === 'PATCH') {
      return jsonResponse({ group: { ...group, mapped_role: 'admin' }, members_reconciled: 3 });
    }
    if (String(url).includes('/groups')) {
      return jsonResponse({
        groups: [group],
        organization_id: ORG_ID,
        mappable_roles: ['admin', 'member', 'viewer'],
        can_manage_roles: true,
      });
    }
    if (String(url).includes('/tokens') && init?.method === 'POST') {
      return jsonResponse({ token: { id: 'token-1' }, raw_token: 'scim_secret' }, 201);
    }
    if (String(url).includes('/tokens')) return jsonResponse({ tokens: [] });
    return jsonResponse({
      connections: [
        {
          id: CONNECTION_ID,
          organization_id: ORG_ID,
          provider: 'okta',
          directory_id: 'dir-1',
          display_name: 'Okta production',
          is_active: true,
          last_sync_at: null,
          created_at: '2026-07-01T10:00:00.000Z',
        },
      ],
      events: [],
      organization_id: ORG_ID,
      scim_base_url: 'https://app.example.com/api/scim/v2',
    });
  });
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('DirectorySyncAdminPage role mapping step-up', () => {
  it('sends the mapping through step-up, naming the group the proof must be for', async () => {
    render(<DirectorySyncAdminPage />);

    fireEvent.change(await screen.findByLabelText(/Role for Platform engineers/i), {
      target: { value: 'admin' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change mapping' }));

    await waitFor(() => expect(mocks.withStepUp).toHaveBeenCalledTimes(1));
    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe(GROUP_ID);
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch?.[1]?.headers).toMatchObject({
      'x-step-up-token': 'fresh-proof',
      'x-csrf-token': 'csrf-token',
    });
    expect(screen.getByTestId('step-up-dialog')).toBeTruthy();
  });

  it('stays quiet when the person dismisses the challenge', async () => {
    mocks.withStepUp.mockRejectedValue(
      Object.assign(new Error('Confirmation cancelled.'), { name: 'StepUpCancelledError' }),
    );
    render(<DirectorySyncAdminPage />);

    fireEvent.change(await screen.findByLabelText(/Role for Platform engineers/i), {
      target: { value: 'admin' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Change mapping' }));

    await waitFor(() => expect(mocks.withStepUp).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends token minting through step-up, naming the workspace that owns the connection', async () => {
    render(<DirectorySyncAdminPage />);
    await screen.findByText('https://app.example.com/api/scim/v2');

    fireEvent.change(screen.getByLabelText(/Connection/), { target: { value: CONNECTION_ID } });
    fireEvent.change(screen.getByLabelText(/Token name/), { target: { value: 'Okta production' } });
    fireEvent.click(screen.getByRole('button', { name: /Create token/i }));

    await waitFor(() => expect(mocks.withStepUp).toHaveBeenCalledTimes(1));
    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe(ORG_ID);
    const mint = fetchMock.mock.calls.find(
      ([url, init]) => String(url).includes('/tokens') && init?.method === 'POST',
    );
    expect(mint?.[1]?.headers).toMatchObject({ 'x-step-up-token': 'fresh-proof' });
    expect(await screen.findByText('scim_secret')).toBeTruthy();
  });
});
