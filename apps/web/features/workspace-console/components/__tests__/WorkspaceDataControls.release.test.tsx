import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
  useTeamMembers: vi.fn(),
  useLegalHolds: vi.fn(),
  useCreateLegalHold: vi.fn(),
  useReleaseLegalHold: vi.fn(),
  releaseMutate: vi.fn(),
}));

vi.mock('../../hooks/use-legal-holds', () => ({
  useLegalHolds: mocks.useLegalHolds,
  useCreateLegalHold: mocks.useCreateLegalHold,
  useReleaseLegalHold: mocks.useReleaseLegalHold,
}));

vi.mock('@/features/settings/hooks/use-settings-queries', () => ({
  useTeamMembers: mocks.useTeamMembers,
}));

import { WorkspaceDataControls } from '../WorkspaceDataControls';

const HOLD_ID = 'hold-1';

function hold(overrides: Record<string, unknown> = {}) {
  return {
    id: HOLD_ID,
    name: 'Acme litigation',
    scope: 'organization',
    subjectUserId: null,
    reason: 'Counsel asked for it',
    createdAt: '2026-08-01T00:00:00.000Z',
    releasedAt: null,
    ...overrides,
  };
}

function backlog(overrides: Record<string, unknown> = {}) {
  return {
    organizationId: 'org-1',
    enforced: false,
    retentionDays: null,
    cutoff: null,
    pendingDeletions: 0,
    heldFromDeletion: 0,
    perRunCeiling: 5000,
    runsRemaining: 0,
    lastSweptAt: null,
    estimatedCompletionAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useTeamMembers.mockReturnValue({
    data: [],
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  });
  mocks.useLegalHolds.mockReturnValue({
    isPending: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    data: { holds: [hold()], sweeps: [], backlog: backlog() },
  });
  mocks.useCreateLegalHold.mockReturnValue({ mutate: vi.fn(), isPending: false, isError: false });
  mocks.useReleaseLegalHold.mockReturnValue({
    mutate: mocks.releaseMutate,
    isPending: false,
    isError: false,
    error: null,
  });
});

describe('releasing a legal hold asks first, and names what it costs', () => {
  it('does not release on the click that asks', async () => {
    const user = userEvent.setup();
    render(<WorkspaceDataControls />);

    await user.click(screen.getByRole('button', { name: 'Release hold' }));

    expect(mocks.releaseMutate).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Acme litigation');
    expect(dialog).toHaveTextContent(
      /can be deleted again on the retention schedule\. This can['’]t be undone, and deleted records don['’]t come back\./,
    );
    expect(dialog).toHaveTextContent(/can['’]t be undone/);
  });

  it('does not release on a double click either, which the old two-step did', async () => {
    const user = userEvent.setup();
    render(<WorkspaceDataControls />);

    const release = screen.getByRole('button', { name: 'Release hold' });
    await user.dblClick(release);

    expect(mocks.releaseMutate).not.toHaveBeenCalled();
  });

  it('releases only after the dialog is confirmed', async () => {
    const user = userEvent.setup();
    render(<WorkspaceDataControls />);

    await user.click(screen.getByRole('button', { name: 'Release hold' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Release hold' }));

    await waitFor(() =>
      expect(mocks.releaseMutate).toHaveBeenCalledWith(HOLD_ID, expect.anything()),
    );
  });

  it('keeps the hold when the dialog is dismissed', async () => {
    const user = userEvent.setup();
    render(<WorkspaceDataControls />);

    await user.click(screen.getByRole('button', { name: 'Release hold' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Keep hold' }));

    expect(mocks.releaseMutate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('names the member when the hold is scoped to one', async () => {
    mocks.useLegalHolds.mockReturnValue({
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      data: {
        holds: [hold({ scope: 'member', subjectUserId: 'user_42', name: 'One member' })],
        sweeps: [],
        backlog: backlog(),
      },
    });
    mocks.useTeamMembers.mockReturnValue({
      data: [{ userId: 'user_42', name: 'Dana Ruiz', email: 'dana@example.com', avatarUrl: null }],
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    const user = userEvent.setup();
    render(<WorkspaceDataControls />);

    await user.click(screen.getByRole('button', { name: 'Release hold' }));

    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Dana Ruiz');
  });

  it('offers no release control on a hold that is already released', () => {
    mocks.useLegalHolds.mockReturnValue({
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      data: {
        holds: [hold({ releasedAt: '2026-08-05T00:00:00.000Z' })],
        sweeps: [],
        backlog: backlog(),
      },
    });
    render(<WorkspaceDataControls />);

    expect(screen.queryByRole('button', { name: 'Release hold' })).toBeNull();
  });

  it('offers an eDiscovery export of what the hold preserves', () => {
    render(<WorkspaceDataControls />);

    expect(
      screen.getByRole('link', { name: 'Export records held by Acme litigation' }),
    ).toHaveAttribute('href', `/api/settings/organization/legal-holds/${HOLD_ID}/export`);
  });
});
