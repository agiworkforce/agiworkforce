import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WORKSPACE_CODE_CONTROLS,
  WORKSPACE_CODE_CONTROL_LABELS,
  WORKSPACE_CODE_TOGGLE_KEYS,
  resolveWorkspaceCodeControls,
  type WorkspaceCodeControls as CodeControls,
  type WorkspaceCodePolicyResponse,
} from '@agiworkforce/types';

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => 'token' }));
vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { WorkspaceCodeControls } from '../WorkspaceCodeControls';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

function response(
  controls: Partial<CodeControls> = {},
  overrides: Partial<WorkspaceCodePolicyResponse> = {},
): WorkspaceCodePolicyResponse {
  const merged = { ...DEFAULT_WORKSPACE_CODE_CONTROLS, ...controls };
  return {
    organizationId: 'org-1',
    configured: true,
    canManagePolicy: true,
    controls: merged,
    effective: resolveWorkspaceCodeControls(merged, [], 3),
    ...overrides,
  };
}

function ok(body: WorkspaceCodePolicyResponse) {
  return { ok: true, status: 200, json: async () => body } as Response;
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WorkspaceCodeControls />
    </QueryClientProvider>,
  );
}

function patchCall(): RequestInit | undefined {
  const call = fetchMock.mock.calls.find(
    ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
  );
  return call?.[1] as RequestInit | undefined;
}

async function patchBody(): Promise<CodeControls> {
  await waitFor(() => expect(patchCall()).toBeDefined());
  return JSON.parse(String(patchCall()?.body)) as CodeControls;
}

beforeEach(() => {
  fetchMock.mockReset();
});

describe('WorkspaceCodeControls', () => {
  it('says the controls could not be read instead of leaving the page empty', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({}),
    } as Response);
    renderPanel();

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong on our side');
  });

  it('governs every Code connection the contract carries, so none is left ungovernable', async () => {
    fetchMock.mockResolvedValue(ok(response()));
    renderPanel();

    for (const key of WORKSPACE_CODE_TOGGLE_KEYS) {
      expect(
        await screen.findByRole('switch', { name: `Allow ${WORKSPACE_CODE_CONTROL_LABELS[key]}` }),
      ).toBeInTheDocument();
    }
  });

  it('confirms before turning a connection off and names what stops', async () => {
    fetchMock.mockResolvedValue(ok(response()));
    renderPanel();

    const github = await screen.findByRole('switch', {
      name: `Allow ${WORKSPACE_CODE_CONTROL_LABELS.allowGithubConnection}`,
    });
    fireEvent.click(github);
    fireEvent.click(screen.getByRole('button', { name: 'Save Code connections' }));

    expect(await screen.findByText(/Members cannot connect GitHub/)).toBeInTheDocument();
    expect(patchCall()).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect((await patchBody()).allowGithubConnection).toBe(false);
  });

  it('only saves a shorter retention after confirmation and keeps the draft on cancel', async () => {
    fetchMock.mockResolvedValue(ok(response({ sessionRetentionDays: 90 })));
    const user = userEvent.setup();
    renderPanel();

    const retention = await screen.findByRole('spinbutton', { name: /Code session retention/ });
    fireEvent.change(retention, { target: { value: '30' } });
    const save = screen.getByRole('button', { name: 'Save Code connections' });
    await user.click(save);

    expect(
      await screen.findByRole('alertdialog', {
        name: 'Shorten Code session retention?',
        description: /nightly sweep may permanently delete.*sessions older than 30 days/,
      }),
    ).toBeVisible();
    expect(patchCall()).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(patchCall()).toBeUndefined();
    expect(retention).toHaveValue(30);

    await user.click(save);
    await user.click(await screen.findByRole('button', { name: 'Shorten retention' }));
    expect((await patchBody()).sessionRetentionDays).toBe(30);
  });

  it('includes the first explicit retention limit and connection changes in one confirmation', async () => {
    fetchMock.mockResolvedValue(ok(response()));
    const user = userEvent.setup();
    renderPanel();

    const retention = await screen.findByRole('spinbutton', { name: /Code session retention/ });
    fireEvent.change(retention, { target: { value: '1' } });
    await user.click(screen.getByRole('switch', { name: 'Allow GitHub connection' }));
    await user.click(screen.getByRole('button', { name: 'Save Code connections' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveAccessibleDescription(/older than 1 day\./);
    expect(dialog).toHaveAccessibleDescription(/Members cannot connect GitHub/);
    expect(patchCall()).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Apply changes' }));
    expect(await patchBody()).toMatchObject({
      allowGithubConnection: false,
      sessionRetentionDays: 1,
    });
  });

  it.each([
    { next: '120', expected: 120 },
    { next: '', expected: null },
  ])('saves retention $next without confirmation', async ({ next, expected }) => {
    fetchMock.mockResolvedValue(ok(response({ sessionRetentionDays: 90 })));
    renderPanel();

    const retention = await screen.findByRole('spinbutton', { name: /Code session retention/ });
    fireEvent.change(retention, { target: { value: next } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Code connections' }));

    expect((await patchBody()).sessionRetentionDays).toBe(expected);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('saves the desktop sync switch without a confirmation when it is turned back on', async () => {
    fetchMock.mockResolvedValue(ok(response({ allowDesktopCloudSync: false })));
    renderPanel();

    const desktop = await screen.findByRole('switch', {
      name: `Allow ${WORKSPACE_CODE_CONTROL_LABELS.allowDesktopCloudSync}`,
    });
    expect(desktop).not.toBeChecked();
    fireEvent.click(desktop);
    fireEvent.click(screen.getByRole('button', { name: 'Save Code connections' }));

    expect((await patchBody()).allowDesktopCloudSync).toBe(true);
  });

  it('normalises the MCP and egress host lists before saving them', async () => {
    fetchMock.mockResolvedValue(ok(response()));
    renderPanel();

    const mcp = await screen.findByPlaceholderText('mcp.example.com, *.tools.example.com');
    fireEvent.change(mcp, { target: { value: 'MCP.Example.com,  mcp.example.com b.example.com' } });
    fireEvent.change(screen.getByPlaceholderText('api.example.com'), {
      target: { value: 'api.example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Code connections' }));

    const body = await patchBody();
    expect(body.allowedMcpServers).toEqual(['b.example.com', 'mcp.example.com']);
    expect(body.allowedEgressHosts).toEqual(['api.example.com']);
  });

  it('shows the automated review policy as read-only for a member who cannot manage policy', async () => {
    fetchMock.mockResolvedValue(ok(response({}, { canManagePolicy: false })));
    renderPanel();

    const review = await screen.findByRole('switch', {
      name: `Allow ${WORKSPACE_CODE_CONTROL_LABELS.allowAutomatedReview}`,
    });
    expect(review).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Code connections' })).toBeNull();
  });

  it('names the exception that narrows a control further for this member', async () => {
    const controls = { ...DEFAULT_WORKSPACE_CODE_CONTROLS };
    const body = response();
    body.effective = resolveWorkspaceCodeControls(
      controls,
      [
        {
          id: 'override-1',
          organizationId: 'org-1',
          subjectType: 'group',
          subjectId: 'group-1',
          layer: { code: { allowMcpServers: false } },
          updatedAt: '2026-09-17T00:00:00.000Z',
        },
      ],
      3,
    );
    fetchMock.mockResolvedValue(ok(body));
    renderPanel();

    expect(await screen.findByText(/Narrowed further for you by a group exception/)).toBeVisible();
  });
});
