import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: vi.fn(async () => 'token') }));
vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
}));

import { WorkspacePlugins } from '../WorkspacePlugins';

const fetchMock = vi.fn();
const patched = () => fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      organizationId: 'org-1',
      canManage: true,
      groups: [],
      plugins: [
        {
          id: 'plugin-1',
          name: 'Acme Skills',
          version: '1.0.0',
          status: 'published',
          installPreference: 'available',
          scanVerdict: 'clean',
          scanFindings: [],
          skills: [],
          groupSettings: [],
        },
      ],
    }),
  });
});

describe('WorkspacePlugins', () => {
  it('asks before hiding a plugin from every member', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WorkspacePlugins />
      </QueryClientProvider>,
    );

    await userEvent.selectOptions(
      await screen.findByLabelText('Setting for Acme Skills'),
      'not_available',
    );

    expect(screen.getByText('Hide Acme Skills from everyone?')).toBeInTheDocument();
    expect(patched()).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Hide it' }));
    await waitFor(() => expect(patched()).toBe(true));
  });
});
