import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTONOMOUS_TOOL_APPROVALS_ORGANIZATION_KEY } from '@agiworkforce/types';

const mocks = vi.hoisted(() => ({
  updatePolicy: vi.fn(),
  pending: false,
  error: null as Error | null,
}));

type UseSettingsQueriesOriginalModule =
  typeof import('@/features/settings/hooks/use-settings-queries');
vi.mock('@/features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<UseSettingsQueriesOriginalModule>()),
  useUpdateWorkspacePolicy: () => ({
    mutate: mocks.updatePolicy,
    isPending: mocks.pending,
    error: mocks.error,
  }),
}));

import { WorkspaceToolApprovals } from '../WorkspaceToolApprovals';

const SWITCH = 'Allow members to run actions without asking';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending = false;
  mocks.error = null;
});

describe('WorkspaceToolApprovals', () => {
  it('reads a workspace that never chose as permitting, the way the server does', () => {
    render(<WorkspaceToolApprovals metadata={{}} canEdit configured />);

    expect(screen.getByRole('switch', { name: SWITCH })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows a workspace that forbade it as off, and a mistyped value as off too', () => {
    const { rerender } = render(
      <WorkspaceToolApprovals
        metadata={{ [AUTONOMOUS_TOOL_APPROVALS_ORGANIZATION_KEY]: false }}
        canEdit
        configured
      />,
    );
    expect(screen.getByRole('switch', { name: SWITCH })).not.toBeChecked();

    rerender(
      <WorkspaceToolApprovals
        metadata={{ [AUTONOMOUS_TOOL_APPROVALS_ORGANIZATION_KEY]: 'yes' }}
        canEdit
        configured
      />,
    );
    expect(screen.getByRole('switch', { name: SWITCH })).not.toBeChecked();
  });

  it('saves a ban as the one metadata key the policy route accepts', () => {
    render(<WorkspaceToolApprovals metadata={undefined} canEdit configured />);

    fireEvent.click(screen.getByRole('switch', { name: SWITCH }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(mocks.updatePolicy).toHaveBeenCalledExactlyOnceWith({
      metadata: { allowAutonomousToolApprovals: false },
    });
  });

  it('says what members lose, in the names the picker uses', () => {
    render(<WorkspaceToolApprovals metadata={{}} canEdit configured />);

    expect(screen.getByText(/Run actions without asking/)).toBeInTheDocument();
    expect(screen.getByText(/Ask before every action/)).toBeInTheDocument();
  });

  it('shows why a save failed', () => {
    mocks.error = new Error('Your workspace role does not allow changing workspace policy.');
    render(<WorkspaceToolApprovals metadata={{}} canEdit configured />);

    expect(screen.getByRole('alert')).toHaveTextContent('does not allow changing workspace policy');
  });

  it('is read-only for someone who cannot manage policy', () => {
    render(<WorkspaceToolApprovals metadata={{}} canEdit={false} configured />);

    expect(screen.getByRole('switch', { name: SWITCH })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('refuses to save before a workspace policy exists', () => {
    render(<WorkspaceToolApprovals metadata={{}} canEdit configured={false} />);

    expect(screen.getByRole('switch', { name: SWITCH })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText(/Save the workspace policy first/)).toBeInTheDocument();
  });
});
